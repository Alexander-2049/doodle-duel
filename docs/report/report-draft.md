# Doodle Duel: a live multiplayer drawing game. Report draft

> **Draft content for the course report.** A provisional PDF in a classic layout is built from this file with
> `node docs/report/build-report.mjs` (→ `report.pdf`); with the TSI template only its styles change. The layout (title page, fonts, numbering, headers) comes from the TSI
> "classic" template. Paste the sections below into it. Numbers are as of 2026-12-07 (after step 17); update the bracketed **[…]** items after the deployment.

**Title page (template fields):** Transport and Telecommunication Institute · Faculty of Engineering · Course
"Web Programming" · Final project report · _Doodle Duel: a live multiplayer drawing game for a projector and phones_ ·
Author: Aleksandrs Ahiļčenoks · Lecturer: **[name]** · Riga, 2026.

---

## Annotation

The report describes the design and implementation of Doodle Duel, a real-time web game for one shared
screen (a projector) and the players' phones. Players join by scanning a QR code, draw on a theme on their phone,
and vote for the better drawing in anonymous duels. The projector shows the live wall of drawings, a timer and an
animated leaderboard. A second mode, "telephone", passes drawings and guesses along a chain of players. The
application is built with Nuxt 4 (Vue 3 server-side rendering and a Nitro server with a REST API and a
WebSocket), MongoDB, and SCSS with PostCSS. It is covered by unit, property-based, integration and end-to-end
tests in continuous integration. The report covers the requirements, the architecture and its recorded
decisions, the implementation steps, testing, and deployment.

Keywords: web application, real-time, WebSocket, Nuxt, Vue, MongoDB, REST, SCSS.

---

## Introduction

At a lecture or a party there is often one big screen and many people with phones. The goal of the project is a
game that uses exactly this setup and runs **by itself**: after the host presses Start, rounds advance
automatically, and nobody has to explain the rules or press buttons between rounds. The first real use is the
author's 7-minute course presentation: the audience plays while the author explains the architecture, pointing
at a live technical HUD on the projector.

**Tasks of the project:**

1. Specify roles, game rules and acceptance criteria (`docs/spec.md`).
2. Choose the technologies and record each decision (Architecture Decision Records, `docs/adr/`).
3. Implement the game in small, verified steps: rooms and joining, the drawing canvas, the live wall, duel voting,
   scoring and the leaderboard, avatars, the gallery, accounts, theme packs, game modes.
4. Meet the course requirements: a framework, at least five dynamic elements, advanced stylesheets with pre- and
   postprocessors, a (NoSQL) database, a RESTful API, and best practices.
5. Test it automatically and keep a record of every step (`changes/`).
6. Deploy it to a free hosting service for the presentation.

---

## 1. Analysis

### 1.1 Users and roles

| Role         | Who                         | Can                                                                     |
| ------------ | --------------------------- | ----------------------------------------------------------------------- |
| Host         | whoever created the room    | projector screen; start, pause, skip, end, cancel; hide drawings/photos |
| Player       | a participant               | draws, then votes                                                       |
| Voter        | a participant               | only votes                                                              |
| Spectator    | a participant               | watches                                                                 |
| Account user | optional, anyone registered | own theme packs, history of hosted games                                |

No account is needed to play: a nickname is enough (privacy by default).

### 1.2 Game rules (duel mode)

1. Phases: `lobby → drawing → voting → results → … → finished`.
2. Drawing: every player draws the round's prompt.
3. Voting: every player and voter gets pairs of drawings and taps the better one. Nobody judges their own drawing,
   and the pairs are anonymous until the results.
4. Results: each won duel gives 100 points; the leaderboard animates, and rare events have their own animations
   (the crown passes to a new leader, a "comeback" stamp, and so on).

**Telephone mode** (added after testing with real devices):

- every player starts a chain with a secret prompt;
- the steps alternate: the next player draws the text they got, the one after that guesses the drawing, and so on;
- the end is a reveal of every chain with likes, and a podium of the most-liked players.

### 1.3 Functional requirements (summary of the acceptance criteria)

