# Final presentation: plan (7 minutes)

The idea from the spec: **the presentation is the game.** The audience plays on their phones while the slides
(few) and the live tech HUD explain how it works. The slides can be a short PPT/PDF. The rest is the app on the
projector at 4:3.

## Before the lecture (checklist)

1. 10 minutes before: open `https://<service>.onrender.com/api/health`, because the free instance sleeps.
   Wait for `"database":{"ok":true}`.
2. Projector at 4:3. Open the home page, choose the language, and press **Create a game**. Keep the lobby open
   (the QR code is big).
3. Settings: duel mode, Classic pack (or the "Student life" pack, which fits a lecture), 3 rounds, drawing 45 s,
   voting 20 s.
4. Spare plan: a laptop with `npm run db` and `npm run dev` on the same Wi-Fi (phones use the LAN address shown on
   the projector), and `npm run bots -- --code XXXXX --url …` if few people join.
5. HUD on (`H`).

## Timeline

| Time      | On the projector                                                                   | Say                                                                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:30 | Slide 1: title                                                                     | "One screen, many phones. Doodle Duel: a drawing game that runs itself. Take out your phones."                                                                                                             |
| 0:30–1:15 | **Lobby with QR** (switch to the app)                                              | Scan, nickname, done. Avatars arrive live. Note the room code font (no 0/O, 1/I, S/5 mix-ups).                                                                                                             |
| 1:15–2:30 | Start → **drawing**                                                                | The live wall: strokes arrive in < 300 ms. "Each stroke is a few numbers over a WebSocket, not a picture." Point at **WS in/s** in the HUD.                                                                |
| 2:30–3:15 | **Voting** (automatic)                                                             | Anonymous duels on the phones, one tap each. "The server never gives you your own drawing; a unique index makes double votes impossible."                                                                  |
| 3:15–3:45 | **Results**                                                                        | The leaderboard animates; a rare event if we are lucky (the crown changes hands).                                                                                                                          |
| 3:45–5:15 | Round 2 runs **by itself**, Slide 2 on the laptop screen, or narrate over the game | Architecture in one picture: Nuxt SSR + REST + WebSocket in one Node process, MongoDB, Zod schemas shared by browser and server. HUD: **Mongo writes/s** stays low because strokes are written in batches. |
| 5:15–6:15 | Round 3 / podium                                                                   | Slide 3: how it was built and checked: spec → ADRs → 17 steps, 120+ unit/integration and 47 E2E tests, CI, CSP, axe, rehearsal with 40 bots.                                                               |
| 6:15–7:00 | **Podium** → gallery link                                                          | "The gallery replays every drawing stroke by stroke. Thank you. Questions?"                                                                                                                                |

## Slides

The deck is [`presentation.pdf`](presentation.pdf) (5 slides, 4:3). Its source is
[`slides/index.html`](slides/index.html); rebuild it with `node docs/report/slides/build.mjs`. Slide 5 is the
closing "Thank you / Questions" slide.

1. **Title.** Doodle Duel: a live multiplayer drawing game · Aleksandrs Ahiļčenoks · Web Programming 2026 · the
   QR code of the deployed site.
2. **Architecture.** The diagram from `docs/architecture.md`: phones and the projector → Nitro (SSR pages,
   REST `/api/*`, WebSocket `/_ws`) → RoomManager (in-memory rooms, per-room queue) → repositories → MongoDB
   Atlas. Under it: Nuxt 4 · Vue 3 · TypeScript · Zod · SCSS + PostCSS · MongoDB.
3. **Course requirements met.** Framework ✓ · dynamic elements (12) ✓ · SCSS + PostCSS ✓ · MongoDB (NoSQL) ✓ ·
   REST with OpenAPI ✓ · best practices: tests at four levels, CI, CSP, accessibility, ADRs ✓.
4. **How it was made.** Spec → 12 ADRs → 17 documented steps (`changes/`), developed with an AI coding agent under
   explicit rules (AGENTS.md: verify every step, never weaken tests, no deploy without approval). Numbers: tests,
   commits, 40-bot rehearsal.

## If something goes wrong

- **Few people join:** start bots from the laptop (`npm run bots`). The HUD makes it obvious they are bots;
  say so.
- **Venue Wi-Fi blocks WebSockets:** ask people to switch to mobile data. The phones reconnect by themselves.
- **The instance is down:** run locally on the laptop with the LAN address (the projector shows the LAN IP).
