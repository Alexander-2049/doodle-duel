# 15 · Theme packs

**Spec J5:**

- AC5.2: an account user can create, edit (add, remove, reorder prompts) and delete theme packs, and choose one when
  creating a game.
- AC5.3: without an account, built-in theme packs are available.

## What was added

### Built-in packs (everyone)

`shared/i18n/prompts.ts` now holds three packs, each translated into EN/LV/RU:

| id        | Name (EN)    | Prompts                   |
| --------- | ------------ | ------------------------- |
| `classic` | Classic      | 30 (the old default list) |
| `animals` | Animals      | 12                        |
| `campus`  | Student life | 12                        |

As before, the English text is the prompt's id. `localizePrompt` translates every built-in prompt, and prompts that
people wrote are shown as written.

### Own packs (account users), REST

The new collection `theme_packs` stores `{ ownerId, name, prompts[] (ordered), createdAt, updatedAt }` and has an index
`(ownerId, updatedAt)`. Every repository query is scoped to `ownerId`, so another account's pack is a 404 rather than
a 403: you cannot even find out that it exists.

| Method + path                  | Who            | What                                                             |
| ------------------------------ | -------------- | ---------------------------------------------------------------- |
| `GET /api/theme-packs`         | anyone         | built-in packs, plus your own when signed in (no prompt texts)   |
| `POST /api/theme-packs`        | account        | create, **201** + `Location`; max 50 per account (409)           |
| `GET /api/theme-packs/{id}`    | anyone / owner | a built-in pack, or your own                                     |
| `PUT /api/theme-packs/{id}`    | owner          | replace name + ordered prompts (add, remove, reorder in one PUT) |
| `DELETE /api/theme-packs/{id}` | owner          | **204**                                                          |

Validation is shared with the editor (`shared/schemas/theme-pack.ts`):

- control characters are removed and whitespace is collapsed;
- the name is 2–40 characters;
- a pack has 3–100 prompts of 2–60 characters each;
- each prompt appears only once (case-insensitive).

Deleting the account deletes its packs: they are personal, unlike the games, which other people played too.

### Games use a copy

`settings.packId` (default `classic`) is chosen in the lobby with a select under the mode picker. Built-in packs
are offered to everyone; own packs are offered only when the game was created by a signed-in account. The room
**copies** the pack's prompts into its state (`RoomState.prompts`, saved with the room), and both modes draw prompts
from that copy. So:

- editing or deleting a pack never changes a running game;
- a server restart keeps the pool.

The lookup of the pack runs **inside the room's mutation queue** (`RoomManager.setPack(code, id, resolve)`). The
first E2E run caught a race here: the host picked a pack and pressed Start at once, so `start` overtook the slower
database lookup and the game used Classic. The integration test now reproduces this with a slow resolver.

### Editor

- `/packs/new` and `/packs/{id}`: name, numbered prompt list with ↑ / ↓ / ✕ buttons (each with an accessible name such as
  "Move prompt 3 up"), a "new prompt" field (Enter adds; duplicates are flagged inline), save, and delete with
  confirmation.
- The status line ("saved" or the error) has a reserved height, so nothing jumps.
- The account page has a "My theme packs" list with prompt counts and a "+ New theme pack" link.

## Screenshots

| Validation (nothing sent)                       | Saved pack                              |
| ----------------------------------------------- | --------------------------------------- |
| ![validation](assets/15-01-pack-validation.png) | ![editor](assets/15-02-pack-editor.png) |

| Account: my packs                          | Lobby picker (4:3)                        |
| ------------------------------------------ | ----------------------------------------- |
| ![account](assets/15-03-account-packs.png) | ![lobby](assets/15-04-lobby-pack-4x3.png) |

Phone editor: ![phone](assets/15-05-pack-editor-phone.png)

## Verified

- Unit tests `tests/unit/theme-pack.test.ts`: input cleaning and limits, id format, the built-in packs are
  translated, and a game draws from its own pool (Classic when it has none).
- Integration tests `tests/integration/theme-packs.test.ts` (real `mongod`):
  - CRUD is scoped to the owner;
  - the list is ordered;
  - delete-by-owner works;
  - the room uses the copied pool, which is saved with the room;
  - the pack is locked after the start;
  - a slow pack lookup followed by an immediate start applies in order.
- E2E `tests/e2e/theme-packs.spec.ts`:
  - register, then try to save an empty pack (inline errors appear);
  - add 3 prompts with Enter; a duplicate is flagged;
  - reorder, save, reload (the order is kept); remove + add, save;
  - the account list shows the pack;
  - a stranger gets a 404;
  - a game with the pack: the prompt on the projector and the phone comes from the pack;
  - delete with confirmation.
- `npm run check` passes: 115 unit and integration tests. The full E2E suite (44 tests, including the fit tests for
  every host format with the taller lobby panel) passed twice in a row.