- **J1** Host a game in ≤ 2 clicks; QR code; live participant list; automatic rounds; host controls.
- **J2** Join from a phone in ≤ 10 s; touch canvas with tools; strokes on the projector within 300 ms;
  one-tap voting; automatic reconnect.
- **J3** Voter and spectator roles, switchable at any time.
- **J4** Gallery with stroke-by-stroke replay; history of hosted games.
- **J5** Optional accounts; own theme packs (create, edit, reorder, delete); built-in packs for everyone.
- **J6** A tech HUD: online users, WebSocket messages per second, database writes per second, latency, phase.
- **J7** Rare-event animations; the host screen fits 4:3, 16:10, 16:9, 21:9 and portrait without scrolling.

### 1.4 Non-functional requirements

- **Capacity:** at least 40 participants in one room on the free hosting tier.
- **Accessibility:** no serious axe violations; keyboard host controls; `prefers-reduced-motion`.
- **Security:** server-side validation, rate limits, hashed tokens, secrets only in the environment,
  security headers.
- **Privacy (GDPR):** data of anonymous games is deleted after 30 days; photos need consent and are stripped of
  metadata; accounts can be deleted.

---

## 2. Design

### 2.1 Architecture

One Node.js process serves everything (`docs/architecture.md`, diagrams in Mermaid):

- **Nuxt 4 / Vue 3 pages** rendered on the server (SSR), so the first frame is complete and nothing jumps
  when the page hydrates;
- a **REST API** (`server/api/*`), with thin handlers that validate input with Zod;
- a **WebSocket** endpoint `/_ws` for the live game;
- a **RoomManager** that keeps live rooms in memory, applies every change through a per-room queue, and saves
  the room to MongoDB;
- **repositories** (`server/repositories/*`), the only code that talks to MongoDB;
- a **pure domain layer** (`server/domain/*`): rules without I/O, with the clock and random numbers injected,
  so they can be tested with property-based tests.

`shared/schemas/` holds the Zod schemas that are the single source of truth for the REST and WebSocket contracts.
Both the server and the browser validate against them, and the OpenAPI description is generated from them.

### 2.2 Decisions (ADRs)

Twelve decisions are recorded with context, the decision and its consequences:

| ADR  | Decision                                                                                   |
| ---- | ------------------------------------------------------------------------------------------ |
| 0001 | Nuxt 4: SSR pages, REST and WebSocket in one TypeScript codebase                           |
| 0002 | MongoDB: document-shaped data (rooms with embedded participants), TTL indexes              |
| 0003 | Real time over WebSocket on a single instance (no scaling out; documented limit)           |
| 0004 | Free hosting: Render + MongoDB Atlas M0 + GitHub Actions                                   |
| 0005 | Anonymous identity: random tokens in httpOnly cookies, stored hashed; optional accounts    |
| 0006 | Drawings as vector strokes (normalised points with time), not pixels; fill as an operation |
| 0007 | Styling: SCSS modules (tokens, functions, mixins) + PostCSS                                |
| 0008 | Avatars: DiceBear Open Peeps; optional photo face, re-encoded on the server                |
| 0009 | Sketchbook look; GSAP choreography for rare events; layouts by aspect ratio                |
| 0010 | Own typed dictionaries for EN/LV/RU                                                        |
| 0011 | Pluggable game modes: shared RoomManager, rules in a `GameMode` per room                   |
| 0012 | Security headers and a nonce-based Content Security Policy                                 |

### 2.3 Data model

MongoDB collections:

- `rooms`: settings, status and embedded participants (bounded, always read together);
- `drawings` and `votes`: separate, because they grow with players × rounds and are written often;
- `users` and `theme_packs`;
- `avatar_photos`: 256×256 WebP.

Unique indexes make double voting impossible even under races. TTL indexes delete anonymous data after 30 days.
A room keeps a **copy** of its theme pack's prompts, so editing a pack never changes a running game.

### 2.4 Real-time protocol

All messages are JSON `{ "t": "<type>", … }`, validated with a Zod discriminated union on both sides.

