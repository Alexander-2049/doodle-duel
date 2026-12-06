# 06 · Drawing: phone canvas and the live wall

**Date:** 2026-12-06

## Goal

The core interaction of the game (spec J2, AC2.2, AC2.3, AC2.5):

- players draw on their phones;
- the projector shows every canvas **live, stroke by stroke**;
- undo and clear stay in sync;
- a phone that reloads or reconnects gets its drawing back.

The stroke format follows ADR-0006: normalised vector strokes, not images.

## Data flow

```mermaid
flowchart LR
  subgraph Phone
    PE[Pointer Events<br/>+ coalesced events] --> TH[thin points<br/>distance ≥ 0.0025,<br/>4 decimals]
    TH --> LOC[draw locally<br/>immediately]
    TH --> BAT[batch every 50 ms<br/>≤ 64 points]
  end
  BAT -- "WS draw {round, op}" --> V
  subgraph Server["Nitro (single instance)"]
    V[Zod: DrawOpSchema<br/>+ who/when checks] --> D["domain.applyDrawOp<br/>(limits)"]
    D --> BOARD[DrawingBoard<br/>per room & round]
    BOARD -- "every 40 ms<br/>one message" --> RELAY
    BOARD -- "every 1 s<br/>changed drawings" --> SAVE
  end
  RELAY -- "WS draw {ops[]}" --> WALL[Projector live wall<br/>incremental repaint]
  SAVE --> DB[(MongoDB drawings<br/>unique per player & round)]
  DB -. "after a restart" .-> BOARD
  BOARD -. "snapshot.drawings" .-> Phone
```

### Message and data shapes

```ts
// shared/schemas/drawing.ts
type Point = [x: number, y: number, t: number] // x, y ∈ [0, 1], t = ms since the stroke started
type Stroke = { id: string; color: Palette | 'eraser'; width: 0.008 | 0.016 | 0.03 | 0.055; points: Point[] }
type DrawOp = { op: 'add'; id; color; width; points /* 1..64 */ } | { op: 'undo' } | { op: 'clear' }

// client → server
{ t: 'draw', round: 1, op: DrawOp }
// server → host screens (batched)
{ t: 'draw', round: 1, ops: [{ participantId, op }, ...] }
```

| Limit (server-side)        | Value                                                 | Why                                                  |
| -------------------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| points per batch           | 64                                                    | bounded message size                                 |
| points per stroke          | 1 500                                                 | stops "never lift the finger" streams                |
| strokes per drawing        | 300                                                   | bounded replay and storage                           |
| points per drawing         | 15 000                                                | ≈ 200 KB in MongoDB at most                          |
| late edits after the timer | 1.5 s                                                 | network latency, but no drawing after "pencils down" |
| WS messages per socket     | 80 / s (step 04)                                      | a 50 ms batch rate uses 20 / s                       |
| colours / brush widths     | palette of 10 + eraser / 4 sizes (`z.literal([...])`) | nothing else gets rendered on other screens          |

## What was added

