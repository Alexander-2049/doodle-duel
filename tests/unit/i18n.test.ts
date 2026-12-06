import { describe, expect, it } from 'vitest'
import { negotiateLocale } from '#shared/i18n/locales'
import { translate, type MessageTree } from '#shared/i18n/messages'
import { BUILT_IN_PROMPTS, localizePrompt } from '#shared/i18n/prompts'
import en from '../../app/locales/en'
import lv from '../../app/locales/lv'
import ru from '../../app/locales/ru'

const dictionaries = { en, lv, ru } as unknown as Record<'en' | 'lv' | 'ru', MessageTree>

/** Every leaf as [path, text]; plural forms as path#form. */
function leaves(tree: MessageTree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]): [string, string][] => {
    const path = `${prefix}${key}`
    if (typeof value === 'string') return [[path, value]]
    if ('other' in value && typeof value.other === 'string')
      return Object.entries(value).map(([form, text]) => [`${path}#${form}`, String(text)])
    return leaves(value as MessageTree, `${path}.`)
  })
}
const keysOf = (tree: MessageTree) => [...new Set(leaves(tree).map(([k]) => k.split('#')[0]!))].sort()
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('language negotiation', () => {
  it('honours Accept-Language order and q-weights, falls back to English', () => {
    expect(negotiateLocale('ru-RU,ru;q=0.9,en-US;q=0.8')).toBe('ru')
    expect(negotiateLocale('de-DE,lv;q=0.7,en;q=0.5')).toBe('lv')
    expect(negotiateLocale('en;q=0.4,lv;q=0.9')).toBe('lv')
    expect(negotiateLocale('de,fr')).toBe('en')
    expect(negotiateLocale(['lv-LV', 'en-US'])).toBe('lv')
    expect(negotiateLocale(undefined)).toBe('en')
    expect(negotiateLocale('ru;q=0')).toBe('en')
  })
})

describe('dictionaries', () => {
  it('Latvian and Russian have exactly the English keys', () => {
    expect(keysOf(dictionaries.lv)).toEqual(keysOf(dictionaries.en))
    expect(keysOf(dictionaries.ru)).toEqual(keysOf(dictionaries.en))
  })

  it('every translation uses the same {placeholders} as English', () => {
    const english = new Map(leaves(dictionaries.en).map(([k, v]) => [k.split('#')[0]!, placeholders(v)]))
    for (const locale of ['lv', 'ru'] as const) {
      for (const [key, text] of leaves(dictionaries[locale])) {
        expect(placeholders(text), `${locale}: ${key}`).toEqual(english.get(key.split('#')[0]!))
      }
    }
  })

  it('no message is left empty', () => {
    for (const locale of ['en', 'lv', 'ru'] as const)
      for (const [key, text] of leaves(dictionaries[locale]))
        expect(text.trim(), `${locale}: ${key}`).not.toBe('')
  })
})

describe('translate', () => {
  it('picks plural forms by the rules of each language', () => {
    const t = (locale: 'en' | 'lv' | 'ru', n: number) =>
      translate(dictionaries, locale, 'phone.playersReady', { n })
    expect([1, 2, 5].map((n) => t('en', n))).toEqual(['1 player ready', '2 players ready', '5 players ready'])
    expect([1, 3, 5, 21, 22, 11].map((n) => t('ru', n))).toEqual([
      '1 игрок готов',
      '3 игрока готовы',
      '5 игроков готовы',
      '21 игрок готов',
      '22 игрока готовы',
      '11 игроков готовы',
    ])
    expect([1, 2, 10, 21].map((n) => t('lv', n))).toEqual([
      '1 spēlētājs gatavs',
      '2 spēlētāji gatavi',
      '10 spēlētāju gatavi',
      '21 spēlētājs gatavs',
    ])
  })

  it('fills placeholders, falls back to English, then to the key', () => {
    expect(translate(dictionaries, 'lv', 'room.notFound', { code: 'K7Q2M' })).toBe(
      'Istaba K7Q2M nav atrasta 🕵️',
    )
    const partial = { ...dictionaries, lv: {} as MessageTree }
    expect(translate(partial, 'lv', 'join.submit')).toBe('Jump in!')
    expect(translate(dictionaries, 'ru', 'no.such.key')).toBe('no.such.key')
  })
})

describe('prompts', () => {
  it('every built-in prompt has a distinct Latvian and Russian text', () => {
    for (const locale of ['lv', 'ru'] as const) {
      const texts = BUILT_IN_PROMPTS.map((p) => p[locale])
      expect(new Set(texts).size).toBe(texts.length)
      for (const p of BUILT_IN_PROMPTS) expect(p[locale]).not.toBe('')
    }
  })

  it('shows built-in prompts in the screen language and custom ones as written', () => {
    expect(localizePrompt('Cat astronaut', 'ru')).toBe('Кот-астронавт')
    expect(localizePrompt('Cat astronaut', 'lv')).toBe('Kaķis astronauts')
    expect(localizePrompt('Cat astronaut', 'en')).toBe('Cat astronaut')
    expect(localizePrompt('Our teacher as a superhero', 'ru')).toBe('Our teacher as a superhero')
    expect(localizePrompt(null, 'lv')).toBe('')
  })
})
