import { isLocale, LOCALE_COOKIE, negotiateLocale, type Locale } from '#shared/i18n/locales'
import { translate, type MessageKey, type MessageTree, type Params } from '#shared/i18n/messages'
import { BUILT_IN_PACKS, localizePrompt } from '#shared/i18n/prompts'
import en from '~/locales/en'
import lv from '~/locales/lv'
import ru from '~/locales/ru'

const dictionaries = { en, lv, ru } as unknown as Record<Locale, MessageTree>
export type I18nKey = MessageKey<typeof en>

const ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' })
const EN_SUFFIX: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' }

/**
 * The interface language of this device. First visit: the browser's languages (`Accept-Language` during SSR, so
 * the first paint is already translated); after a flag is tapped: the `dd-lang` cookie.
 */
export function useI18n() {
  const cookie = useCookie<string | null>(LOCALE_COOKIE, {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    path: '/',
  })
  const header = import.meta.server ? useRequestHeaders(['accept-language'])['accept-language'] : undefined
  const locale = useState<Locale>('locale', () =>
    isLocale(cookie.value)
      ? cookie.value
      : negotiateLocale(import.meta.server ? header : navigator.languages),
  )

  function setLocale(next: Locale) {
    locale.value = next
    cookie.value = next
  }

  /** Translated message; `{name}` placeholders from params, plural forms by `params.n`. */
  const t = (key: I18nKey, params?: Params) => translate(dictionaries, locale.value, key, params)

  /** A place as used in the sentences "you're {place}" / "{place} vietā" / "на {place} месте": 1st, 1., 1-м. */
  const ordinal = (n: number) =>
    locale.value === 'en'
      ? `${n}${EN_SUFFIX[ordinalRules.select(n)]}`
      : locale.value === 'lv'
        ? `${n}.`
        : `${n}-м`

  /** A built-in prompt in this language (others as written). */
  const prompt = (text: string | null | undefined) => localizePrompt(text, locale.value)

  /** A built-in theme pack's name in this language; own packs keep their name. */
  const packLabel = (id: string, fallback: string) =>
    BUILT_IN_PACKS.find((p) => p.id === id)?.name[locale.value] ?? fallback

  /** A server error in this language when its code is known, otherwise the server's own message. */
  const errorText = (error: { code?: string; message: string } | null | undefined) => {
    if (!error) return ''
    const key = `errors.${error.code}` as I18nKey
    const text = error.code ? t(key) : key
    return text === key ? error.message : text
  }

  return { locale, setLocale, t, ordinal, prompt, packLabel, errorText }
}
