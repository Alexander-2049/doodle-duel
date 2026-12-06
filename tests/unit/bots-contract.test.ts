import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BRUSH_SIZES, PALETTE } from '#shared/schemas/drawing'

/** scripts/bots.mjs is plain JavaScript without imports; its copies of the drawing contract must match. */
const source = readFileSync(new URL('../../scripts/bots.mjs', import.meta.url), 'utf8')
const arrayOf = (name: string): unknown => {
  const m = source.match(new RegExp(String.raw`const ${name} = (\[[^\]]*\])`))
  if (!m) throw new Error(`${name} not found in bots.mjs`)
  return JSON.parse(m[1]!.replace(/'/g, '"').replace(/,\s*]$/, ']'))
}

describe('bots script contract', () => {
  it('uses the same palette and brush sizes as the server schema', () => {
    expect(arrayOf('PALETTE')).toEqual([...PALETTE])
    expect(arrayOf('BRUSH_SIZES')).toEqual([...BRUSH_SIZES])
  })
})
