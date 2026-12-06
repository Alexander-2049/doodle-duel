# 04 · Rooms, joining and the live lobby

**Date:** 2026-12-06

## Goal

The first real vertical slice of the game (spec J1, J2, J3): anyone creates a game without registration, the host screen
shows a code and a QR, phones join with a nickname, a role and an avatar, and **everybody sees everybody live** through
a WebSocket. The host presses **Start** and every phone switches to round 1 with the same prompt and a synchronised timer.

> **Step renumbering.** The avatar editor with the photo face (spec §4, ADR-0008) gets its own step 05. Every later step
> moves one number down: 06 drawing, 07 game loop, 08 HUD + bots, 09 accounts, 10 theme packs, 11 gallery,
> 12 hardening, 13 deploy, 14 submission. In this step avatars are **random Open Peeps** with a 🎲 shuffle button.

## Architecture of the slice

```mermaid
sequenceDiagram
  autonumber
  participant H as Host screen (projector)
  participant P as Phone
  participant API as Nitro REST /api/rooms
  participant WS as Nitro WebSocket /_ws
  participant RM as RoomManager (in memory)
  participant DB as MongoDB rooms

  H->>API: POST /api/rooms {}
  API->>RM: createRoom (random 5-char code, retry on duplicate)
  RM->>DB: insertOne (partial unique index on code where active)
  API-->>H: 201 {code} + Set-Cookie dd_host_CODE (httpOnly)
  H->>WS: hello {code, as: host} (cookie sent with the upgrade)
  WS-->>H: snapshot (participants, phase, serverTime)
  P->>API: POST /api/rooms/CODE/join {nickname, role, avatar}
  API->>RM: join → domain.addParticipant (nickname rules, room full…)
  RM->>DB: replaceOne (whole room, writes serialised per room)
  API-->>P: 201 participant + Set-Cookie dd_p_CODE (httpOnly)
  P->>WS: hello {code, as: participant}
  RM-->>H: participants (Anna is online)
  RM-->>P: participants
  H->>WS: host {action: start}
  RM->>DB: status=drawing, round 1, prompt, phaseEndsAt
  RM-->>H: phase (round 1, prompt, endsAt)
  RM-->>P: phase
```

### Server

| Layer          | File                                                       | What it does                                                                                                                                                                                                        |
| -------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contracts      | `shared/schemas/room.ts`, `ws.ts`, `avatar.ts`             | Zod schemas for REST bodies, public views, every WebSocket message (discriminated union on `t`) and the avatar config. The client and the server import the same schemas.                                           |
| Domain (pure)  | `server/domain/room.ts`                                    | `createRoom`, `addParticipant` (room full / finished / nickname taken, case-insensitive), `setRole`, `setConnected`, `canStart` (≥ 2 **online** players), `startGame`, `endGame`. Clock and RNG are injected.       |
|                | `server/domain/nickname.ts`                                | Small EN/RU/LV blocklist with leet-speak normalisation (`sh1t` → `shit`), tuned against false positives (`Sudoku`, `рубля`).                                                                                        |
|                | `server/domain/prompts.ts`                                 | 30 built-in prompts, `pickPrompt` never repeats one inside a game until the pool is exhausted.                                                                                                                      |
| Repository     | `server/repositories/rooms.ts`                             | Indexes: **partial unique** `code` where `active: true` (codes are reused after a game ends), **TTL** `expiresAt` (30 days), `participants.tokenHash`. `DuplicateRoomCodeError` from Mongo error `11000`.           |
| Real-time      | `server/realtime/room-manager.ts`                          | Authoritative in-memory room state (ADR-0003). `mutate()` serialises changes per room in a promise chain, persists, then broadcasts only what changed (`participants` and/or `phase`). 4 s disconnect grace period. |
| REST           | `server/api/rooms/*`                                       | Thin handlers: validate → call the manager → map `RoomError` to HTTP.                                                                                                                                               |
| WebSocket      | `server/routes/_ws.ts`                                     | Parses every message with Zod, authenticates `hello` by the **httpOnly cookie of the upgrade request**, 64 KB message limit, 80 msg/s per socket.                                                                   |
| Security utils | `server/utils/tokens.ts`, `rate-limit.ts`, `validation.ts` | 256-bit random tokens; only the **SHA-256 hash** is stored in Mongo. Fixed-window rate limit with `429` + `Retry-After`. `400` with a list of issues for invalid bodies.                                            |