- After every (re)connect the server sends a **snapshot** of everything the client needs, so a reconnect never
  leaves a phone in a wrong state.
- Phase timers are server-authoritative; the clients only display them, with clock-offset correction from the
  ping round trips.
- Strokes are sent in small batches and forwarded to the projector, then saved in batches to limit database
  writes.

### 2.5 Game modes

The duel rules first lived inside the RoomManager. Before the second mode was added, they were moved behind a
`GameMode` interface (`start`, `advance`, `phaseEntered`, `snapshot`, `restore`, own messages). The refactoring
commit changed no test, and all existing tests passed before any telephone code was written.

---

## 3. Implementation

### 3.1 Process

The project was developed with an AI coding agent (Claude Code) working under the author's direction.

- `AGENTS.md` states the rules for the agent:
  - read the specification and ADRs first;
  - every change follows plan → implement → run and verify (tests, screenshots on phone and host formats) →
    document → commit;
  - never weaken tests to make CI pass, never commit secrets, never deploy without approval.
- The author approved the specification, tested the app on real devices, and decided the feedback rounds:
  - the readable room-code font;
  - no layout jumps;
  - anonymous voting;
  - the telephone mode and its reveal with likes.
- Every step is described in `changes/NN-*.md` with what was checked and screenshots, and is linked to its
  commits. There are 19 step records; the repository has 28 commits, each marked as co-authored by the
  agent.

### 3.2 Steps

| Step  | Content                                                                                                                            |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 00–02 | Specification, ADRs, project skeleton, CI, design tokens and UI kit                                                                |
| 03–05 | Rooms and joining (REST, QR, cookies), WebSocket protocol, drawing canvas, live wall                                               |
| 06–07 | Game loop with server timers, duel voting, scoring, animated leaderboard                                                           |
| 08    | Tech HUD and the bot script for load testing                                                                                       |
| 09–10 | Phone layouts and LAN address; three languages                                                                                     |
| 11–12 | Gallery with replay, statistics, moderation; optional accounts                                                                     |
| 13    | Polish after testing with real devices: no layout shift, legible codes, navigation, cancel, anonymous voting, shortcuts, fill tool |
| 14    | Game modes architecture; telephone mode                                                                                            |
| 15    | Theme packs                                                                                                                        |
| 16    | Hardening: security headers and CSP, accessibility checks, OpenAPI, reconnect test                                                 |
| 17    | Deployment configuration and a production rehearsal                                                                                |

### 3.3 Selected solutions

- **Canvas.**
  - Pointer Events with coalesced points; strokes are stored normalised to 0–1, so every screen redraws them at
    its own resolution.
  - Undo and redo; keyboard shortcuts (Ctrl+Z, B/F/E, `[`/`]`).
  - A scanline flood fill that each screen runs itself.
- **Dynamic elements** (more than the required five):
  - the drawing canvas and the live wall;
  - the synced pencil timer;
  - duel voting;
  - the leaderboard with FLIP animations and GSAP choreography for rare events;
  - the tech HUD with sparklines;
  - the QR code and live participant counter;
  - the avatar editor with photo cropping;
  - the gallery replay;
  - the theme-pack editor;
  - the theme toggle (paper/chalkboard) and the role switch.
- **Styles.**
  - SCSS: design tokens as maps, functions such as `f.c('text')` and `f.space(2)`, and mixins for focus rings
    and motion.
  - PostCSS: `postcss-preset-env`, Autoprefixer and cssnano.
  - Layouts are chosen with `@media (aspect-ratio)` and container queries.
  - A reserved line under every input keeps error messages from shifting the layout.
- **REST API.**
  - 25 operations: rooms, joining, profile, avatar photos, games and gallery, moderation, statistics,
    authentication, account, theme packs (full CRUD), health.
  - Correct status codes: 201 + `Location`, 204, 404 for other people's resources, 409, 429 with `Retry-After`.
  - OpenAPI 3.1 at `/api/openapi.json`, generated from the same schemas the handlers validate with.
