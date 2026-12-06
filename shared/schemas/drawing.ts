import { z } from 'zod'

/**
 * Drawing contract (ADR-0006): a drawing is a list of strokes with coordinates normalised to a square canvas,
 * so it renders identically on a phone, a projector thumbnail and in the gallery replay.
 */

/** Marker colours (same as the SCSS `$markers` map) + the eraser, which paints with the paper colour. */
export const PALETTE = [
  '#22252b',
  '#e5484d',
  '#f2883a',
  '#f5c843',
  '#3fa66a',
  '#2aa7a1',
  '#3b6fd8',
  '#8a5cd6',
  '#e86fae',
  '#8b5e3c',
] as const
export const ERASER = 'eraser' as const
export const PAPER_COLOR = '#fffdf8'

/** Brush widths relative to the canvas side. */
export const BRUSH_SIZES = [0.008, 0.016, 0.03, 0.055] as const

export const DRAWING_LIMITS = {
  pointsPerBatch: 64,
  pointsPerStroke: 1500,
  strokes: 300,
  totalPoints: 15_000,
  /** Accept strokes this long after the timer ended (network latency). */
  lateGraceMs: 1500,
} as const

const Coord = z.number().min(0).max(1)
/** [x, y, t]: x, y ∈ [0, 1]; t = ms since the stroke started. */
export const PointSchema = z.tuple([Coord, Coord, z.number().int().min(0).max(600_000)])
export type Point = z.infer<typeof PointSchema>

export const StrokeIdSchema = z.string().regex(/^[a-z0-9]{1,12}$/)

export const StrokeSchema = z.object({
  id: StrokeIdSchema,
  color: z.union([z.enum(PALETTE), z.literal(ERASER)]),
  width: z.literal(BRUSH_SIZES),
  points: z.array(PointSchema),
})
export type Stroke = z.infer<typeof StrokeSchema>

/** Edits a player sends while drawing. `add` starts a stroke or appends points to it. */
export const DrawOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add'),
    id: StrokeIdSchema,
    color: StrokeSchema.shape.color,
    width: StrokeSchema.shape.width,
    points: z.array(PointSchema).min(1).max(DRAWING_LIMITS.pointsPerBatch),
  }),
  z.object({ op: z.literal('undo') }),
  z.object({ op: z.literal('clear') }),
])
export type DrawOp = z.infer<typeof DrawOpSchema>

export const DrawingViewSchema = z.object({
  participantId: z.string(),
  strokes: z.array(StrokeSchema),
})
export type DrawingView = z.infer<typeof DrawingViewSchema>
