import { describe, expect, it } from 'vitest'
import { BUILT_IN_PACKS, BUILT_IN_PROMPTS, localizePrompt } from '#shared/i18n/prompts'
import { PackIdSchema, ThemePackInputSchema } from '#shared/schemas/theme-pack'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { builtInPrompts, DEFAULT_PROMPTS, pickPrompt } from '../../server/domain/prompts'

describe('theme packs', () => {
  it('input: names and prompts are cleaned; 3…100 prompts, each once (case-insensitive)', () => {
    const ok = ThemePackInputSchema.parse({
      name: '  My   pack ',
      prompts: [' A cat ', 'A dog', 'A\u0007 bird'],
    })
    expect(ok).toEqual({ name: 'My pack', prompts: ['A cat', 'A dog', 'A bird'] })
    expect(ThemePackInputSchema.safeParse({ name: 'x', prompts: ['aa', 'bb', 'cc'] }).success).toBe(false)
    expect(ThemePackInputSchema.safeParse({ name: 'ok', prompts: ['aa', 'bb'] }).success).toBe(false)
    expect(ThemePackInputSchema.safeParse({ name: 'ok', prompts: ['Cat', 'cat', 'dog'] }).success).toBe(false)
    const many = Array.from({ length: 101 }, (_, i) => `prompt ${i}`)
    expect(ThemePackInputSchema.safeParse({ name: 'ok', prompts: many }).success).toBe(false)
    expect(
      ThemePackInputSchema.safeParse({ name: 'ok', prompts: ['aa', 'bb', 'c'.repeat(61)] }).success,
    ).toBe(false)
  })

  it('ids: built-in words or MongoDB ids; rooms default to Classic', () => {
    expect(PackIdSchema.safeParse('animals').success).toBe(true)
    expect(PackIdSchema.safeParse('0123456789abcdef01234567').success).toBe(true)
    expect(PackIdSchema.safeParse('../etc').success).toBe(false)
    expect(RoomSettingsSchema.parse({}).packId).toBe('classic')
  })

  it('built-in packs: translated, Classic is the default pool, unknown ids are null', () => {
    expect(BUILT_IN_PACKS.map((p) => p.id)).toEqual(['classic', 'animals', 'campus'])
    expect(DEFAULT_PROMPTS).toEqual(builtInPrompts('classic'))
    expect(builtInPrompts('nope')).toBeNull()
    expect(BUILT_IN_PROMPTS).toHaveLength(BUILT_IN_PACKS.reduce((n, p) => n + p.prompts.length, 0))
    expect(localizePrompt('Panda chef', 'lv')).toBe('Panda pavārs')
    expect(localizePrompt('My own prompt', 'ru')).toBe('My own prompt') // own prompts as written
  })

  it('a game draws from its own pool, Classic when it has none', () => {
    const pool = ['one', 'two', 'three']
    expect(pool).toContain(pickPrompt(Math.random, [], pool))
    expect(DEFAULT_PROMPTS).toContain(pickPrompt(Math.random, [], undefined))
    expect(DEFAULT_PROMPTS).toContain(pickPrompt(Math.random, [], []))
  })
})
