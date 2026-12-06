# ADR-0009: Sketchbook look, choreographed motion, any host aspect ratio

**Status:** Accepted · 2026-12-06

## Context

The game is shown on unknown projectors/TVs (the presentation uses **4:3**) and must feel alive and detailed.
Generic list reordering is not enough for rare events such as a leader change.

## Decision

- **Visual style:** “sketchbook”: paper textures, hand-drawn borders via **rough.js** (MIT), handwriting display font plus a
  readable UI font (both open-licensed web fonts, self-hosted).
- **Motion stack:** Vue `<Transition>`/`<TransitionGroup>` for routine changes; **GSAP** (free, incl. Flip & MotionPath plugins)
  for choreographed rare events (crown transfer, comeback, stamps); **canvas-confetti** (ISC) for celebrations.
  Rare events are detected by a pure domain function `detectEvents(prevLeaderboard, nextLeaderboard, roundStats)`, so it is unit-tested.
- **Layouts by aspect ratio:** host screen layouts switch on `@media (aspect-ratio)` + container queries; fluid sizing with
  `clamp()`/`vmin`. Playwright screenshots at 4:3, 16:10, 16:9, 21:9 and portrait are part of verification.
- `prefers-reduced-motion` reduces all choreography to fades.

## Consequences

- More dependencies (GSAP, rough.js, confetti) in exchange for richer, reliable animation.
- Event detection is logic, not view code: testable and reusable by the HUD and sound effects.
