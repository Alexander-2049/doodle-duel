import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { hashString, seededBetween } from '../../app/utils/seed'

describe('seeded visuals', () => {
  it('hashString is stable and unsigned 32-bit', () => {
    expect(hashString('player-1')).toBe(hashString('player-1'))
    fc.assert(
      fc.property(fc.string(), (s) => {
        const h = hashString(s)
        expect(Number.isInteger(h) && h >= 0 && h < 2 ** 32).toBe(true)
      }),
    )
  })

  it('seededBetween stays within bounds (property)', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.integer({ min: -100, max: 0 }),
        fc.integer({ min: 1, max: 100 }),
        (k, min, max) => {
          const v = seededBetween(k, min, max)
          expect(v).toBeGreaterThanOrEqual(min)
          expect(v).toBeLessThanOrEqual(max)
        },
      ),
    )
  })
})
