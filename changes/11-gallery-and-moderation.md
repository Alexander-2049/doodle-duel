# 11 · Gallery, statistics and moderation

**Date:** 2026-12-06

## Goal (spec J4, AC4.1; plan: dynamic element #8, moderation)

- After a game, everyone with the link opens the **gallery**: drawings grouped by round, with stroke-by-stroke replay
  and filters by round and author.
- **Numbers** for one game and for the whole site, computed by **MongoDB aggregation pipelines**.
- **Moderation:** the host hides a drawing, live on the projector during the game or later in the gallery.

## What was added

### Game id

Room codes are reused once a game is over, so the gallery cannot be addressed by the code alone. A game is
`CODE-<createdAt in base 36>`, e.g. `/g/9WUPD-mxc9daau`, defined in `shared/schemas/gallery.ts` and sent in the
WebSocket snapshot (`gameId`).

### REST API

| Method and path                                          | What it does                                                                                                                |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/games/{id}`                                    | Rounds that are over (with prompts), players, `isHost`, per-game statistics                                                 |
| `GET /api/games/{id}/drawings?round=&author=`            | Strokes for replay. No blank drawings. Hidden drawings go to the host only                                                  |
| `PATCH /api/games/{id}/drawings/{round}/{participantId}` | `{hidden}`. Host only (cookie), 403 otherwise. Live game → room manager; finished game → MongoDB directly                   |
| `GET /api/stats`                                         | Site-wide: games, finished games, participants, drawings, votes, 7 days per day, most drawn prompts (`cache-control: 30 s`) |

**No spoilers.** A running round is never in the gallery (`finishedRounds()`): during voting it would reveal who drew
what.

### Aggregation pipelines (`server/repositories/*`)

| Collection | Pipeline                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `drawings` | `$match` (game, not blank, not hidden, finished rounds) → `$facet`: totals (`$sum`, `$size` of strokes), per round, per player (wins)                                          |
| `votes`    | `$facet`: votes per round, duels judged per voter, and the **closest duel**: `$group` by side → `$group` by duel → `gap = 2·most − total` → `$sort` by gap, then by most votes |
| `rooms`    | `$facet`: games / finished / participants (`$size`), and `$unwind` of the used prompts → top 5                                                                                 |
| both       | per day: `$dateToString` → `$group` (new indexes `updatedAt`, `at`). The API fills in empty days                                                                               |

A hidden drawing does not count. Its duels cannot become the "closest duel" (`$nor` over the hidden sides), because
nobody may see that drawing.

New index `rooms {code, createdAt}`: the gallery and every room save look a game up by these two fields.

### Moderation

```mermaid
sequenceDiagram
  participant H as Projector (host)
  participant API as PATCH /api/games/…/drawings/1/kate
  participant RM as RoomManager
  participant P as Phones (voting)
  H->>API: {hidden: true}  (cookie dd_host_CODE)
  API->>RM: hideDrawing(code, createdAt, 1, kate, true)
  RM->>RM: room.hiddenDrawings += "1:kate" (saved to MongoDB)
  RM->>RM: withdrawDrawing(duels): pairs and votes with Kate's drawing are removed
  RM-->>P: new duel for every voter who was looking at it
  RM-->>H: phase {hidden: [kate]}  → the card is blurred: "hidden by the host"
  RM->>RM: drawings.hidden = true (after the board is flushed)
```

- **Domain:** `withdrawDrawing` in `duels.ts` and `setDrawingHidden`, `isDrawingHidden`, `hiddenInRound` in
  `room.ts`, all pure and unit-tested. A drawing hidden during the drawing phase never enters the duels, and one hidden
  during voting leaves them at once and scores nothing. If nobody has anything left to judge, the voting ends early,
  as with the last vote.
- **Source of truth:** `room.hiddenDrawings`. The `hidden` flag on the drawing mirrors it for the queries.
- **UI:** on the projector a 🙈 button appears on each card on hover or focus, and is always shown on touch screens
  (`ModerateButton`). The live wall and the voting wall show a hidden card blurred and grey, with a 👁️ button to show
  it again. A drawing hidden during the results is taken off the podium. In the gallery the host can hide and show
  drawings too.

### Gallery page `/g/{id}`

- Number cards (drawings, votes, strokes, closest duel), a **rounds** table and a **players** table. Clicking a round
  or a player in a table filters the gallery, so the statistics double as filters.
- Filters live in the URL (`?round=2&author=…`), so a filtered gallery can be shared.
- Drawings as taped polaroids, 2 columns on a phone and 4 on a desktop. Tapping one opens a sheet with a **replay**
  in the original stroke order and rhythm, plus "↻ replay".
- Empty, loading and not-found states. Every string is in EN, LV and RU.
- Links: the final screen of the projector (link, plus a QR in the side panel) and the final screen of every phone.

### Site statistics `/stats`

Five numbers, the last 7 days and the most drawn prompts, each shown in the reader's language.

## Fixed along the way

- **Replay left straight "tails".** A half-drawn stroke ends in a straight segment that becomes a curve once more
  points arrive. Painting only the new part left the old tails on the canvas, which was also visible on the results
  podium. `DrawingReplay` now repaints the frame whenever a stroke grows.
- **Final screen:** the gallery QR first pushed the podium onto the title. It now sits in the side panel, where the
  join QR is in the lobby.
- **"judges online"** on the voting screen was still in English; it is now translated with plural forms.
- **Unstable E2E runs.** Two to three random multi-device tests failed on full runs. Root cause: creating a game is
  limited to 10 per minute per IP, and the suite creates more than that from localhost, so the last tests got
  "Could not create a game" and timed out. The limit is now configurable (`NUXT_CREATE_RATE_LIMIT`, still 10 by
  default) and raised for the suite only. Also:
  - local Playwright workers are capped at 4 (the default of 8 on a 16-core machine overloads the single server);
  - the screen-format check in `drawing.spec` polls until the layout has settled instead of a fixed 250 ms wait.
    It checks exactly the same bounds as before.

## Screenshots

Projector: the host hides Ivo's drawing during the drawing phase (the 🙈 button appears on hover):

![](assets/11-01-host-moderation.png)

Final screen: link to the gallery, QR for the phones in the side panel:

![](assets/11-02-host-final-gallery.png)

| Phone: numbers and tables           | Phone: drawings with wins                | Phone: replay                      | Latvian, filtered to round 2                  |
| ----------------------------------- | ---------------------------------------- | ---------------------------------- | --------------------------------------------- |
| ![](assets/11-03-phone-gallery.png) | ![](assets/11-04-phone-gallery-grid.png) | ![](assets/11-05-phone-replay.png) | ![](assets/11-07-phone-gallery-round2-lv.png) |

Desktop gallery as seen by the host (Ivo's hidden drawing is blurred and only the host gets it):

![](assets/11-06-gallery-desktop-host.png)

Site statistics:

![](assets/11-08-stats.png)

## Tests

| Suite                               | What is covered                                                                                                                                                                                                                                                                   |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/moderation.test.ts`     | hide and show (idempotent), unplayed rounds rejected, rooms saved before this step; withdrawing a drawing drops its pairs and votes, frees the voters looking at it, keeps the other votes; nothing left with two drawings                                                        |
| `tests/integration/gallery.test.ts` | real MongoDB: hidden during voting → nobody gets it in a duel, the projector gets `phase.hidden`, its author scores 0; gallery queries with and without hidden; `$facet` numbers; closest duel with and without hidden sides; finished game moderated in MongoDB; site statistics |
| `tests/e2e/gallery.spec.ts`         | 5 browsers: hide on the projector (hover), voting without it, final QR, phone gallery (2 drawings), round and author filters in the URL, replay sheet, REST (hidden never sent, 403 for non-host, 404 for unknown game), host shows it again, `/stats`                            |

```text
npm run check     → lint, typecheck, 88 tests passed
npm run test:e2e  → 33 passed (5 runs in a row, ~54 s each)
```

## Requirements progress

- **3 Dynamic elements:** #8 gallery with animated replay and live filters is done. Moderation updates every
  projector live.
- **6 NoSQL:** aggregation pipelines (`$facet`, `$group`, `$unwind`, `$dateToString`), plus new indexes matching
  the queries.
- **7 REST:** a resource `games` with sub-resources `drawings`, `PATCH` for a partial update, correct status codes
  (400, 403, 404), query filters, cache header on `/api/stats`.
- **8 Best practices:** no spoilers before the votes, server-side authorisation, data minimisation (hidden drawings
  never leave the server for others), shareable URLs.

## Next step

12 · Optional accounts: email and password, "my games" with statistics (AC4.2).