### REST API added

| Method & path                 | Success                                | Errors                                                                                         |
| ----------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `POST /api/rooms`             | `201 {code}`, `Location`, host cookie  | `400` invalid settings, `429`                                                                  |
| `GET /api/rooms/{code}`       | `200` public room + `isHost` + `me`    | `400` malformed code, `404` unknown/finished room                                              |
| `POST /api/rooms/{code}/join` | `201` participant + participant cookie | `400` validation, `422` rude nickname, `409` nickname taken / room full, `410` finished, `429` |
| `GET /api/rooms/{code}/me`    | `200` this browser's participant       | `404` not joined                                                                               |
| `DELETE /api/rooms/{code}`    | `204` (host only: ends the game)       | `403` not host, `404`                                                                          |

Check with `curl` against the dev server (abridged):

```text
POST /api/rooms {"settings":{"rounds":3}}
HTTP/1.1 201 Created
set-cookie: dd_host_BWYJ3=…; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax
location: /api/rooms/BWYJ3

POST /api/rooms/P4BEZ/join {"nickname":"A",…}       → 400 "At least 2 characters" (issues: nickname)
POST /api/rooms/P4BEZ/join {"nickname":"sh1t",…}    → 422 nickname_rejected
POST /api/rooms/P4BEZ/join {"nickname":"Anna",…}    → 201
POST /api/rooms/P4BEZ/join {"nickname":"anna",…}    → 409 nickname_taken
GET  /api/rooms/ZZZZZ                               → 404
GET  /api/rooms/abc                                 → 400
```

WebSocket probe (Node script with a host and a participant socket):

```text
[host] snapshot you={"kind":"host"} participants=Anna:false
[anna] snapshot you={"kind":"participant","id":"f31c…"} participants=Anna:false
[host] participants Anna:player:true        ← presence broadcast after hello
[host] participants Anna:voter:true         ← role switch from the phone
[host] error not_enough_players             ← Start needs 2 online players
[anna] error not_host                       ← participants cannot press Start
[intruder] error not_host                   ← no cookie → no host screen
[anna] error bad_json
```

### Client

