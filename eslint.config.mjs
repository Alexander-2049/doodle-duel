// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    ignores: ['changes/**', 'docs/**', 'playwright-report/**', 'test-results/**'],
  },
  {
    // Formatting of markup is Prettier's job; this rule contradicts Prettier's `<input />`.
    rules: { 'vue/html-self-closing': 'off' },
  },
)
