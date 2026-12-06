# AGENTS.md

Instructions for AI coding agents (Claude Code, Codex, Cursor, …) working in this repository.
Keep this file short; details live in `docs/`.

## Project

Doodle Duel: a live multiplayer drawing game (host screen/projector + phones). Nuxt 4 (Vue 3 SSR + Nitro REST/WebSocket),
MongoDB, SCSS + PostCSS, TypeScript strict. Course final project, so the README requirement checklist matters.

**Read first:** `docs/spec.md` (what and why, acceptance criteria) → `docs/architecture.md` → `docs/adr/`.
Do not re-decide anything an ADR already settles; propose a new ADR instead.

## Commands

| Command                                                                                                           | What it does                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `npm run db`                                                                                                      | Start local MongoDB (real `mongod` via mongodb-memory-server, replica set `rs0`, data in `.data/mongo`). Keep it running. |
| `npm run dev`                                                                                                     | Nuxt dev server on http://localhost:3000 (also exposed on the LAN for phones)                                             |
| `npm run lint` / `lint:fix`                                                                                       | ESLint + Stylelint                                                                                                        |
| `npm run typecheck`                                                                                               | `nuxt typecheck` (vue-tsc, strict + `noUncheckedIndexedAccess`)                                                           |
| `npm test`                                                                                                        | Vitest: `unit` + `integration` projects (integration starts its own throw-away `mongod`)                                  |
| `npm run build && npm run test:e2e`                                                                               | Playwright E2E against the production build + throw-away `mongod` (`scripts/e2e-server.mjs`)                              |
| `npm run check`                                                                                                   | lint + typecheck + tests                                                                                                  |
| `node scripts/screenshot.mjs <url> changes/assets/NN-MM-x.png [4x3\|16x10\|16x9\|21x9\|portrait\|phone] [--full]` | Documentation screenshots                                                                                                 |

## Workflow: every change follows this loop

1. **Plan** for any non-trivial change; check it against the spec's acceptance criteria.
2. **Implement** a small vertical slice.
3. **Run & verify:** lint, typecheck, tests, start the dev server, hit the changed REST endpoints, check the UI (Playwright screenshots,
   phone viewport and host viewports 4:3 / 16:9 / 21:9 / portrait).
4. **Check** the course requirements checklist in `README.md` and tick what is now done.
5. **Document** in `changes/NN-<slug>.md` (what was added/changed/verified + screenshots/diagrams) and add a row to `changes/README.md`
   (fill in the previous step's commit hashes).
6. **Commit** (Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`).

Assets go to `changes/assets/NN-MM-<slug>.png` (`NN` step, `MM` order) so they sort chronologically.

## Architecture rules

- `server/domain/`: pure TypeScript, no I/O, no `Date.now()`/`Math.random()` (inject clock and RNG). Unit + property tests (fast-check).
- `server/api/`: thin handlers, validate input with Zod schemas from `shared/schemas/`.
- `server/repositories/`: the only place that talks to MongoDB. Integration-tested against real `mongod` (mongodb-memory-server).
- `shared/schemas/`: the single source of truth for REST and WebSocket contracts (Zod → types).
- UI: build screens from `app/components/ui/` and the SCSS tokens; do not invent ad-hoc colours, spacing or durations.
- Every interactive element has an accessible name; animations respect `prefers-reduced-motion`.
- Host screen layouts must work at any aspect ratio (4:3 is the presentation default).

## Don'ts

- Do not weaken, skip or delete tests to make CI green. Fix the code or explain why the test is wrong.
- Do not read or write `.env*` files with real secrets; use `.env.example` and synthetic data only.
- Do not add dependencies without checking that the package exists, is maintained and has a compatible licence. Record notable ones in the README.
- Do not use Docker (not available on the dev machine).
- Do not `git push --force`, rewrite history, create remote repositories or deploy without the author's explicit approval.
- Do not commit generated output (`.nuxt/`, `.output/`, reports).

## Definition of done

- Acceptance criteria of the touched journey are met and covered by tests where practical.
- `lint`, `typecheck`, unit/integration and relevant E2E tests pass.
- Screens checked on a phone viewport and on the host viewports; no console errors.
- `changes/NN-*.md` written, index updated, README checklist updated, committed.
