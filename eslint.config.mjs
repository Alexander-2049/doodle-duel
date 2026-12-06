// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: ['changes/**', 'docs/**', 'playwright-report/**', 'test-results/**'],
})
