# 10 · Languages: English, Latvian, Russian

**Date:** 2026-12-06

## Goal (author's request)

> "Language choice when joining, as flags: English, Latvian and Russian. It is more convenient when the words are
> shown in a language close to the user."

- Every device has its own language. One room can have a Russian phone, a Latvian phone and an English projector at
  the same time.
- The first visit already uses the browser's language. A flag changes it, and the choice is remembered.
- The **prompts** to draw are translated too, and so are the server's error messages.

Decision and alternatives: [ADR-0010](../docs/adr/0010-i18n-own-typed-dictionaries.md). The project uses its own
typed dictionaries, about 120 lines and no new dependency, instead of `@nuxtjs/i18n`, so the join URL and the QR
code stay language-neutral.

## How it works

```mermaid
sequenceDiagram
  participant B as Phone browser (lv-LV)
  participant S as Nuxt SSR
  participant WS as Room (WebSocket)
  B->>S: GET /r/ABCDE  Accept-Language: lv-LV,lv;q=0.9,en;q=0.8
  S->>S: cookie dd-lang? → no → negotiateLocale(header) = lv
  S-->>B: HTML in Latvian, <html lang="lv">
  B->>B: taps 🇷🇺 → setLocale('ru') → cookie dd-lang=ru (1 year)
  WS-->>B: phase {prompt: "Bear doing homework"}  (English text = id)
  B->>B: localizePrompt → "Медведь делает домашку"
  WS-->>B: error {code: "not_voting_now", message: "Voting is over…"}
  B->>B: t('errors.not_voting_now') → "Голосование в этом раунде закончилось."
```

| Piece                                | What it does                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `shared/i18n/locales.ts`             | `en` / `lv` / `ru`, names, and `negotiateLocale(Accept-Language or navigator.languages)` with q-weights                           |
| `shared/i18n/messages.ts`            | `translate()` (placeholders, plural forms via `Intl.PluralRules`, fallback to English); `MessageKey` and `Translation` types      |
| `shared/i18n/prompts.ts`             | the 30 built-in prompts in three languages; the server uses the English text as the id                                            |
| `app/locales/{en,lv,ru}.ts`          | ~240 messages each; Latvian and Russian are typed against English, so missing keys fail `npm run typecheck`                       |
| `app/composables/useI18n.ts`         | `locale`, `setLocale`, `t`, `ordinal` (1st / 1. / 1-м), `prompt`, `errorText`; SSR reads `Accept-Language`, the client the cookie |
| `app/components/i18n/I18nT.vue`      | sentences with markup inside (`{start}` → `<strong>Start</strong>`), so word order can differ per language without `v-html`       |
| `app/components/ui/UiLangSwitch.vue` | three flag buttons (inline SVG: Windows does not draw flag emoji), `aria-pressed`, named by the language, 44 px targets           |

Plural forms in practice:

| n   | English         | Latviešu            | Русский           |
| --- | --------------- | ------------------- | ----------------- |
| 1   | 1 player ready  | 1 spēlētājs gatavs  | 1 игрок готов     |
| 3   | 3 players ready | 3 spēlētāji gatavi  | 3 игрока готовы   |
| 5   | 5 players ready | 5 spēlētāji gatavi  | 5 игроков готовы  |
| 10  | …               | 10 spēlētāju gatavi | 10 игроков готовы |
| 21  | …               | 21 spēlētājs gatavs | 21 игрок готов    |

Server side: rate-limit errors now carry the code `too_many_requests`, and every other error already had a code.
The English `message` stays as the fallback for API clients.

## Screenshots

Home in English, Latvian and Russian (phone 390×664; the active flag is lifted and in full colour):

| EN                                  | LV                                  | RU                                  |
| ----------------------------------- | ----------------------------------- | ----------------------------------- |
| ![](assets/10-01-phone-home-en.png) | ![](assets/10-02-phone-home-lv.png) | ![](assets/10-03-phone-home-ru.png) |

One room, three languages: a Russian projector (it has its own flags in the header), a Latvian phone and a Russian phone. The prompt "Bear doing homework"
appears as «Медведь делает домашку» and «Lācis pilda mājasdarbus».

| LV join                             | RU lobby                             | LV drawing                             | RU drawing                             |
| ----------------------------------- | ------------------------------------ | -------------------------------------- | -------------------------------------- |
| ![](assets/10-04-phone-join-lv.png) | ![](assets/10-05-phone-lobby-ru.png) | ![](assets/10-07-phone-drawing-lv.png) | ![](assets/10-08-phone-drawing-ru.png) |

![host lobby ru](assets/10-06-host-lobby-ru.png)

![host drawing ru](assets/10-09-host-drawing-ru.png)

<img src="assets/10-10-phone-duel-lv.png" alt="LV voting" width="300">

## Tests

| Suite                     | What is covered                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/i18n.test.ts` | `Accept-Language` negotiation (order, q-weights, fallback); the same keys and the same `{placeholders}` in every language; no empty messages; plural forms for EN / LV / RU; fallback to English, then to the key; every prompt translated and distinct |
| `tests/e2e/i18n.spec.ts`  | SSR: `Accept-Language: ru` → Russian HTML with `lang="ru"`; flags switch the language and it survives a reload; a Russian phone and a Latvian phone in one room each see the prompt in their own language                                               |
| `tests/e2e/fit.spec.ts`   | home and join fit every phone size **in all three languages** (Russian found a 6 px overflow on the smallest phone: the role captions now hide below 36rem of height, like the input hint)                                                              |
| existing E2E              | wording fixes found by plurals: "1 strokes" → "1 stroke"; "brush huge" → "huge brush"                                                                                                                                                                   |

```text
npm test          → 79 passed
npm run test:e2e  → 32 passed, 10 skipped
```

## Requirements progress

- **3 Dynamic elements:** #12 language switch. The whole interface changes language live, without a reload.
- **8 Best practices:** internationalisation with type-checked dictionaries, correct plural rules, `lang`
  attribute, server-side language detection, error codes separated from messages.

## Next step

11 · Gallery with stroke replay, aggregation statistics and moderation; then accounts and theme packs.
