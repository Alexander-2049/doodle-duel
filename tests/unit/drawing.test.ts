import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BRUSH_SIZES, DRAWING_LIMITS, DrawOpSchema, PALETTE, type DrawOp } from '#shared/schemas/drawing'
import { applyDrawOp, emptyDrawing, isBlank, type Drawing } from '../../server/domain/drawing'

const add = (id: string, n: number, color: string = PALETTE[0]) =>
  ({
    op: 'add',
    id,
    color,
    width: BRUSH_SIZES[1],
    points: Array.from({ length: n }, (_, i) => [i / (n + 1), 0.5, i * 10]),
  }) as DrawOp

function apply(d: Drawing, ...ops: DrawOp[]): Drawing {
  for (const op of ops) {
    const r = applyDrawOp(d, op)
    if (!r.ok) throw new Error(r.error)
    d = r.drawing
  }
  return d
}

describe('drawing domain', () => {
  it('starts a stroke and appends batches to it', () => {
    const d = apply(emptyDrawing('p', 1), add('a', 3), add('a', 2), add('b', 4))
    expect(d.strokes.map((s) => [s.id, s.points.length])).toEqual([
      ['a', 5],
      ['b', 4],
    ])
    expect(d.pointCount).toBe(9)
  })

  it('undo removes the last stroke, clear removes everything', () => {
    const d = apply(emptyDrawing('p', 1), add('a', 3), add('b', 4))
    expect(apply(d, { op: 'undo' }).strokes.map((s) => s.id)).toEqual(['a'])
    expect(apply(d, { op: 'undo' }).pointCount).toBe(3)
    expect(apply(d, { op: 'clear' })).toMatchObject({ strokes: [], pointCount: 0 })
    const empty = emptyDrawing('p', 1)
    expect(applyDrawOp(empty, { op: 'undo' })).toEqual({ ok: true, drawing: empty })
  })

  it('an old stroke cannot be extended or recoloured', () => {
    const d = apply(emptyDrawing('p', 1), add('a', 3), add('b', 1))
    expect(applyDrawOp(d, add('a', 1))).toEqual({ ok: false, error: 'stroke_changed' })
    expect(applyDrawOp(d, { ...add('b', 1), color: PALETTE[2] } as DrawOp)).toEqual({
      ok: false,
      error: 'stroke_changed',
    })
  })

  it('enforces the limits', () => {
    let d = emptyDrawing('p', 1)
    for (let i = 0; i < DRAWING_LIMITS.strokes; i++) d = apply(d, add(`s${i}`, 1))
    expect(applyDrawOp(d, add('extra', 1))).toEqual({ ok: false, error: 'too_many_strokes' })

    let long = apply(emptyDrawing('p', 1), add('a', 64))
    while (long.strokes[0]!.points.length + 64 <= DRAWING_LIMITS.pointsPerStroke)
      long = apply(long, add('a', 64))
    expect(applyDrawOp(long, add('a', 64))).toEqual({ ok: false, error: 'stroke_too_long' })
  })

  it('fills: one point each, never extended, limited per drawing, undone like a stroke', () => {
    const fill = (id: string, n = 1) => ({ ...add(id, n), kind: 'fill' }) as DrawOp
    let d = apply(emptyDrawing('p', 1), add('a', 5), fill('f1'))
    expect(d.strokes.at(-1)).toMatchObject({ id: 'f1', kind: 'fill', points: [[expect.any(Number), 0.5, 0]] })
    expect(isBlank(apply(emptyDrawing('p', 1), fill('only')))).toBe(false) // a fill is ink
    expect(applyDrawOp(d, fill('f1'))).toEqual({ ok: false, error: 'bad_fill' }) // a fill cannot be extended
    expect(applyDrawOp(d, { ...add('f1', 1) } as DrawOp)).toEqual({ ok: false, error: 'stroke_changed' }) // line ≠ fill
    expect(applyDrawOp(d, fill('f2', 2))).toEqual({ ok: false, error: 'bad_fill' })
    d = apply(d, { op: 'undo' })
    expect(d.strokes.map((s) => s.id)).toEqual(['a'])

    let many = emptyDrawing('p', 1)
    for (let i = 0; i < DRAWING_LIMITS.fills; i++) many = apply(many, fill(`f${i}`))
    expect(applyDrawOp(many, fill('one-more'))).toEqual({ ok: false, error: 'too_many_fills' })
    expect(DrawOpSchema.safeParse({ ...fill('x'), kind: 'spray' }).success).toBe(false)
  })

  it('blank = no ink: eraser-only drawings are blank', () => {
    expect(isBlank(emptyDrawing('p', 1))).toBe(true)
    expect(isBlank(apply(emptyDrawing('p', 1), { ...add('e', 3), color: 'eraser' } as DrawOp))).toBe(true)
    expect(isBlank(apply(emptyDrawing('p', 1), add('a', 1)))).toBe(false)
  })

  it('property: pointCount always equals the sum of stroke points, whatever the ops', () => {
    const opArb = fc.oneof(
      fc.record({
        op: fc.constant('add' as const),
        id: fc.constantFrom('a', 'b', 'c', 'd'),
        n: fc.integer({ min: 1, max: 64 }),
      }),
      fc.constant({ op: 'undo' as const }),
      fc.constant({ op: 'clear' as const }),
    )
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 60 }), (ops) => {
        let d = emptyDrawing('p', 1)
        for (const o of ops) {
          const r = applyDrawOp(d, o.op === 'add' ? add(o.id, o.n) : o)
          if (r.ok) d = r.drawing
        }
        expect(d.pointCount).toBe(d.strokes.reduce((sum, s) => sum + s.points.length, 0))
        expect(new Set(d.strokes.map((s) => s.id)).size).toBe(d.strokes.length)
      }),
    )
  })
})

describe('DrawOp schema', () => {
  it('rejects coordinates outside the canvas, unknown colours and brush sizes, oversized batches', () => {
    const ok = add('a', 2)
    expect(DrawOpSchema.safeParse(ok).success).toBe(true)
    expect(DrawOpSchema.safeParse({ ...ok, points: [[1.2, 0, 0]] }).success).toBe(false)
    expect(DrawOpSchema.safeParse({ ...ok, color: '#123456' }).success).toBe(false)
    expect(DrawOpSchema.safeParse({ ...ok, width: 0.5 }).success).toBe(false)
    expect(DrawOpSchema.safeParse({ ...ok, id: '<script>' }).success).toBe(false)
    expect(DrawOpSchema.safeParse(add('a', DRAWING_LIMITS.pointsPerBatch + 1)).success).toBe(false)
  })
})
