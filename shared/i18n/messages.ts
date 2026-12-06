import type { Locale } from './locales'

/**
 * A message with plural forms, chosen with Intl.PluralRules: English needs one/other, Latvian zero/one/other,
 * Russian one/few/many/other. `{n}` is the number.
 */
export type Plural = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>
export const plural = (forms: Plural): Plural => forms

export type MessageTree = { [key: string]: string | Plural | MessageTree }

/** Dot paths to the leaves of a message tree: 'join.nickname', 'phone.playersReady'. */
export type MessageKey<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : T[K] extends Plural
      ? `${Prefix}${K}`
      : MessageKey<T[K], `${Prefix}${K}.`>
}[keyof T & string]

/** Same shape as the English source, but every leaf is a free string (or plural forms). */
export type Translation<T> = {
  [K in keyof T]: T[K] extends string ? string : T[K] extends Plural ? Plural : Translation<T[K]>
}

export type Params = Record<string, string | number>

const isPlural = (v: unknown): v is Plural => typeof v === 'object' && v !== null && 'other' in v

function lookup(tree: MessageTree, key: string): string | Plural | undefined {
  let node: unknown = tree
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' || isPlural(node) ? node : undefined
}

const pluralRules = new Map<Locale, Intl.PluralRules>()
function pluralCategory(locale: Locale, n: number): Intl.LDMLPluralRule {
  let rules = pluralRules.get(locale)
  if (!rules) pluralRules.set(locale, (rules = new Intl.PluralRules(locale)))
  return rules.select(n)
}

/**
 * Translates `key` for `locale`, falling back to English and finally to the key itself.
 * Plurals use `params.n`; `{name}` placeholders are replaced by params.
 */
export function translate(
  dictionaries: Record<Locale, MessageTree>,
  locale: Locale,
  key: string,
  params: Params = {},
): string {
  const entry = lookup(dictionaries[locale], key) ?? lookup(dictionaries.en, key)
  if (entry === undefined) return key
  const text = isPlural(entry) ? (entry[pluralCategory(locale, Number(params.n ?? 0))] ?? entry.other) : entry
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  )
}