| Area     | File                                                     | What                                                                                                                                                                                                                                        |
| -------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract | `shared/schemas/drawing.ts`                              | Palette, brushes, limits, `PointSchema`, `StrokeSchema`, `DrawOpSchema`, `DrawingViewSchema`. WS messages `draw` (both directions), `snapshot.drawings`.                                                                                    |
| Domain   | `server/domain/drawing.ts`                               | Pure `applyDrawOp` (start/append the **last** stroke only, undo, clear, all limits) and `isBlank` (eraser-only drawings are blank, so they skip duels in step 07).                                                                          |
| Realtime | `server/realtime/drawing-board.ts`                       | Per room and round: in-memory drawings, a relay queue flushed every 40 ms (one message for all players' edits), background saves every second, `close()` relays and saves what is pending.                                                  |
|          | `server/realtime/room-manager.ts`                        | `draw()` checks phase, round, role (`player`), the timer + grace, then applies the edit to the board. The board is created/closed when the round changes, and restored from MongoDB after a restart.                                        |
| Storage  | `server/repositories/drawings.ts`                        | `drawings`: unique index (room code + game creation time + round + player), TTL 30 days, `bulkWrite` upserts.                                                                                                                               |
| Client   | `app/utils/strokes.ts`                                   | Shared rendering: smooth quadratic segments through midpoints, incremental drawing from a point index, eraser = paper colour, DPR-aware canvas sizing.                                                                                      |
|          | `DrawCanvas.vue`                                         | Phone canvas: `touch-action: none`, pointer capture, coalesced events, palette (radio group), 4 brushes, eraser, undo, clear with a "sure?" second tap, a "pencils down!" stamp when time is up.                                            |
|          | `useLiveDrawings.ts`, `DrawingThumb.vue`, `LiveWall.vue` | Projector: a mirror of the drawings from the snapshot + relayed edits. Each thumbnail repaints only **new points**, at most once per animation frame; undo/clear trigger a full repaint. A ✏️ wiggles next to whoever is drawing right now. |
|          | `useFitGrid.ts`                                          | Picks the column count that makes N square tiles largest for the current stage size, so the wall fills a 4:3, 16:9, 21:9 or portrait screen.                                                                                                |
|          | `PhoneRoom.vue`, `HostScreen.vue`                        | Drawing phase: phone = prompt + pencil timer + canvas; voters/spectators see "Players are drawing right now"; projector = prompt + timer + wall.                                                                                            |

## Screenshots

Production build; six phones draw at the same time (Playwright drives the mouse on each phone).

| Phone while drawing                      | Projector 4:3: the live wall                     |
| ---------------------------------------- | ------------------------------------------------ |
| ![phone](assets/06-01-phone-drawing.png) | ![wall 4:3](assets/06-02-host-live-wall-4x3.png) |

Dima is scribbling while the screenshot is taken: his tile has the red zig-zag, and the ✏️ next to his name wiggles:

![active](assets/06-03-host-live-wall-active.png)

The same wall on 16:9 and on a portrait screen (the grid picks 6×1 / 3×2 automatically):

![wall 16:9](assets/06-04-host-live-wall-16x9.png)

<img src="assets/06-05-host-live-wall-portrait.png" alt="wall portrait" width="360">

## Problems found and fixed during verification

| Problem                                                                                                                                                                         | Fix                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The E2E test could not click the brush buttons: the 878×878 px canvas bitmap stretched its box, and the page grew wider than the phone (grid columns were `auto` = min-content) | The canvas is positioned absolutely inside a box sized by `aspect-ratio`; the phone grids use `minmax(0, 1fr)`; the canvas is limited by the viewport height so canvas + tools fit on one screen        |
| **Every** button in the editor and the toolbar had a dashed outline: `@include m.focus-ring` was used outside `:focus-visible` (also visible in the first step-05 screenshots)  | The mixin now adds `&:focus-visible` itself, so it cannot be misused; all usages simplified; E2E asserts `outline-style: none` without keyboard focus and `dashed` with it. Step-05 screenshots retaken |
| On a portrait host screen the third column of the wall was cut off: the wall's width depended on its own tiles, so the fit-grid fed back into itself                            | The wall's width comes only from the stage (`minmax(0, 1fr)`, `min-width: 0`); E2E checks that no tile leaves the viewport at **all five** host formats                                                 |
| The editor's "photo" tab was clipped on a phone                                                                                                                                 | Tabs share the row (`flex: 1 0 auto`, smaller padding)                                                                                                                                                  |
| A four-browser E2E scenario exceeded the default 30 s timeout                                                                                                                   | `test.setTimeout(90_000)` for that file (the test itself takes ≈ 12 s)                                                                                                                                  |

## Tests

| Suite                                | What is covered                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/unit/drawing.test.ts`         | Append to the current stroke, undo/clear, old strokes cannot be changed, all limits, blank detection, **property test** (fast-check): after any sequence of operations `pointCount` equals the sum of points and stroke ids are unique; schema rejects coordinates > 1, unknown colours/brushes, bad ids, oversized batches                                        |
| `tests/integration/drawings.test.ts` | Real `mongod`: three edits → **one** relay message with three ops; persisted documents; voters cannot draw, stale round rejected, late grace period honoured, then "time is up"; after a restart the host snapshot contains all drawings and a player's snapshot only their own                                                                                    |
| `tests/e2e/drawing.spec.ts`          | Host + 2 players + 1 voter: canvas only for players; strokes appear on the projector (**pixel check** on the thumbnail canvas), only the drawer's tile changes; colour/brush change, undo and two-tap clear sync to the projector; reload restores the drawing (AC2.5); a second host screen gets the full wall; focus-ring regression; wall fits all host formats |

```text
npm test          → Test Files 11 passed, Tests 47 passed
npm run test:e2e  → 24 passed, 6 skipped (multi-device scenarios run once)
npm run lint, npm run typecheck → clean
```

## Requirements progress

- **3 Dynamic elements:** #1 drawing canvas and #2 live wall are done (the two central ones).
- **6 NoSQL:** a second write-heavy collection with buffered bulk upserts and a compound unique index.
- **8 Best practices:** server-side validation of every edit, rate and size limits, batched network and DB writes,
  graceful restore after reconnects and restarts, accessibility of the toolbar (radio groups, labels, keyboard focus).

## Next step

07 · Game loop: server timers move the phases (drawing → voting → results → next round), duels on the phones,
scoring, the animated leaderboard, rare-event choreography, host controls (pause, skip, end).
