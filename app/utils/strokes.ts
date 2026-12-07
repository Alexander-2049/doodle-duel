import { ERASER, PAPER_COLOR, type DrawOp, type Point, type Stroke } from '#shared/schemas/drawing'

/**
 * Canvas rendering of normalised strokes (ADR-0006), shared by the phone canvas, the projector wall and the gallery.
 * Curves are smoothed with quadratic segments through the midpoints of consecutive points.
 */
function setPen(ctx: CanvasRenderingContext2D, stroke: Stroke, size: number) {
  ctx.strokeStyle = stroke.color === ERASER ? PAPER_COLOR : stroke.color
  ctx.fillStyle = ctx.strokeStyle
  ctx.lineWidth = Math.max(1, stroke.width * size)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
}

const mid = (a: Point, b: Point): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/**
 * A bucket fill on what the canvas shows now, at the canvas' own pixel resolution (device pixels, so the result is as
 * sharp as the lines). Strokes are drawn in order, so a fill sees exactly the lines drawn before it.
 */
function drawFill(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const p = stroke.points[0]
  if (!p) return
  const { width, height } = ctx.canvas
  const image = ctx.getImageData(0, 0, width, height)
  const rgb = hexToRgb(stroke.color === ERASER ? PAPER_COLOR : stroke.color)
  if (floodFill(image.data, width, height, p[0] * width, p[1] * height, rgb) > 0)
    ctx.putImageData(image, 0, 0)
}

/** Draws the points of `stroke` from index `from` (inclusive) onwards. Use from = 0 for a full stroke. */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, size: number, from = 0): void {
  const pts = stroke.points
  if (pts.length === 0) return
  if (stroke.kind === 'fill') {
    if (from === 0) drawFill(ctx, stroke)
    return
  }
  setPen(ctx, stroke, size)
  if (pts.length === 1) {
    const [x, y] = pts[0]!
    ctx.beginPath()
    ctx.arc(x * size, y * size, ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  for (let i = Math.max(1, from); i < pts.length; i++) {
    const prev = pts[i - 1]!
    const cur = pts[i]!
    const start = i === 1 ? [pts[0]![0], pts[0]![1]] : mid(pts[i - 2]!, prev)
    const end = i === pts.length - 1 ? [cur[0], cur[1]] : mid(prev, cur)
    ctx.moveTo(start[0]! * size, start[1]! * size)
    ctx.quadraticCurveTo(prev[0] * size, prev[1] * size, end[0]! * size, end[1]! * size)
  }
  ctx.stroke()
}

export function clearCanvas(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.fillStyle = PAPER_COLOR
  ctx.fillRect(0, 0, size, size)
}

export function drawAll(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], size: number): void {
  clearCanvas(ctx, size)
  for (const s of strokes) drawStroke(ctx, s, size)
}

/** Applies a relayed op to a mutable stroke list (client side mirror of the server domain). */
export function applyOpTo(strokes: Stroke[], op: DrawOp): void {
  if (op.op === 'clear') strokes.length = 0
  else if (op.op === 'undo') strokes.pop()
  else {
    const last = strokes.at(-1)
    if (last && last.id === op.id) last.points.push(...op.points)
    else
      strokes.push({
        id: op.id,
        ...(op.kind === 'fill' ? { kind: 'fill' as const } : {}),
        color: op.color,
        width: op.width,
        points: [...op.points],
      })
  }
}

/** Sizes a canvas for its CSS box and the device pixel ratio; returns the logical side length. */
export function fitCanvas(canvas: HTMLCanvasElement, maxDpr = 2): { size: number; dpr: number } {
  const size = canvas.clientWidth
  const dpr = Math.min(maxDpr, window.devicePixelRatio || 1)
  const px = Math.max(1, Math.round(size * dpr))
  if (canvas.width !== px) {
    canvas.width = px
    canvas.height = px
  }
  canvas.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { size, dpr }
}
