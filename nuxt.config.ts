import { fileURLToPath } from 'node:url'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxt/eslint'],

  css: ['@fontsource-variable/caveat', '@fontsource-variable/nunito', '~/assets/scss/main.scss'],

  vite: {
    css: {
      preprocessorOptions: {
        // Components can `@use 'functions' as f;` / `@use 'mixins' as m;` without relative paths.
        scss: { loadPaths: [fileURLToPath(new URL('./app/assets/scss', import.meta.url))] },
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Doodle Duel',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Live drawing game for a projector and phones.' },
        { name: 'author', content: 'Aleksandrs Ahiļčenoks' },
      ],
    },
  },

  runtimeConfig: {
    // Overridden by NUXT_MONGO_URI / NUXT_MONGO_DB_NAME environment variables.
    mongoUri: 'mongodb://127.0.0.1:27017/?replicaSet=rs0',
    mongoDbName: 'doodle-duel',
  },

  typescript: {
    strict: true,
    tsConfig: { compilerOptions: { noUncheckedIndexedAccess: true } },
    sharedTsConfig: { compilerOptions: { noUncheckedIndexedAccess: true } },
    nodeTsConfig: { compilerOptions: { noUncheckedIndexedAccess: true } },
  },

  nitro: {
    experimental: { websocket: true },
    typescript: { tsConfig: { compilerOptions: { noUncheckedIndexedAccess: true } } },
  },

  postcss: {
    plugins: {
      'postcss-preset-env': { stage: 2, features: { 'nesting-rules': false } },
      // autoprefixer and cssnano (production) are added by Nuxt by default.
    },
  },

  eslint: {
    config: { stylistic: false },
  },
})
