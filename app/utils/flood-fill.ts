/**
 * Bucket fill on raw RGBA pixels (the fill tool, ADR-0006 amendment in step 13). Pure: no canvas, so it is
 * unit-tested on small synthetic bitmaps, and every screen (phone, projector thumbnail, replay, gallery) fills the
 * same way at its own resolution.
 *
 * Lines are anti-aliased: their edges are a blend of ink and paper. A pixel joins the area when each channel is within
 * `tolerance` of the seed pixel; afterwards the area grows by `spread` pixels into those blended edge pixels, so no
 * light fringe stays between the fill and the line. Scanline algorithm: each row segment is filled at once, and only
 * the rows above and below are queued, which keeps the stack small even for a full screen.
 */
export interface FillOptions {
  tolerance?: number
  spread?: number
}

/** Fills the area around (x, y) with `rgb`; returns how many pixels changed. */
export function floodFill(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  rgb: readonly [number, number, number],
  { tolerance = 72, spread = 1 }: FillOptions = {},
): number {
  const sx = Math.floor(x)
  const sy = Math.floor(y)
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return 0
  const seed = (sy * width + sx) * 4
  const [sr, sg, sb, sa] = [data[seed]!, data[seed + 1]!, data[seed + 2]!, data[seed + 3]!]
  if (sr === rgb[0] && sg === rgb[1] && sb === rgb[2] && sa === 255) return 0

  const matches = (i: number) => {
    const o = i * 4
    return (
      Math.abs(data[o]! - sr) <= tolerance &&
      Math.abs(data[o + 1]! - sg) <= tolerance &&
      Math.abs(data[o + 2]! - sb) <= tolerance &&
      Math.abs(data[o + 3]! - sa) <= tolerance
    )
  }

  const mask = new Uint8Array(width * height)
  const stack: number[] = [sx, sy]
  while (stack.length > 0) {
    const py = stack.pop()!
    let px = stack.pop()!
    const row = py * width
    while (px > 0 && !mask[row + px - 1] && matches(row + px - 1)) px--
    let above = false
    let below = false
    for (; px < width && !mask[row + px] && matches(row + px); px++) {
      mask[row + px] = 1
      if (py > 0) {
        const up = row - width + px
        const ok = !mask[up] && matches(up)
        if (ok && !above) stack.push(px, py - 1)
        above = ok
      }
      if (py < height - 1) {
        const down = row + width + px
        const ok = !mask[down] && matches(down)
        if (ok && !below) stack.push(px, py + 1)
        below = ok
      }
    }
  }

  // Grow into the anti-aliased edge (4-neighbourhood, `spread` times).
  for (let s = 0; s < spread; s++) {
    const grown: number[] = []
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) continue
      const cx = i % width
      if (
        (cx > 0 && mask[i - 1] === 1) ||
        (cx < width - 1 && mask[i + 1] === 1) ||
        (i >= width && mask[i - width] === 1) ||
        (i < mask.length - width && mask[i + width] === 1)
      )
        grown.push(i)
    }
    for (const i of grown) mask[i] = 1
  }

  let changed = 0
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const o = i * 4
    data[o] = rgb[0]
    data[o + 1] = rgb[1]
    data[o + 2] = rgb[2]
    data[o + 3] = 255
    changed++
  }
  return changed
}

/** '#rrggbb' → [r, g, b]. */
export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
