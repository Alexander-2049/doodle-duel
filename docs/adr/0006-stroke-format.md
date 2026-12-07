# ADR-0006: Drawings as normalised vector strokes

**Status:** Accepted · 2026-12-06

## Context

Drawings are made on phones with different screen sizes and displayed as thumbnails on the projector, in duels and in the gallery,
including a stroke-by-stroke replay.

## Decision

A drawing is a list of strokes `{ id, color, width, points: [x, y, t][] }` where `x, y ∈ [0, 1]` are relative to a square canvas,
`width` is relative to the canvas size, and `t` is milliseconds since the stroke started. Points are simplified on the client
(distance threshold) and sent in batches. The server validates the limits: max points per batch, max strokes per drawing, colour from the palette.

## Consequences

- Resolution-independent rendering, small payloads, replay animation for free.
- No raster images stored; no upload handling or image moderation pipeline.

## Amendment · 2026-12-07 (step 13): bucket fill

The fill tool is stored the same way, as an operation and not as pixels: a stroke with `kind: 'fill'` and exactly one point
(where the player tapped) in the fill colour. Every renderer (phone canvas, projector thumbnails, duel/gallery replay) runs the
same scanline flood fill (`app/utils/flood-fill.ts`) on its own canvas at its own resolution, in stroke order, so a fill sees exactly
the lines drawn before it. Undo/redo/clear need nothing new: a fill is one more item in the list.

- The server checks that a fill has one point and is never extended, and allows at most 30 fills per drawing
  (`DRAWING_LIMITS.fills`): each fill costs a full-canvas pass on every screen that shows the drawing.
- Anti-aliased line edges: pixels within a colour tolerance of the tapped pixel are filled, then the area grows by one pixel,
  so no light fringe stays along the lines.
- The replay paints finished strokes once onto an offscreen copy, so a fill runs once per replay, not once per frame.
- Trade-off: a fill's exact edge can differ by a pixel between resolutions; the shapes and colours are the same everywhere.
