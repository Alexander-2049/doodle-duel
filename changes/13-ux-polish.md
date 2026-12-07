# 13 · UX polish after testing on real devices

**Date:** 2026-12-07

The author tested the game and sent a list of problems. This step fixes the UI ones; game modes follow in step 14.
Each part is committed separately and documented here as it lands.

## 13a–c · No jumps, no stray scroll, a readable room code

### What was wrong (measured, not guessed)

| Symptom                                              | Cause found                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host page `/r/CODE/host` a few px taller than screen | The host screen was client-only. The server sent a "Loading…" paragraph in a `min-height: 100dvh` box; its default 16 px margin collapsed out of the layout (page 673 px on a 657 px screen). After hydration, the whole screen was swapped for the real one: the scroll **and** the jump on load came from this. |
| Phone room the same                                  | Same `<ClientOnly>` + "Loading…" pattern for the join form and the phone room.                                                                                                                                                                                                                                    |
| First switch to LV/RU jumps                          | The font CSS loads each script subset only when such text appears (`unicode-range`). Switching to Russian rendered in a fallback font, then reflowed when Cyrillic arrived ~130 ms later (measured; longer on a real network).                                                                                    |
| Text appearing under an input while typing           | Error/hint paragraphs were inserted under the field and pushed everything below. During hint → error both existed for a moment, stacked.                                                                                                                                                                          |
| Room code unreadable                                 | Handwritten font: `Q7JKA` looked like `Q7]KA`, `S`/`5`, `Z`/`2`, `B`/`8` alike.                                                                                                                                                                                                                                   |

### Changes

- **Server-rendered first frame.**
  - The host screen, the phone room and the join form now render on the server too. Browser-only bits got SSR-safe equivalents:
    - `window.location.origin` → `useRequestURL()`;
    - the HUD on/off switch and the saved player profile moved from localStorage to cookies (old profiles are moved over once);
    - the first frame uses the room status / own participant from the REST response until the WebSocket snapshot arrives.
  - The stage layout is exactly one screen (`height: 100dvh; overflow: hidden`).
- **Fonts.**
  - The HTML preloads the subsets of the page's language (`app/utils/font-subsets.ts`, the same hashed files the font CSS uses).
  - Once the page is idle, `document.fonts.load()` fetches the other languages' subsets, so a switch needs no download.
- **Reserved message line** in `UiInput`: always one line high. Hint and error share one grid cell, so they overlap while one replaces the other.
  - On short phones (< 42rem high) the join card's title is visually hidden (still read by screen readers) to make room; the field label says the same.
  - The phone host card got explicit places (title + button in a row, text and account link below). The account link from step 12 had fallen into the two-column grid.
