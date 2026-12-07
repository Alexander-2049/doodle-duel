import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '../../server/domain/room-code'

/** RNG that replays the given values in [0, 1). */
const seq = (values: number[]) => {
  let i = 0
  return () => values[i++ % values.length] ?? 0
}

describe('generateRoomCode', () => {
  it('is deterministic for an injected RNG', () => {
    expect(generateRoomCode(seq([0]))).toBe('AAAAA')
    expect(generateRoomCode(seq([0.999999]))).toBe('99999')
  })

  it('always produces a valid code for any RNG output (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { minLength: 1 }),
        (values) => {
          const code = generateRoomCode(seq(values))
          expect(code).toHaveLength(ROOM_CODE_LENGTH)
          expect(isValidRoomCode(code)).toBe(true)
        },
      ),
    )
  })

  it('never uses ambiguous characters', () => {
    for (const ch of '01OILSZB258') expect(ROOM_CODE_ALPHABET).not.toContain(ch)
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(25)
  })

  it('still accepts codes made with the old alphabet (gallery links of earlier games)', () => {
    expect(isValidRoomCode('SZB25')).toBe(true)
    expect(isValidRoomCode('SZB2O')).toBe(false)
  })
})

describe('normalizeRoomCode', () => {
  it('trims, removes dashes/spaces and upper-cases', () => {
    expect(normalizeRoomCode('  ab-c d7 ')).toBe('ABCD7')
  })

  it('is idempotent (property)', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        expect(normalizeRoomCode(normalizeRoomCode(s))).toBe(normalizeRoomCode(s))
      }),
    )
  })
})
