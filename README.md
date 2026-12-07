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

- [`NEXT-STEPS.md`](NEXT-STEPS.md): what is left for the author (deployment with own accounts, TSI report template, submission), in Russian
- [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md): instructions for AI coding agents (workflow, rules, definition of done)
- [`docs/spec.md`](docs/spec.md): product specification (roles, rules, user journeys, acceptance criteria)
- [`docs/architecture.md`](docs/architecture.md): architecture diagrams, data model, WebSocket protocol
- [`docs/adr/`](docs/adr/README.md): architecture decision records
- [`changes/`](changes/README.md): step-by-step development log (what was added, changed and verified, with screenshots)
- [`docs/report/`](docs/report/): drafts of the course report (content for the TSI template) and the presentation plan
- REST API: OpenAPI 3.1 at `GET /api/openapi.json`, generated from the same Zod schemas the handlers validate with
  ([`server/utils/openapi.ts`](server/utils/openapi.ts)); a unit test keeps it in step with `server/api/`.

## Deployment & services

| Service              | Plan      | What for                                                               |
| -------------------- | --------- | ---------------------------------------------------------------------- |
| GitHub + Actions     | free      | repository, CI on every push (lint, types, unit/integration, E2E)      |
| Render (web service) | Free      | runs `node .output/server/index.mjs`: pages, REST and WebSocket, HTTPS |
| MongoDB Atlas        | M0 (free) | production database (replica set, TTL indexes for 30-day expiry)       |

Configuration lives in [`render.yaml`](render.yaml) (a Render Blueprint, ADR-0004); secrets are only entered in
the dashboards. Every variable is listed in [`.env.example`](.env.example).

### First deployment (about 15 minutes)

1. **Atlas:** create a free **M0** cluster (region: Frankfurt, close to Render's). Then:
   - _Database Access_: add a user with a generated password and the role _readWrite_ on `doodle-duel`;
   - _Network Access_: allow `0.0.0.0/0`, because Render's free plan has no fixed outgoing IP. The database user
     and its password protect the data.
   - _Connect → Drivers_: copy the `mongodb+srv://…` string.
2. **Render:** _New → Blueprint_, then pick this repository. Render reads `render.yaml`. When it asks, paste:
   - `NUXT_MONGO_URI` (the Atlas string);
   - `NUXT_SITE_URL` (`https://<service>.onrender.com`; it can be filled in after the first deploy, since the
     name is known then).

   `NUXT_APP_SECRET` is generated by Render.

3. Wait for the build. Then check `https://<service>.onrender.com/api/health`: it should say
   `"database":{"ok":true}`.
4. From then on, each push to `main` deploys **after CI passes** (`autoDeployTrigger: checksPass`).

### Production settings worth knowing

- **`NUXT_RATE_LIMIT_SCALE=8`.** Limits count per IP address. A lecture hall on one Wi-Fi is _one_ public IP for
  every phone in it, so production multiplies every limit by 8 (e.g. 160 joins per minute).
- **`NUXT_SESSION_COOKIE_SECURE=true`.** The account cookie is only sent over HTTPS. HSTS is sent only when the
  request came over HTTPS, so a local game on the LAN keeps working over plain HTTP.
- **Cold starts.** The free instance sleeps after ~15 minutes without traffic, and waking takes about a minute.
  Open `/api/health` a few minutes before a presentation.

### Rehearsal (before the first deployment)

The production build was run locally with the production settings (`NODE_ENV=production`, secure cookies, HTTPS
through the proxy header, scale 8). 40 bots joined from a single IP and played a round. Nothing was rate-limited,
the server used ~100 MB of the 512 MB the free plan has, and the average latency was 1 ms. Details are in
[`changes/17-deploy-prep.md`](changes/17-deploy-prep.md).
