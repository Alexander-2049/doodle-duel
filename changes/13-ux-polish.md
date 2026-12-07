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