- **Header.**
  - The flags are now last, so a language switch (which changes the theme label's width) cannot move the flag under the finger.
  - On narrow phones the theme toggle is icon-only: the RU flag was cut off at 375 px.
  - The connection badge has a fixed width, and HUD numbers use tabular digits.
- **Room code.**
  - Shown in **Atkinson Hyperlegible Mono** (Braille Institute, OFL 1.1, `@fontsource/atkinson-hyperlegible-mono`, latin 700 only, 10 kB): in the tiles, the join input, "my games" and the projector hint.
  - New codes no longer use `S 5 Z 2 B 8` (25 characters, 25⁵ ≈ 9.8 M codes). Old codes are still accepted, so earlier gallery links keep working.

### Tests

- New `tests/e2e/layout-shift.spec.ts`:
  - **No shift on load** (Layout Instability API, all shifts counted, ≤ 0.01): home, account, room join, stats on a desktop and a phone, plus a reloaded host screen. The host page height must equal the screen.
  - **Language switch:** after the idle warm-up, switching RU → LV → EN downloads no font, and the clicked flag does not move.
  - **Typing:** invalid email and short password show their messages, and nothing below moves (positions relative to the form, since focusing may scroll the page); same for an invalid room code and the Join button.
- `fit.spec.ts` also checks that no header control is cut off at the screen edge (it would have caught the RU flag).
- **Lost click before hydration.**
  - Seen once in seven full runs: the gallery test hung for 2 minutes because "Create a game" was clicked on a loaded machine before hydration had attached the handler. Server-rendered buttons are visible earlier than they work.
  - `app.vue` now marks `<html data-hydrated>`, and every E2E `goto` waits for it (`hydrated()` in `tests/e2e/helpers.ts`).
  - After that: 4 full runs in a row green (37 tests).
- `room-code.test.ts`: the new alphabet has none of `01OILSZB258` and has 25 characters; old codes are still valid.

| Projector lobby: code tiles in the legible font | Smallest phone (375×553): the error line was reserved, the button did not move |
| ----------------------------------------------- | ------------------------------------------------------------------------------ |
| ![](assets/13-01-host-lobby-code-font.png)      | ![](assets/13-03-phone-se-home-code-error.png)                                 |

![Latvian home on a Pixel: host card with title + button in one row, text and account link below](assets/13-04-phone-lv-home.png)

## 13d–f · Navigation, cancelling a game, anonymous voting

### Navigation

- A **← Back** button in the header of every page except home (`UiBackButton`). It goes back in the browser history
  when the previous page was in this app (vue-router's `history.state.back`), otherwise home: a page opened from a
  QR code or a shared link has no history to go back to. Browser back/forward keep working as usual.
- **Leaving a running game asks first** (`onBeforeRouteLeave` in the phone room: header button, browser back, any link).
  The seat stays: opening the room again continues the game. In the lobby and after the game it does not ask.

### The host can cancel or end the game

- Lobby: **cancel game** (button or `E`). Running: **end game**, no longer a faint ghost button (button or `E`).
- Both ask in a sheet first ("keep playing" closes it); nothing happens on one accidental tap or key press.
- A game cancelled in the lobby is a `finished` game with 0 rounds. The projector shows "Game cancelled" with a link to
  create a new game (no gallery QR: there is nothing to look back at); the phones show "The host cancelled the game".

### Anonymous voting (no bias)

- **Phones:** after a vote only the "my pick" stamp shows, then the next duel. The server no longer sends the
  `reveal` message (removed from the WebSocket contract). Names come with the round's results.
- **Projector while drawing:** the wall tiles carry no name or avatar, and their order is shuffled per round
  (`hashString(round:id)`: the same on every host screen, new every round). Who plays is shown apart from the wall as a
  row of faces ("drawing now") with **no** per-person state: a "has drawn ✓" mark appearing at the same moment as a
  tile's first stroke would give the author away. Moderation buttons say "Hide this drawing".
- The voting screen on the projector was already anonymous (step 06).

### Tests

- New `tests/e2e/navigation.spec.ts`:
  - cancel in the lobby (`E` opens the sheet, "keep playing" changes nothing, confirm → both screens show it, no gallery QR);
  - header Back and browser back/forward;
  - Back from a directly opened page goes home;
  - leaving mid-round asks: "stay" keeps the round, "leave" goes home, reopening the room continues it;
  - ending a running game asks first.
- The wall and duel specs no longer find tiles by name, because there are none. A test finds a player's tile as **the tile that changed** (`wallIndexOf` in `helpers.ts`), and checks the order is the same on a second host screen.
- They also assert that the wall contains no player names, and that the voter's phone shows none after voting.
- `tests/integration/game-loop.test.ts`: the check "nobody judges their own drawing" used to read the reveal messages. It now reads the **saved votes in MongoDB**: each author judged exactly 1 pair, the voter all 3, never their own. It also asserts that no duel message contains any participant id.

| Cancel in the lobby: always confirmed     | Projector while drawing: anonymous, shuffled tiles; faces apart |
| ----------------------------------------- | --------------------------------------------------------------- |
| ![](assets/13-05-host-cancel-confirm.png) | ![](assets/13-06-host-anonymous-wall.png)                       |

| Back during a round: asks first           | After a vote: the stamp, no names         |
| ----------------------------------------- | ----------------------------------------- |
| ![](assets/13-07-phone-leave-confirm.png) | ![](assets/13-08-phone-vote-no-names.png) |

## 13g · Keyboard shortcuts, redo, bucket fill

### What was asked

Ctrl+Z and similar shortcuts did nothing, and pencils of different thickness were the only tool: no fill.

### Changes

- **New toolbar row** (`DrawCanvas.vue`). It keeps one row of 44 px targets, so nothing below moves:
  - a **brush size** button that opens the four sizes over the canvas (a pop-up, no layout change);
  - **pencil ✏️ / fill 🪣 / eraser 🧽** as one radio group;
  - **undo ↶**, the new **redo ↷**, and clear.
  - Picking a colour while the eraser is on switches back to the pencil.
- **Shortcuts**, matched by the physical key (`e.code`), so they work on Latvian and Russian layouts too. Every shortcut has a visible button and is listed in `aria-keyshortcuts`. They are ignored while typing in a field.

  | Keys                   | Action                 |
  | ---------------------- | ---------------------- |
  | Ctrl/⌘+Z               | undo                   |
  | Ctrl/⌘+Shift+Z, Ctrl+Y | redo                   |
  | B / F / E              | pencil / fill / eraser |
  | `[` / `]`              | smaller / bigger brush |
  | Esc                    | close the size pop-up  |

- **Redo** works on the client only. Undone strokes go to a stack and are sent again as ordinary `add` ops, so the server needs nothing new. A new stroke, fill or clear forgets the stack, as in any editor.
- **Bucket fill** is an operation, not pixels (ADR-0006 amendment):
  - a fill is a stroke `{ kind: 'fill' }` with one point;
  - every screen floods its own canvas at its own resolution (`app/utils/flood-fill.ts`: scanline, colour tolerance, plus one pixel to cover anti-aliased edges);
  - the server allows one point per fill and at most 30 fills per drawing (`too_many_fills` / `bad_fill`, messages in en/lv/ru).
- **Replay** (duel cards, gallery) paints finished strokes once onto an offscreen copy, so a fill is computed once and not on every animation frame.
- A stroke now always ends at the point where the finger lifted (`pointerup` position), so a shape closed by hand stays closed for the fill.

### Tests

- `tests/unit/flood-fill.test.ts` uses synthetic bitmaps:
  - a closed shape fills exactly its inside;
  - an open shape leaks;
  - an anti-aliased edge is covered;
  - filling with the same colour, or outside the bitmap, changes nothing;
  - property: on a blank bitmap every start point fills everything.
- `tests/unit/drawing.test.ts` checks the fill rules: one point, no extending, a line cannot continue a fill, the limit of 30, undo, and the schema rejecting an unknown `kind`.
- New `tests/e2e/tools.spec.ts`:
  - draw a square, fill it red, and read the **pixels**: red inside and paper outside on the phone, the same on the projector tile;
  - Ctrl+Z / Ctrl+Shift+Z and the Redo button, synced to the projector;
  - tool keys pressed with a Russian layout (key `у`, code `KeyE`) select the eraser;
  - `]` makes the brush bigger;
  - a new stroke disables Redo;
  - the voter's duel replay shows the fill.
- First runs of that test failed sometimes under load. The saved canvas image showed why: the mouse moves started while the canvas was still in its entry animation, so the square stayed open and the fill leaked. The test now waits until the canvas box is stable. It passed 16/16 runs with 4 workers.
- `drawing.spec.ts` uses the size pop-up. The focus-ring regression check from step 06 now runs on the Fill button.
- `fit` and `layout-shift` still pass with the new row on all phone sizes. Full E2E passed 41/41 three runs in a row.

| Fill on the phone (house: 4 taps) | Brush sizes pop up over the canvas      | Projector: same fills, own resolution |
| --------------------------------- | --------------------------------------- | ------------------------------------- |
| ![](assets/13-09-phone-fill.png)  | ![](assets/13-10-phone-brush-sizes.png) | ![](assets/13-11-host-wall-fills.png) |
