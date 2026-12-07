import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { floodFill, hexToRgb } from '../../app/utils/flood-fill'

const PAPER: [number, number, number] = [255, 253, 248]
const INK: [number, number, number] = [34, 37, 43]
const RED: [number, number, number] = [229, 72, 77]

/** A w×h paper bitmap; `ink(x, y)` paints one pixel, optionally a blended (anti-aliased) one. */
function bitmap(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([...PAPER, 255], i * 4)
  const ink = (x: number, y: number, rgb = INK) => data.set([...rgb, 255], (y * w + x) * 4)
  const at = (x: number, y: number) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 3)]
  return { data, ink, at }
}

/** A closed square outline from (a, a) to (b, b). */
function square(ink: (x: number, y: number, rgb?: [number, number, number]) => void, a: number, b: number) {
  for (let i = a; i <= b; i++) {
    ink(i, a)
    ink(i, b)
    ink(a, i)
    ink(b, i)
  }
}

describe('flood fill', () => {
  it('fills the inside of a closed shape and nothing outside it', () => {
    const { data, ink, at } = bitmap(20, 20)
    square(ink, 4, 15)
    const changed = floodFill(data, 20, 20, 10, 10, RED, { spread: 0 })
    expect(changed).toBe(10 * 10) // the inside of the 12×12 outline
    expect(at(10, 10)).toEqual(RED)
    expect(at(5, 5)).toEqual(RED)
    expect(at(4, 4)).toEqual(INK) // the line itself stays
    expect(at(1, 1)).toEqual(PAPER) // outside untouched
    expect(at(18, 10)).toEqual(PAPER)
  })

  it('leaks out of an open shape (that is what a bucket does)', () => {
    const { data, ink, at } = bitmap(20, 20)
    square(ink, 4, 15)
    data.set([...PAPER, 255], (4 * 20 + 9) * 4) // a gap in the top edge
    floodFill(data, 20, 20, 10, 10, RED, { spread: 0 })
    expect(at(1, 1)).toEqual(RED)
  })

  it('takes in anti-aliased edge pixels, so no light fringe stays next to the line', () => {
    const { data, ink, at } = bitmap(20, 20)
    square(ink, 4, 15)
    const blend: [number, number, number] = [140, 140, 140] // half ink, half paper: beyond the tolerance
    for (let i = 6; i <= 13; i++) ink(i, 5, blend) // a blurred inner edge along the top line
    floodFill(data, 20, 20, 10, 10, RED) // default spread 1
    expect(at(8, 5)).toEqual(RED)
    expect(at(4, 4)).toEqual(INK) // the line under the edge stays
  })

  it('a fill on an area of the same colour changes nothing; outside the bitmap is ignored', () => {
    const { data } = bitmap(8, 8)
    expect(floodFill(data, 8, 8, 2, 2, PAPER)).toBe(0)
    expect(floodFill(data, 8, 8, -1, 2, RED)).toBe(0)
    expect(floodFill(data, 8, 8, 8, 2, RED)).toBe(0)
  })

  it('property: on a blank bitmap every start point fills everything', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 24 }), fc.integer({ min: 1, max: 24 }), (w, h) => {
        const { data } = bitmap(w, h)
        return floodFill(data, w, h, w / 2, h / 2, RED) === w * h
      }),
    )
  })

  it('parses palette colours', () => {
    expect(hexToRgb('#e5484d')).toEqual(RED)
  })
})
