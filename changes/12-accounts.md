# 12 · Optional accounts

**Date:** 2026-12-06

## Goal (spec J5, AC5.1, AC4.2; ADR-0005)

- Playing still never needs an account. An account is for the **host**: games created while signed in are listed
  under **My games** with their numbers and a link to the gallery.
- Sign in and registration with **inline validation** (the same Zod schema as the server) and clear server errors.
- Sign out and **delete the account** (data minimisation).

## What was added

### Dependency

**nuxt-auth-utils 0.6.2** (MIT; npm maintainers atinux and danielroe of the Nuxt core team; last release 2026-11-06): sealed
session cookie (`dd-session`, httpOnly, `SameSite=Lax`, 30 days), `hashPassword` / `verifyPassword` (scrypt), the
`useUserSession()` composable. The cookie is sealed with a key derived from Nuxt's `appSecret` (`NUXT_APP_SECRET`,
generated automatically in dev; production builds refuse to seal sessions without it, which the first E2E run
showed: "`appSecret` is not set"). The E2E server sets a synthetic secret; real ones go into the hosting panel only.

`npm audit` reports 10 advisories (tar, minimatch). They all come from build tooling (`nitropack → @vercel/nft`,
`archiver`, `eslint`), were there before this step, and do not reach the running server's request handling. The
suggested fix is `npm audit fix --force` with breaking downgrades, so it is left to the Nuxt updates.

### REST API

| Method and path           | What it does                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /api/auth/register` | `{name, email, password}` → 201 + session. 409 `email_taken`. 5 per IP and minute                            |
| `POST /api/auth/login`    | `{email, password}` → 200 + session. 401 `bad_credentials` for both unknown email and wrong password. 10/min |
| `POST /api/auth/logout`   | 204, clears the session                                                                                      |
| `GET /api/me/games`       | 401 without a session. The account's games: code, date, status, rounds, players, drawings, votes, winner     |
| `DELETE /api/me`          | 401 without a session. Unlinks the games (`ownerId → null`), deletes the user, clears the session; 204       |
| `GET /api/_auth/session`  | Built into the module: the public user (`id`, `name`, `email`), never the hash                               |

- Emails are trimmed and lower-cased before validation, so ` ANNA@Example.com` and `anna@example.com` are one
  account (unique index on `users.email`).
- Login with an unknown email still runs `verifyPassword` against a dummy hash, so the response time does not tell
  whether the email exists.
- `POST /api/rooms` stores `ownerId` when a session is present; nothing else about a room changes.

### MongoDB

- `users` collection, unique index `email`.
- `rooms`: partial index `owner_games` (`ownerId`, `createdAt`) for accounts only.
- **My games** is one aggregation: `$match` owner → `$lookup` (pipeline with `let`) into `drawings` (non-blank) and
  `votes` counts → `$sortArray` of participants by score for the winner (only if someone scored).

### UI

- `/account`: two tabs (sign in / create account), fields with errors under them after the field is left or the
  form is sent, server errors in an alert, translated (en/lv/ru) via the error code.
- Signed in: greeting, sign out, delete (confirmation in a sheet, no browser dialog), the list of games as cards with
  a gallery link for games that have finished rounds.
- Entry points: 👤 + name in the page header; on the home page "sign in to keep your games →" / "my games (name) →"
  in the host card and a 👤 icon in the header (the phone room header has none, so nothing leads away from a game).

### Retention

Games created by an account expire after 30 days like everybody's (TTL from step 4). An account keeps only the list
while the games exist; keeping drawings longer would keep other players' drawings, which they never agreed to.

## Tests

- Unit `tests/unit/account-schemas.test.ts`: normalisation and limits of email, password, name.
- Integration `tests/integration/accounts.test.ts` (real `mongod`): duplicate email → `DuplicateEmailError`;
  my-games aggregation (counts, winner, other owners' games excluded, `forgetOwner`).
- E2E `tests/e2e/accounts.spec.ts`: inline errors (`aria-invalid`) → register with an upper-case email → no games →
  create a game → it is listed → same email from another browser → "already exists" → sign out → wrong password →
  inline error → sign in → the cookie is httpOnly and invisible to `document.cookie` → delete → login gives 401.

### Two existing tests fixed (the code was right, the tests were wrong)

- **`duels.test.ts`, property "coverage stays balanced".** It asserted that the counts of how often each pair was
  shown differ by at most 2. fast-check found a counterexample with ~1 in 3000 inputs: 3 drawings, voters
  `[p3,p6,p3,p4,p2,p6,p6]`, rng 0 → counts 4 / 1 / 2, because the authors may not judge pairs with their own drawing
  and nobody gets a pair twice. Each assignment still picked a least-shown allowed pair. The test now checks exactly
  that rule at **every** assignment (and that "no duel" only happens when no allowed pair is left), which is stronger
  than the global bound. Verified with 50 000 runs.
- **`drawing.spec.ts`, wall fits every host format.** About 1 run in 3 failed at 21:9 with a tile bottom of 1120 px
  on a 1080 px screen. Sampling the layout every 50 ms after the resize showed the cause: the old format's tiles are
  still there right after `setViewportSize`, then the grid re-fits and the tiles slide in (FLIP, ~300 ms), ending at
  1050 px. The old poll could pass on the not-yet-changed layout. The test now waits until the layout has changed
  and is stable for 150 ms, then runs the same strict per-tile checks.

## Verified

- `npm run check`: lint, typecheck, 93 unit + integration tests.
- `npm run build && npm run test:e2e`: 34 passed, 9 full runs in a row after the fixes.

| Phone: inline errors                        | Phone: my games                      |
| ------------------------------------------- | ------------------------------------ |
| ![](assets/12-01-phone-register-errors.png) | ![](assets/12-04-phone-my-games.png) |

![Desktop: my games, one game in the lobby and one finished with a gallery](assets/12-02-desktop-my-games.png)

![Home page signed in: "my games (name)" under Create a game, 👤 in the header](assets/12-03-desktop-home-signed-in.png)
