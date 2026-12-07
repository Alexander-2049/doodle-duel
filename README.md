# Doodle Duel

> Working title. Live multiplayer drawing game for the **projector + phones** format.

The host opens the game on a big screen and shares a room code or QR. Everyone joins from their phones,
draws on the given theme, and votes in head‑to‑head duels. The server runs the rounds automatically
(draw → vote → results → next theme), so the game plays on its own while the presenter talks. A second mode,
**telephone**, passes drawings and guesses along chains of players (draw → guess → draw …) and reveals them at the end. A live
**tech HUD** on the projector shows online users, WebSocket messages/s, MongoDB writes/s and latency.

Final project for the **Web Programming** course (TSI, 7th semester).

|                     |                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework           | Nuxt 4 (Vue 3, SSR) + Nitro (REST API + WebSocket)                                                                                              |
| Database            | MongoDB (NoSQL)                                                                                                                                 |
| Styles              | SCSS (preprocessor) + PostCSS / Autoprefixer / cssnano (postprocessors)                                                                         |
| Tests               | Vitest, fast-check, mongodb-memory-server (real mongod), Playwright, axe-core for Playwright (MPL-2.0, accessibility checks; dev only)          |
| Avatars, UI details | DiceBear Open Peeps (CC0), sharp (photo re-encoding), rough.js, uqr (QR codes), GSAP (free “Standard no-charge” licence), canvas-confetti (ISC) |
| Accounts            | nuxt-auth-utils (MIT): sealed httpOnly session cookie, scrypt password hashes                                                                   |
| Hosting (planned)   | Render (app) + MongoDB Atlas M0 (DB) + GitHub Actions (CI). See [Deployment](#deployment--services)                                             |

---

## Course requirements: task checklist

### Deliverables

- [ ] **Report** in PDF using the TSI classic template, describing how the implementation was carried out.
- [ ] **Final presentation** (PPT/PDF): the project, the final result, and what was done. Presented during the lecture.
- [ ] **Project files** as a `.zip` or a link to the GitHub repository.

### Project guidelines

- [x] 1. Build a **dynamic web application** using the technologies, practices and tools learned during the course.
- [x] 2. Use a **framework** of choice (e.g. Django, Spring, Symfony, Angular, …). Chosen: Nuxt 4.
- [x] 3. Implement at least **5 dynamic elements**.
- [x] 4. Use **advanced stylesheet techniques**, e.g. SASS.
- [x] 5. Use the learned tools: **style preprocessors and postprocessors**.
- [x] 6. Use a **database** of choice (preferably SQL/NoSQL from the course).
  - [x] 6.1. Use **NoSQL** (bonus points). Chosen: MongoDB.
  - 6.2. Text databases and SQLite count as minimum complexity (not used).
- [x] 7. Use **RESTful APIs** (adds to complexity).
- [ ] 8. Follow **best practices** in web programming (Web Application Construction course).

The checklist is updated as features land. Every step is documented in [`changes/`](changes/README.md).

---

## Run locally

Requirements: Node.js 22+. **No Docker needed**: MongoDB runs as a real `mongod` process started by mongodb-memory-server.

```bash
npm install
npm run db      # terminal 1: local MongoDB (replica set rs0, data in .data/mongo)
npm run dev     # terminal 2: http://localhost:3000
```

Checks: `npm run check` (lint + typecheck + unit + integration), `npm run build && npm run test:e2e` (Playwright).

**Playing on a local network.** Open the host screen on the laptop as usual (`http://localhost:3000`): the projector
shows the laptop's LAN address (e.g. `192.168.0.100:3000/r/ABCDE`) and a QR for it, because phones cannot open
`localhost`. Phones must be on the same Wi-Fi, and the firewall must allow Node.js on private networks. With a real
domain the page's own address is shown; `NUXT_SITE_URL` overrides both.

**After the game.** The final screen shows a QR for the gallery `/g/{game}`: every round's drawings with
stroke-by-stroke replay, filters by round and author, and per-game numbers. Site-wide numbers are at `/stats`. The
host can hide a drawing (projector card or gallery), and it disappears for everyone at once.

**Rate limits.** Per IP and minute: `NUXT_CREATE_RATE_LIMIT` (games, default 10) and `NUXT_JOIN_RATE_LIMIT` (joins,
default 20). The E2E suite raises both, because every browser in it comes from localhost.

**Accounts (optional).** `/account`: email + password; signed in, the games you create are listed there with links to
their galleries. Production needs `NUXT_APP_SECRET` (at least 32 random characters, e.g. `openssl rand -base64 32`):
the session cookie is sealed with a key derived from it; dev generates one. Behind https set
`NUXT_SESSION_COOKIE_SECURE=true`. Deleting an account removes the email, name and password at once; hosted games
expire with everyone else's after 30 days.

**Load test / demo safety net.** `npm run bots -- --code ABCDE --count 30` (start the server with
`NUXT_JOIN_RATE_LIMIT=200`, all bots share one IP). See [changes/08](changes/08-hud-and-bots.md).

## Project documentation

- [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md): instructions for AI coding agents (workflow, rules, definition of done)
- [`docs/spec.md`](docs/spec.md): product specification (roles, rules, user journeys, acceptance criteria)
- [`docs/architecture.md`](docs/architecture.md): architecture diagrams, data model, WebSocket protocol
- [`docs/adr/`](docs/adr/README.md): architecture decision records
- [`changes/`](changes/README.md): step-by-step development log (what was added, changed and verified, with screenshots)
- REST API: OpenAPI 3.1 at `GET /api/openapi.json`, generated from the same Zod schemas the handlers validate with
  ([`server/utils/openapi.ts`](server/utils/openapi.ts)); a unit test keeps it in step with `server/api/`.

## Deployment & services

_To be filled in at the deployment step._
