import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { NicknameSchema } from '../../shared/schemas/room'
import { isNicknameAllowed } from '../../server/domain/nickname'
import { DEFAULT_PROMPTS, pickPrompt } from '../../server/domain/prompts'

describe('nicknames', () => {
  it('normalises whitespace and strips control characters', () => {
    expect(NicknameSchema.parse('  Anna\u0000   Banana ')).toBe('Anna Banana')
  })
  it('enforces 2–16 characters', () => {
    expect(NicknameSchema.safeParse('A').success).toBe(false)
    expect(NicknameSchema.safeParse('A'.repeat(17)).success).toBe(false)
    expect(NicknameSchema.safeParse('Aleksandrs').success).toBe(true)
  })
  it('blocks offensive words including leetspeak and Cyrillic', () => {
    expect(isNicknameAllowed('Sh1t-happens')).toBe(false)
    expect(isNicknameAllowed('сука')).toBe(false)
    expect(isNicknameAllowed('Aleksandrs')).toBe(true)
    expect(isNicknameAllowed('Sudoku')).toBe(true)
    expect(isNicknameAllowed('Rubļa')).toBe(true)
  })
})

describe('pickPrompt', () => {
  it('prefers unused prompts and falls back to the full pool (property)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        fc.subarray([...DEFAULT_PROMPTS]),
        (r, used) => {
          const p = pickPrompt(() => r, used)
          expect(DEFAULT_PROMPTS).toContain(p)
          if (used.length < DEFAULT_PROMPTS.length) expect(used).not.toContain(p)
        },
      ),
    )
  })
})
