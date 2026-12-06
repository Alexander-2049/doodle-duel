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