| Piece                             | Notes                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useRoomSocket(code, as)`         | Reconnect with exponential backoff + jitter, instant reconnect on `online`/`visibilitychange` (phone wakes up), a fresh `snapshot` after every reconnect.    |
| `useServerClock` / `useServerNow` | Ping every 5 s; offset by Cristian's algorithm from the lowest-latency samples. Timers count down in **server time**, so all phones and the projector agree. |
| `AvatarImage`                     | DiceBear Open Peeps rendered locally; the face follows the mood (happy in the lobby, focused while drawing, sleepy when offline), random blinks, gentle bob. |
| `JoinForm`                        | Nickname validated with the shared Zod schema while typing, three role cards, 🎲 shuffle. Nickname, role and avatar are remembered in `localStorage`.        |
| `HostScreen`                      | Code tiles drop in one by one, QR on a taped sticky note, lobby cards pop in (`TransitionGroup` + FLIP move), offline players turn grey with a “zZ”.         |
| `PaperPlane`                      | Rare-event detail: a paper plane flies across the screen when the 10th, 25th and 50th person joins.                                                          |
| `PhoneRoom`                       | Lobby “You're in! 🎉” with animated dots, role switcher, phase view with the pencil timer.                                                                   |
| `ConnectionBadge`                 | `live · 3 ms` / `reconnecting…`, the round-trip time from the clock sync.                                                                                    |

The room page asks `GET /api/rooms/{code}` during **SSR**: the answer already contains `me`, so a phone that reloads
keeps its seat without an extra request, and there is no 404 in the console before joining.

## Screenshots

Production build (`node scripts/e2e-server.mjs`), host at 1024×768 (4:3), phones as Pixel 7.

| Empty lobby: code + QR                                | Join form on a phone                           | Phone after joining                          |
| ----------------------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| ![empty lobby](assets/04-01-host-empty-lobby-4x3.png) | ![join form](assets/04-02-phone-join-form.png) | ![phone lobby](assets/04-03-phone-lobby.png) |

Six participants with different roles (4:3), and the same lobby on 16:9 with the side column on the right:

![host lobby 4:3](assets/04-04-host-lobby-4x3.png)

![host lobby 16:9](assets/04-05-host-lobby-16x9.png)

Max closed the browser: after the 4 s grace period his card turns grey with “zZ”, and the counters update:

![offline participant](assets/04-06-host-lobby-offline.png)

The host pressed **Start**: the projector and every phone show round 1, the same prompt and the same timer:

| Host                                                       | Phone                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------ |
| ![round started host](assets/04-07-host-round-started.png) | ![round started phone](assets/04-08-phone-round-started.png) |

## Problems found and fixed during verification

| Problem                                                                                                                                | Fix                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The host page stayed blank: components in `components/game/` were registered as `GameHostScreen`, so `<HostScreen>` was an unknown tag | `components: [{ path: '~/components/game', pathPrefix: false }, '~/components']` in `nuxt.config.ts`    |
| `useRequestURL()` was called lazily inside `computed()`                                                                                | Called once during `setup`                                                                              |
| Every phone logged a 404 from `GET /me` before joining                                                                                 | `GET /api/rooms/{code}` returns `me` (or `null`), fetched during SSR                                    |
| The Vite dev server re-optimised dependencies mid-session (page reloads)                                                               | `vite.optimizeDeps.include` for DiceBear, uqr, rough.js, Zod                                            |
| Prettier and ESLint disagreed on `<input />`; Prettier exploded Sass maps                                                              | `vue/html-self-closing` off (Prettier owns markup), `*.scss` in `.prettierignore` (Stylelint owns SCSS) |
| The E2E helper clicked the role by label text: "Vote" also matched "draw & vote"                                                       | Click the exact title and assert the radio is checked                                                   |

## Tests

| Suite                                 | What is covered                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/room.test.ts`             | Room creation, nickname uniqueness (case-insensitive), room full, role change, start only with ≥ 2 **online** players, start/end transitions                                                                                                                                                                                                             |
| `tests/unit/nickname-prompts.test.ts` | Blocklist incl. leet-speak, no false positives, prompts never repeat                                                                                                                                                                                                                                                                                     |
| `tests/integration/rooms.test.ts`     | Real `mongod`: indexes exist; a duplicate active code is rejected but reusable after the game ended; state round-trips; RoomManager broadcasts presence, survives a "restart" (state reloaded from Mongo, everybody offline), marks a closed socket offline after the grace period, **12 concurrent joins lose nobody**; host/participant authentication |
| `tests/e2e/rooms.spec.ts`             | **Four browser contexts**: host + three phones join; the projector shows them live; a role switch on a phone updates the projector; Start switches all phones to the same prompt with a timer; a reloaded phone keeps its seat. Host screen protection, friendly 404, REST status codes incl. `409` for a duplicate nickname from another client         |

```text
npm test        → Test Files 6 passed, Tests 26 passed
npm run test:e2e → 21 passed, 3 skipped (multi-device scenarios run once, not per project)
npm run lint, npm run typecheck → clean
```

## Requirements progress

- **6 / 6.1 Database, NoSQL:** MongoDB now stores the rooms (partial unique and TTL indexes, serialised writes). ✅
- **7 RESTful API:** resource `/api/rooms` with proper methods, status codes, `Location` header, validation errors and rate limiting. ✅
- **3 Dynamic elements:** done so far: #7 code + QR + live online counters, #11 role switch on the fly, #10 theme. More come in the next steps.

## Next step

05 · Avatar editor: choose hair, accessories and colours with an instant preview, plus a photo upload (crop, server-side
re-encoding without EXIF) that replaces the avatar's face on all screens.
