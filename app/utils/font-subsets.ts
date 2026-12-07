/**
 * Web-font files per language. The fontsource CSS declares each script subset with `unicode-range`, so a browser
 * downloads e.g. Cyrillic only when Cyrillic text appears: the first switch to Russian then renders in a fallback font
 * and reflows a moment later. The page preloads the subsets of its language, and after load warms up the others.
 * `?url` gives the same hashed asset URL that the fontsource CSS points to.
 */
import caveatCyrillic from '@fontsource-variable/caveat/files/caveat-cyrillic-wght-normal.woff2?url'
import caveatLatinExt from '@fontsource-variable/caveat/files/caveat-latin-ext-wght-normal.woff2?url'
import caveatLatin from '@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2?url'
import nunitoCyrillic from '@fontsource-variable/nunito/files/nunito-cyrillic-wght-normal.woff2?url'
import nunitoLatinExt from '@fontsource-variable/nunito/files/nunito-latin-ext-wght-normal.woff2?url'
import nunitoLatin from '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2?url'
import type { Locale } from '#shared/i18n/locales'

// Nunito latin-ext everywhere: the footer credit (Ahiļčenoks) is on every page.
export const FONT_SUBSETS: Record<Locale, string[]> = {
  en: [nunitoLatin, nunitoLatinExt, caveatLatin],
  lv: [nunitoLatin, nunitoLatinExt, caveatLatin, caveatLatinExt],
  ru: [nunitoLatin, nunitoLatinExt, caveatLatin, nunitoCyrillic, caveatCyrillic],
}

/** Sample text that makes the browser fetch every subset the three languages use. */
export const FONT_WARMUP = [
  { family: 'Nunito Variable', text: 'Aā Жж' },
  { family: 'Caveat Variable', text: 'Aā Жж' },
]
