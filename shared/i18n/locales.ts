/** Languages of the interface (spec: author's request): English, Latvian, Russian. */
export const LOCALES = ['en', 'lv', 'ru'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_COOKIE = 'dd-lang'

export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', lv: 'Latviešu', ru: 'Русский' }

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}

/**
 * Best supported language for an `Accept-Language` header or a list of browser languages
 * (`navigator.languages`), honouring q-weights: "ru-RU,ru;q=0.9,en;q=0.8" → ru, "lv" → lv, "de" → en.
 */
export function negotiateLocale(accept: string | readonly string[] | null | undefined): Locale {
  if (!accept) return DEFAULT_LOCALE
  const entries = (typeof accept === 'string' ? accept.split(',') : [...accept])
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = Number(params.find((p) => p.trim().startsWith('q='))?.split('=')[1] ?? 1)
      return { base: tag.trim().toLowerCase().split('-')[0] ?? '', q: Number.isFinite(q) ? q : 0, index }
    })
    .filter((e) => e.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
  return entries.map((e) => e.base).find(isLocale) ?? DEFAULT_LOCALE
}
