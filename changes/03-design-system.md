# 03 · Design system “sketchbook”

**Date:** 2026-12-06

## Goal

Build a small, strict design system before any game screen exists, so every later screen is assembled from the same
tokens and components (spec §5, ADR-0007, ADR-0009). This step also covers two course requirements:
**advanced stylesheet techniques (SASS)** and **pre- and postprocessors**.

## What was added

### SCSS architecture (`app/assets/scss/`)

```mermaid
flowchart LR
  T["_tokens.scss<br/>maps: markers, themes, space,<br/>radius, fonts, type scale, motion, z, aspect"] --> F["_functions.scss<br/>space() c() marker() fluid()<br/>font-size() duration() ease()"]
  T --> TH["_themes.scss<br/>CSS custom properties<br/>paper / chalkboard"]
  F --> M["_mixins.scss<br/>aspect-at-least() reduced-motion<br/>paper() tape() highlight() focus-ring"]
  TH --> MAIN[main.scss]
  M --> MAIN
  M --> C["Vue SFC &lt;style lang=scss&gt;<br/>@use 'functions' as f; @use 'mixins' as m"]
  MAIN --> PC["PostCSS<br/>postcss-preset-env → autoprefixer → cssnano"]
  C --> PC
  PC --> CSS[(minified, prefixed CSS<br/>split per component)]
```

| SASS technique                                                                    | Where                             |
| --------------------------------------------------------------------------------- | --------------------------------- |
| `@use` module system with namespaces (`f.`, `m.`, `t.`)                           | every SFC, `main.scss`            |
| Maps + `map.get` / `map.has-key` with `@error` for unknown tokens                 | `_tokens.scss`, `_functions.scss` |
| Custom functions with `sass:math` (fluid `clamp()` maths, rem→px)                 | `fluid()`, `font-size()`          |
| `@each` loops generating CSS custom properties for themes, markers, motion, fonts | `_themes.scss`                    |
| Mixins with arguments and `@content` (media/aspect queries, reduced motion)       | `_mixins.scss`                    |
| BEM with the parent selector `&__element`, `&--modifier`                          | all components                    |
| `loadPaths` so components `@use 'functions'` without relative paths               | `nuxt.config.ts`                  |

**Postprocessors:** `postcss-preset-env` (stage 2), **Autoprefixer** and **cssnano** (production build). The built CSS
contains `-webkit-mask-image`, `-webkit-mask-composite`, `-webkit-text-size-adjust`, which Autoprefixer generated from the
unprefixed source, and is minified per component (`entry.css` 6.9 KB, `UiCard.css` 1.6 KB, …).

### Visual language

- **Paper theme**: squared notebook paper with SVG-noise grain. **Chalkboard theme** (dark): green board with chalk-white lines.
  Stored in a cookie so SSR renders the correct theme with no flash; without a choice, the OS preference applies.
- Fonts (self-hosted, OFL): **Caveat** (hand-written headings; Latvian ļ/č and Cyrillic supported), **Nunito** (UI text).
- Hand-drawn outlines with **rough.js** (MIT), generated **without DOM**, so they render during SSR and are regenerated for the real
  aspect ratio after mount. Every element has a stable seed, so its outline never "jumps".

### Components (`app/components/ui/`)

| Component         | Details worth noticing                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `UiRough`         | rough.js outline / underline / ellipse; CSS variables applied via `style` (SVG attributes cannot resolve `var()`)       |
| `UiButton`        | marker-filled rough outline; wobbles on hover, squishes on press; scribble spinner when loading; ≥ 44 px touch target   |
| `UiCard`          | paper card with optional masking tape and tilt; the **corner curls up on hover**                                        |
| `UiInput`         | hand-drawn underline that changes colour on focus/error, character counter, error message **shakes in**                 |
| `UiSticker`       | rotated sticker label, optional pop-in                                                                                  |
| `UiStamp`         | rubber stamp with grainy ink mask, **slams down** with overshoot (used later for rare events)                           |
| `UiPencilTimer`   | the timer is a **pencil that wears down** and leaves a dashed graphite trail; the last 5 s pulse and the pencil jitters |
| `UiThemeToggle`   | 📝 paper ⇄ 🖍️ chalk with a flip animation                                                                               |
| `AppLogo`         | the ⚔ between “Doodle” and “Duel” spins when you hover the logo                                                         |
| `AppFooter`       | author credit **Aleksandrs Ahiļčenoks** with a highlighter stroke; the ✏️ scribbles on hover                            |
| `host/HostLayout` | projector layout chosen by **aspect ratio**: ≤ 16:10 → bottom strip, wider → side column, portrait → stacked            |

`prefers-reduced-motion` shortens every motion token to 1 ms and disables looping animations.

## Verification

| Check                                        | Result                                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint` (ESLint + Stylelint SCSS/Vue) | ✅                                                                                                                                                                              |
| `npm run typecheck`                          | ✅                                                                                                                                                                              |
| `npm test`                                   | ✅ 3 files, 9 tests (+ property tests for seeded visuals)                                                                                                                       |
| `npm run test:e2e`                           | ✅ 18 passed: host layout at **4:3, 16:10, 16:9, 21:9, portrait** has no overflow and puts the side panel in the right place (AC7.2); styleguide renders; theme survives reload |
| Built CSS                                    | ✅ prefixed by Autoprefixer, minified by cssnano                                                                                                                                |

Found and fixed during verification:

1. Buttons were unreadable: rough.js hachure fill was painted in the outline colour. Fixed by mapping stroke/fill per path
   and applying CSS variables through `style`; buttons now use a solid marker fill.
2. The host demo page was blank: Nuxt registered `components/layout/HostLayout.vue` as `LayoutHostLayout`. Moved it to
   `components/host/`, where the prefix and the start of the name match, so it is registered as `HostLayout`.

### Screenshots

| Home, paper, 4:3                         | Home, phone                           |
| ---------------------------------------- | ------------------------------------- |
| ![home](assets/03-01-home-paper-4x3.png) | ![phone](assets/03-08-home-phone.png) |

Styleguide (full page) and the chalkboard theme:

| Paper                                           | Chalkboard                                            |
| ----------------------------------------------- | ----------------------------------------------------- |
| ![styleguide](assets/03-02-styleguide-full.png) | ![chalkboard](assets/03-07-styleguide-chalkboard.png) |

Host layout by aspect ratio (demo data):

| 4:3 (presentation)                       | 16:9                                       |
| ---------------------------------------- | ------------------------------------------ |
| ![4:3](assets/03-03-host-layout-4x3.png) | ![16:9](assets/03-04-host-layout-16x9.png) |

| 21:9                                       | Portrait                                           |
| ------------------------------------------ | -------------------------------------------------- |
| ![21:9](assets/03-05-host-layout-21x9.png) | ![portrait](assets/03-06-host-layout-portrait.png) |

The demo tiles stretch to fill the stage. The real drawing wall (step 05) computes the best grid for N drawings.

## Requirements progress

- [x] **4. Advanced stylesheet techniques (SASS)**: modules, maps, functions, mixins, loops.
- [x] **5. Pre- and postprocessors**: Sass + PostCSS (preset-env, Autoprefixer, cssnano).
- Dynamic elements so far: theme toggle (#10). The game elements come next.

## Next step

04 · Rooms & joining: create a game, host screen with code + QR + animated lobby, join from a phone with nickname and role, WebSocket presence.
