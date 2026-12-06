# ADR-0010: Interface in English, Latvian and Russian with own typed dictionaries

**Status:** Accepted · 2026-12-06

## Context

The audience in the room (TSI, Riga) reads English, Latvian and Russian. The author asked for a language choice as
flags when joining, so that every phone shows the words in its owner's language. The projector also has a
language of its own. The game is real time: one room mixes devices in different languages, and the server sends
the same prompt to all of them.

Options:

1. **@nuxtjs/i18n** (vue-i18n). The standard module. It brings locale routes (`/lv/r/ABCDE`), lazy loading and
   a message compiler. Locale routes would change the join URL and the QR code, which must stay short and
   identical for everyone. The module and its runtime add a lot of code for ~250 strings.
2. **Own small layer.** Typed dictionaries, `Intl.PluralRules`, a cookie, and the `Accept-Language` header during
   SSR.

## Decision

Option 2, about 120 lines in `shared/i18n/` and `app/composables/useI18n.ts`:

- `app/locales/en.ts` is the source. `lv.ts` and `ru.ts` are typed `Translation<typeof en>`, so a missing or extra
  key fails the type check. `MessageKey` gives auto-completion and checking for `t('…')` keys.
- Plurals use `Intl.PluralRules`: English one/other, Latvian zero/one/other, Russian one/few/many/other.
- The language is detected on the first visit from `Accept-Language` during SSR, so the first paint is already
  translated. A tapped flag is stored in the `dd-lang` cookie (1 year). Each device keeps its own language and
  sets `<html lang>`.
- Sentences containing markup use `<I18nT>`: placeholders become slots, so translators can reorder words and no
  `v-html` is needed.
- **Prompts:** the server keeps the English text as the prompt id (rooms, drawings, votes). The built-in pack
  carries Latvian and Russian texts (`shared/i18n/prompts.ts`), and each screen shows its own. Prompts written by
  people (theme packs, later) are shown as written.
- **Server errors** keep their English `message` but always carry a `code`. Clients translate known codes and
  fall back to the message.

## Consequences

- No new dependency. URLs and QR codes stay language-neutral, and one room serves all languages at once.
- Unit tests enforce the same keys and the same `{placeholders}` in all languages, and the plural forms per
  language. E2E tests check SSR detection, flag switching and persistence, prompts per device, and that the
  longer Latvian and Russian texts still fit phone screens.
- Not included (not needed here): lazy-loaded locale chunks, ICU message syntax, right-to-left languages.
  Adding a language means one dictionary file plus prompt texts.
