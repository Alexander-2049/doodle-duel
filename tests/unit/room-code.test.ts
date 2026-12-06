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
    for (const ch of '01OIL') expect(ROOM_CODE_ALPHABET).not.toContain(ch)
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
