import { fileURLToPath } from 'node:url'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@nuxt/eslint', 'nuxt-auth-utils'],

  // Game components are used by their own names (<HostScreen>, <AvatarImage>), without a `Game` prefix.
  components: [{ path: '~/components/game', pathPrefix: false }, '~/components'],

  css: [
    '@fontsource-variable/caveat',
    '@fontsource-variable/nunito',
    // Room codes: a font designed so that look-alike characters differ (Braille Institute, OFL).
    '@fontsource/atkinson-hyperlegible-mono/700.css',
    '~/assets/scss/main.scss',
  ],

  vite: {
    // Pre-bundle client deps up front so the dev server does not reload mid-session.
    optimizeDeps: { include: ['@dicebear/core', '@dicebear/open-peeps', 'uqr', 'roughjs', 'zod'] },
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
    // Optional accounts (nuxt-auth-utils, ADR-0005): sealed session cookie. The sealing key is derived from Nuxt's
    // appSecret: NUXT_APP_SECRET (at least 32 characters, never committed; generated automatically in dev).
    // `secure` is off by default because a game on a local network runs over plain http (192.168.x.x); set
    // NUXT_SESSION_COOKIE_SECURE=true behind https.
    session: {
      name: 'dd-session',
      maxAge: 60 * 60 * 24 * 30,
      cookie: { sameSite: 'lax', secure: false },
    },
    // Overridden by NUXT_MONGO_URI / NUXT_MONGO_DB_NAME environment variables.
    mongoUri: 'mongodb://127.0.0.1:27017/?replicaSet=rs0',
    mongoDbName: 'doodle-duel',
    // Joins per minute from one IP (NUXT_JOIN_RATE_LIMIT). Raise it for a bot load test from one machine.
    joinRateLimit: 20,
    // Games created per minute from one IP (NUXT_CREATE_RATE_LIMIT). The E2E suite creates many from localhost.
    createRateLimit: 10,
    // Multiplies every per-IP rate limit (NUXT_RATE_LIMIT_SCALE). A venue Wi-Fi is one IP for the whole room.
    rateLimitScale: 1,
    // Public address shown on the projector (NUXT_SITE_URL), e.g. https://doodle-duel.onrender.com.
    // Empty: the address the host screen was opened with, or the LAN IP instead of localhost.
    siteUrl: '',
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
