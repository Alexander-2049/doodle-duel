import { DRAWING_LIMITS, type DrawOp, type Stroke } from '#shared/schemas/drawing'

/** One player's drawing in one round. Pure value: every operation returns a new drawing. */
export interface Drawing {
  participantId: string
  round: number
  strokes: Stroke[]
  pointCount: number
}

export type DrawError =
  | 'too_many_strokes'
  | 'too_many_fills'
  | 'stroke_too_long'
  | 'drawing_too_big'
  | 'stroke_changed'
  | 'bad_fill'

export function emptyDrawing(participantId: string, round: number): Drawing {
  return { participantId, round, strokes: [], pointCount: 0 }
}

export function applyDrawOp(
  drawing: Drawing,
  op: DrawOp,
): { ok: true; drawing: Drawing } | { ok: false; error: DrawError } {
  switch (op.op) {
    case 'undo': {
      const last = drawing.strokes.at(-1)
      if (!last) return { ok: true, drawing }
      return {
        ok: true,
        drawing: {
          ...drawing,
          strokes: drawing.strokes.slice(0, -1),
          pointCount: drawing.pointCount - last.points.length,
        },
      }
    }
    case 'clear':
      return { ok: true, drawing: { ...drawing, strokes: [], pointCount: 0 } }
    case 'add': {
      if (drawing.pointCount + op.points.length > DRAWING_LIMITS.totalPoints)
        return { ok: false, error: 'drawing_too_big' }
      const last = drawing.strokes.at(-1)
      const kind = op.kind ?? 'line'
      // Appending is only allowed to the stroke being drawn (the last one), and never to a fill (a single point).
      if (last && last.id === op.id) {
        if (last.color !== op.color || last.width !== op.width || (last.kind ?? 'line') !== kind)
          return { ok: false, error: 'stroke_changed' }
        if (kind === 'fill') return { ok: false, error: 'bad_fill' }
        if (last.points.length + op.points.length > DRAWING_LIMITS.pointsPerStroke) {
          return { ok: false, error: 'stroke_too_long' }
        }
        const updated: Stroke = { ...last, points: [...last.points, ...op.points] }
        return {
          ok: true,
          drawing: {
            ...drawing,
            strokes: [...drawing.strokes.slice(0, -1), updated],
            pointCount: drawing.pointCount + op.points.length,
          },
        }
      }
      if (drawing.strokes.some((s) => s.id === op.id)) return { ok: false, error: 'stroke_changed' }
      if (drawing.strokes.length >= DRAWING_LIMITS.strokes) return { ok: false, error: 'too_many_strokes' }
      if (kind === 'fill') {
        if (op.points.length !== 1) return { ok: false, error: 'bad_fill' }
        if (drawing.strokes.filter((s) => s.kind === 'fill').length >= DRAWING_LIMITS.fills)
          return { ok: false, error: 'too_many_fills' }
      }
      const stroke: Stroke =
        kind === 'fill'
          ? { id: op.id, kind, color: op.color, width: op.width, points: op.points }
          : { id: op.id, color: op.color, width: op.width, points: op.points }
      return {
        ok: true,
        drawing: {
          ...drawing,
          strokes: [...drawing.strokes, stroke],
          pointCount: drawing.pointCount + op.points.length,
        },
      }
    }
  }
}

/** A drawing counts as blank if it has no ink (eraser strokes do not count). Blank drawings skip duels (spec §3.6). */
export function isBlank(drawing: Pick<Drawing, 'strokes'>): boolean {
  return !drawing.strokes.some((s) => s.color !== 'eraser' && s.points.length > 0)
}
