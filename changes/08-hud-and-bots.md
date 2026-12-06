# 08 · Tech HUD and bots

**Date:** 2026-12-06

## Goal

Presentation support (spec J6):

- the projector shows live technical numbers while the audience plays, so the architecture can be explained on
  real traffic (AC6.1);
- the HUD toggles with **H** (AC6.2). Following the author's feedback, every shortcut also has a **button** and
  works with any **keyboard layout**;
- `scripts/bots.mjs` fills a room with 30–40 bots that draw and vote through the public API. It is both a load test
  and a safety net for the live demo.

## How the numbers are measured

```mermaid
flowchart LR
  P[Phones & bots] -- "WS in (every message)" --> R
  R -- "WS out (every send/broadcast)" --> P
  P -- "ping {rtt}" --> R
  subgraph Server["RoomManager (per room)"]
    R[stats: in / out / db] --> T((every 1 s<br/>while a host<br/>screen is open))
    DB1[rooms.save] --> R
    DB2[drawings.saveMany<br/>onSaved(count)] --> R
    DB3[votes.insertMany] --> R
    DB4[drawings.setWins] --> R
  end
  T -- "hud {online, wsIn/s, wsOut/s, dbWrites/s,<br/>avgRtt, phase, rooms, memory, uptime}" --> H[Projector TechHud]
```

| HUD field        | Source                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------- |
| online / sockets | participants with `connected: true` / open WebSocket connections of the room              |
| WS in/s, out/s   | counted in the WS handler (`countIn`) and in `send`/`broadcast`, reset every second       |
| Mongo writes/s   | documents written: room saves, drawing upserts, vote inserts, wins updates                |
| avg latency      | every client reports its smoothed round-trip time in `ping {rtt}`; the room averages them |
| phase            | room status                                                                               |
| server           | process RSS memory, number of rooms in memory, uptime                                     |

The timer runs only while a host screen is connected, and stops when the last one leaves or the game ends.
The HUD message goes to host screens only. Phones never receive it.

## Bots

```text
npm run bots -- --code ABCDE [--url http://localhost:3000] [--count 30] [--voters 0.25] [--spectators 0.1]
```

- Each bot joins with `POST /api/rooms/{code}/join` and keeps the `Set-Cookie` token. It then opens `/_ws` with that
  cookie, exactly like a browser, using Node 22's built-in `fetch` and `WebSocket`, so there are no dependencies.
- **Players** read the prompt for 1–5 s, then draw 3–8 smooth random strokes in batches every 50 ms, like the
  phone canvas, and sometimes undo.
- **Voters and players** look at a duel for 1–4 s, then pick the drawing with more ink, plus some randomness.
- A bot reconnects like a phone when its socket drops, and closes cleanly on Ctrl+C.
- The palette and brush sizes are copied into the script, because it is plain JS. `tests/unit/bots-contract.test.ts`
  fails if they drift from `shared/schemas/drawing.ts`.
- All bots share one IP, so the server's join limit (20 per minute per IP) is now configurable:
  `NUXT_JOIN_RATE_LIMIT=200` (`runtimeConfig.joinRateLimit`, documented in `.env.example`).

### Load test result (local production build, 40 bots: 26 players, 10 voters, 4 spectators)

```text
joined 40/40 · open 40 · msgs in 2996 out 2743 · strokes 135 · votes 289 · errors 0
HUD peak while drawing: WS in ≈ 150/s, out ≈ 40/s (relay batching), Mongo ≈ 20 docs/s, server RSS ≈ 93 MB
```

Relay batching keeps the projector traffic low: about 150 drawing messages per second arrive, but the host gets about
25 relay messages per second (one per 40 ms batch). Drawings are saved once per second per changed drawing.

## Also fixed (found with 40 players)

| Problem                                                                                      | Fix                                                                                                                    |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Bot avatars (only a `seed`) rendered as grey outlines                                        | `completeAvatar` fills every missing option from the seed (deterministic), so partial avatars look complete everywhere |
| With 26 players the leaderboard ran off the bottom of the stage                              | the leaderboard measures its space and shows the rows that fit, plus "+ N more"                                        |
| Shortcuts did not work with a Latvian or Russian layout (`e.key` is "р" for the H key on RU) | shortcuts match the physical key (`e.code`: `KeyH`, `KeyP`, `KeyN`), and ignore auto-repeat and form fields            |
| The HUD could only be toggled from the keyboard                                              | a "📊 HUD" toggle button (`aria-pressed`, `aria-keyshortcuts="H"`). Pause and next already had buttons                 |
| Bots counted late votes after voting closed as errors                                        | those answers are expected and ignored                                                                                 |

## Screenshots

Lobby with 40 bots:

![lobby](assets/08-01-host-lobby-40-bots.png)

Drawing with 26 bot players and the HUD on 4:3 and 16:9:

![hud 4:3](assets/08-02-host-drawing-hud-4x3.png)

![hud 16:9](assets/08-03-host-drawing-hud-16x9.png)

Voting and results with 40 participants (250+ votes in 20 seconds):

![voting](assets/08-04-host-voting-hud.png)

![results](assets/08-05-host-results-40-bots.png)

## Tests

| Suite                                 | What is covered                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `tests/integration/game-loop.test.ts` | the HUD reaches host screens once per second with online, sockets, phase, average RTT and traffic; participants never get it |
| `tests/unit/bots-contract.test.ts`    | the bots' palette and brushes equal the shared schema                                                                        |
| `tests/unit/avatar-render.test.ts`    | partial avatars are completed from the seed, deterministically, keeping explicit "none"                                      |
| `tests/e2e/game-loop.spec.ts`         | the HUD shows numbers, the button hides it, H (sent as `key: 'р'`, `code: 'KeyH'`, i.e. Russian layout) shows it again       |
| manual                                | 40-bot run above: 0 errors, every bot connected, results computed                                                            |

```text
npm test          → 69 passed
npm run test:e2e  → 25 passed, 7 skipped
```

## Requirements progress

- **3 Dynamic elements:** #6 tech HUD (live metrics with sparklines).
- **8 Best practices:** observability, load testing, configurable rate limits, layout-independent shortcuts with
  mouse equivalents.

## Next step

09 · Phone fit and LAN address (author's feedback):

- no unwanted scrolls on phones, including with the Android/iOS address bar, and on any host screen;
- the projector shows the machine's LAN IP instead of `localhost`, or the real domain when there is one.

10 · Languages: English, Latvian and Russian, chosen with flags when joining; prompts in the user's language.
