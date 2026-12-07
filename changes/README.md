# Development log

A step-by-step log of how the project was built. Each step follows one cycle:

**write code → run → check the web server, API and UI → check against the course requirements → document → commit**

Each step has its own detailed file `NN-<slug>.md` with what was added, changed and verified,
plus screenshots or diagrams where useful. Images live in [`assets/`](assets/) and are named
`NN-MM-<slug>.png` (`NN` = step, `MM` = image order inside the step), so sorting by name keeps
them in chronological order.

> A commit cannot contain its own hash, so the **Commits** column for a step is filled in
> by the commit of the next step.

| #   | Step                                                                                                                                                                                         | Details                                                      | Commits                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------- |
| 00  | Repository setup: separate git repo, README with the course requirements checklist, development log                                                                                          | [00-repository-setup.md](00-repository-setup.md)             | `910a6c8`                       |
| 01  | Specification, architecture diagrams, ADRs                                                                                                                                                   | [01-specification.md](01-specification.md)                   | `2217040`, `ccd7629`, `e074240` |
| 02  | Walking skeleton: Nuxt 4, MongoDB without Docker, `/api/health`, lint/typecheck/tests/E2E, CI, hooks                                                                                         | [02-walking-skeleton.md](02-walking-skeleton.md)             | `4a7e5a1`                       |
| 03  | Design system “sketchbook”: SCSS tokens/functions/mixins, PostCSS, rough.js components, themes, host layouts by aspect ratio                                                                 | [03-design-system.md](03-design-system.md)                   | `ff3cc8e`                       |
| 04  | Rooms & live lobby: REST `/api/rooms`, WebSocket `/_ws`, RoomManager, host screen with QR, joining from phones, Start                                                                        | [04-rooms-and-lobby.md](04-rooms-and-lobby.md)               | `d5c4fd7`                       |
| 05  | Avatar editor + photo face: DiceBear Open Peeps options, cropper, sharp re-encoding without EXIF, host moderation                                                                            | [05-avatar-editor.md](05-avatar-editor.md)                   | `e4913e3`                       |
| 06  | Drawing: phone canvas (Pointer Events), validated stroke batches over WebSocket, live wall on the projector, MongoDB drawings                                                                | [06-drawing.md](06-drawing.md)                               | `6fc4973`                       |
| 07  | Game loop: server phase timers, duels on phones, scoring, animated leaderboard, rare-event choreography, host controls                                                                       | [07-game-loop.md](07-game-loop.md)                           | `58e7f85`, `15ba5ad`            |
| 08  | Tech HUD (live WS/DB/latency numbers on the projector, H or button) and a dependency-free bot script; 40-bot load test                                                                       | [08-hud-and-bots.md](08-hud-and-bots.md)                     | `054656c`                       |
| 09  | Phone screens fit the visible viewport (no scroll with the mobile address bar), avatar sheet scrolls only its grid; projector shows the LAN IP or the domain                                 | [09-phone-fit-and-lan.md](09-phone-fit-and-lan.md)           | `957b623`                       |
| 10  | Languages: English, Latvian, Russian; flags in the header, browser language by default (SSR), prompts and server errors per device                                                           | [10-languages.md](10-languages.md)                           | `6c03b20`                       |
| 11  | Gallery with stroke replay and filters, statistics from aggregation pipelines, host moderation of drawings (live and afterwards)                                                             | [11-gallery-and-moderation.md](11-gallery-and-moderation.md) | `9aed81a`                       |
| 12  | Optional accounts: email + password, sealed session cookie, "my games" with numbers and gallery links, delete account                                                                        | [12-accounts.md](12-accounts.md)                             | `2c8ddaa`                       |
| 13  | UX polish from device testing: no layout jumps (SSR first frame, font preloading, reserved message lines), legible room codes, navigation, cancel game, anonymous voting, shortcuts and fill | [13-ux-polish.md](13-ux-polish.md)                           | `c15a04c`, `e90adb9`, `99b26d7` |
| 14  | Game modes: rules behind a `GameMode` interface (ADR-0011); new **telephone** mode (draw ↔ guess chains, reveal with likes, podium, gallery chains)                                          | [14-game-modes.md](14-game-modes.md)                         | `50b8016`, `d1effdf`            |
| 15  | Theme packs: three translated built-in packs, own packs with REST CRUD and an editor (add, remove, reorder), pack picker in the lobby, games keep a copy of the prompts                      | [15-theme-packs.md](15-theme-packs.md)                       | `d8c2cfb`, `43ac4d9`            |
| 16  | Hardening: security headers + nonce CSP (ADR-0012), axe accessibility checks (2 fixes), OpenAPI 3.1 from the Zod schemas, reconnect E2E                                                      | [16-hardening.md](16-hardening.md)                           | `21e61fb`                       |
| 17  | Deployment prepared: Render Blueprint, runbook, one rate-limit scale for venue Wi-Fi (NAT), production rehearsal with 40 bots from one IP                                                    | [17-deploy-prep.md](17-deploy-prep.md)                       | _this commit_                   |
