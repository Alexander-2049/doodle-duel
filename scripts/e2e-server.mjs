// Production-like server for E2E tests: a throw-away real MongoDB + the built Nuxt server.
// Requires `npm run build` first. Used by playwright.config.ts (webServer).
import { spawn } from 'node:child_process'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } })
const port = process.env.PORT ?? '3100'

const server = spawn(process.execPath, ['.output/server/index.mjs'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: port,
    NUXT_MONGO_URI: replSet.getUri(),
    NUXT_MONGO_DB_NAME: 'doodle-duel-e2e',
    // Synthetic secret for the throw-away test server only (production builds need one to seal sessions).
    NUXT_APP_SECRET: process.env.NUXT_APP_SECRET ?? 'e2e-only-app-secret-not-used-anywhere-else-0123',
  },
})

const shutdown = async (code = 0) => {
  server.kill()
  await replSet.stop()
  process.exit(code)
}
server.on('exit', (code) => void shutdown(code ?? 0))
process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