- **Security.**
  - Input validated with Zod; host and participant tokens are random, stored as hashes, and sent in httpOnly
    cookies.
  - Passwords hashed with scrypt; the account session is a sealed cookie.
  - Per-IP rate limits, with one scale setting for venue Wi-Fi (many phones behind one IP).
  - A Content Security Policy with a per-response nonce and no `unsafe-eval`.
  - Uploaded photos are re-encoded, which strips metadata.

---

## 4. Testing and quality

| Level                 | Tool                                  | Count / scope                                                                   |
| --------------------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| Unit + property-based | Vitest + fast-check                   | domain rules (rotation in telephone chains, scoring, duel pairing, flood fill…) |
| Integration           | Vitest + real `mongod`                | repositories, the full game loop, restart mid-game                              |
| End-to-end            | Playwright                            | 47 tests: journeys on a 4:3 host + phone, every host format "fits" check, CLS   |
| Accessibility         | axe-core in Playwright                | WCAG 2.1 A/AA on the main screens: 0 violations (2 issues found and fixed)      |
| Security              | Playwright                            | headers, nonce on every script, no CSP violation on any screen                  |
| Static                | ESLint, Stylelint, `vue-tsc` (strict) | every push                                                                      |

122 unit and integration tests and 47 E2E tests run in GitHub Actions on every push. The E2E tests run against the
production build and a throw-away database.

Flaky tests were treated as bugs. Each one was traced to its cause, for example:

- a click before hydration;
- a canvas measured during its entry animation;
- a short id found by chance inside a random key.

**Load:** in a production rehearsal, 40 bots joined from **one IP address** (the venue Wi-Fi case) and played a
round. Nothing was rate-limited, the server used about 100 MB of memory, and the average latency was 1 ms.

**[After deployment: Lighthouse scores for the home page and a phone room.]**

---

## 5. Deployment

The application runs on **Render** (free web service) with **MongoDB Atlas M0**, configured in `render.yaml`.

- Render deploys `main` only after CI passes.
- Secrets live only in the Render dashboard.
- The README contains the runbook.
- Free instances sleep after 15 minutes, so the presentation checklist starts with waking the app.

**[URL: https://….onrender.com]**

---

## Conclusion

The project produced a working real-time game that meets the acceptance criteria of the specification and the
course requirements:

- Nuxt 4 as the framework;
- more than five dynamic elements;
- SCSS with PostCSS;
- MongoDB (NoSQL);
- a documented RESTful API;
- the best practices: typed contracts, validation, automated tests at every level, CI, security headers,
  accessibility checks, recorded decisions.

**Limitations:**

- one server instance (live rooms are in memory);
- the free hosting tier sleeps;
- moderation is manual (by the host).

**Possible next steps:**

- more modes on the existing `GameMode` interface (a pictures-only chain, team rounds);
- several server instances with a shared message bus;
- sound effects.

---

## References

1. Nuxt documentation. https://nuxt.com/docs
2. Vue.js documentation. https://vuejs.org/guide
3. MongoDB manual (TTL indexes, unique indexes, aggregation). https://www.mongodb.com/docs/manual
4. Zod documentation. https://zod.dev
5. MDN: WebSocket API; Pointer Events; Content Security Policy. https://developer.mozilla.org
6. W3C: Web Content Accessibility Guidelines (WCAG) 2.1. https://www.w3.org/TR/WCAG21
7. OpenAPI Specification 3.1. https://spec.openapis.org/oas/v3.1.0
8. DiceBear avatars (Open Peeps by Pablo Stanley, CC0). https://www.dicebear.com
9. Render documentation: Blueprints. https://render.com/docs/blueprint-spec
10. M. Nygard. "Documenting Architecture Decisions", 2011.

## Appendices

- A. Screenshots: `changes/assets/` (host formats 4:3/16:9/21:9/portrait, phone screens, gallery, telephone
  reveal, rehearsal with 40 participants).
- B. Specification `docs/spec.md`; architecture `docs/architecture.md`; ADRs `docs/adr/`.
- C. Step log `changes/README.md`.
- D. Repository: https://github.com/Alexander-2049/doodle-duel **[make it accessible to the lecturer]**.
