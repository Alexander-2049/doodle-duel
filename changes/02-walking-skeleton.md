# 02 · Walking skeleton

**Date:** 2026-12-06

## Goal

One thin, working path through every layer (browser → Nuxt SSR → REST API → MongoDB) together with the whole
feedback loop: linters, strict types, unit/property/integration/E2E tests, CI and editor hooks. Every following
feature lands in this loop.

## What was added

### Application

| Path                                             | Purpose                                                                                                                                                                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nuxt.config.ts`                                 | Nuxt 4.7 config: `<meta name="author">`, runtime config for MongoDB, TS `strict` + `noUncheckedIndexedAccess` for app/server/shared, **Nitro WebSocket** enabled, PostCSS `postcss-preset-env` (autoprefixer + cssnano come with Nuxt) |
| `shared/schemas/health.ts`                       | First shared **Zod** contract (`HealthResponseSchema`), used by the server, the page and the tests                                                                                                                                     |
| `server/utils/mongo.ts`                          | One lazily-created `MongoClient` per process (`useDb()`), closed by `server/plugins/mongo.ts` on shutdown                                                                                                                              |
| `server/repositories/health.ts`                  | `pingDatabase(db)`: MongoDB `ping` + latency, never throws                                                                                                                                                                             |
| `server/api/health.get.ts`                       | **`GET /api/health`** → `200 ok` / `503 degraded`, `Cache-Control: no-store`                                                                                                                                                           |
| `server/domain/room-code.ts`                     | First pure domain module: readable room codes without ambiguous characters (`0/O`, `1/I/L`), RNG injected                                                                                                                              |
| `app/layouts/default.vue`, `app/pages/index.vue` | Minimal page that renders the health status via SSR (`useFetch`) and the author credit in the footer                                                                                                                                   |

### Database without Docker

`scripts/dev-db.mjs` (`npm run db`) starts the **official `mongod` binary** via mongodb-memory-server as a single-node
replica set `rs0` on port 27017 with persistent data in `.data/mongo`. Tests start their own throw-away instance.

### Quality tooling

| Tool                                   | Config                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint (`@nuxt/eslint`)                | `eslint.config.mjs`                                                                                                                            |
| Stylelint (standard SCSS + Vue)        | `.stylelintrc.json`                                                                                                                            |
| Prettier                               | `.prettierrc.json`                                                                                                                             |
| Vitest projects `unit` + `integration` | `vitest.config.ts`, `tests/integration/global-setup.ts` (real `mongod`)                                                                        |
| fast-check (property-based tests)      | `tests/unit/room-code.test.ts`                                                                                                                 |
| Playwright (host 4:3 + phone)          | `playwright.config.ts`, `scripts/e2e-server.mjs` (production build + throw-away `mongod`)                                                      |
| GitHub Actions                         | `.github/workflows/ci.yml`: lint → typecheck → unit + integration → build → E2E                                                                |
| Claude Code hooks/permissions          | `.claude/settings.json`: after every edit, Prettier/ESLint/Stylelint auto-fix the file; `.env*`, force-push, `reset --hard`, docker are denied |
| Screenshot helper                      | `scripts/screenshot.mjs`: documentation screenshots at the supported viewports                                                                 |

```mermaid
flowchart LR
  B[Browser] -- "SSR GET /" --> N[Nuxt page]
  N -- "useFetch /api/health" --> A["GET /api/health"]
  A --> R["pingDatabase()"] --> M[(mongod rs0)]
```

## Verification

| Check                               | Result                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`                      | ✅ no problems                                                                                                                              |
| `npm run typecheck`                 | ✅ no errors. A probe file with `const b: number = a[0]` failed as expected, which proves `noUncheckedIndexedAccess` applies to server code |
| `npm test`                          | ✅ 2 files, 7 tests (4 unit incl. 2 property-based, 2 integration against real `mongod`)                                                    |
| `npm run build`                     | ✅ build complete in 7.5 s                                                                                                                  |
| `npm run test:e2e`                  | ✅ 4 passed (host 4:3 + phone): API contract, page renders, author visible, no console errors                                               |
| `curl -i localhost:3000/api/health` | ✅ `HTTP 200`, `database.ok: true`, `latencyMs: 1.7`                                                                                        |
| MongoDB without Docker              | ✅ `npm run db` → `mongodb://127.0.0.1:27017/?replicaSet=rs0`                                                                               |

Found and fixed during verification: the first E2E run failed with **“Hydration completed but contains mismatches”**
because the health check ran only in the browser (`server: false`). It now runs during SSR and hydrates the same data.

```
$ curl -i http://localhost:3000/api/health
HTTP/1.1 200 OK
{ "status": "ok", "version": "0.1.0", "uptimeSec": 1, "time": "2026-12-06T14:19:48.617Z",
  "database": { "ok": true, "latencyMs": 1.7 } }
```

| Home page, host 4:3                           | Phone                                        | `GET /api/health`                        |
| --------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| ![home 4:3](assets/02-01-home-health-4x3.png) | ![phone](assets/02-02-home-health-phone.png) | ![api](assets/02-03-api-health-json.png) |

### Dependency audit

`npm audit` reports 14 issues (13 moderate, 1 high). All are in transitive **build/test-time** dependencies
(`glob`, `minimatch`, `tar`, `archiver` via Nitro's build, `js-beautify` via `@vue/test-utils`, `mongodb-memory-server`
extraction). None of them is in the server runtime bundle. The suggested fixes are downgrades of Nuxt, so they are tracked rather than forced.

## Requirements progress

- [x] **2. Framework**: Nuxt 4 is set up.
- Database (6, 6.1 NoSQL) and REST (7) have their first piece in place (`/api/health` against MongoDB) and get ticked once real features use them.

## Next step

03 · Design system: SCSS tokens, mixins, PostCSS, sketchbook UI components, `/styleguide`, layouts for 4:3 / 16:9 / 21:9 / portrait.
