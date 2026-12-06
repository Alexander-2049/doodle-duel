import type { HealthResponse } from '#shared/schemas/health'
import { pingDatabase } from '../repositories/health'

const startedAt = Date.now()

/**
 * GET /api/health
 * Liveness + database readiness. Returns 200 when MongoDB answers, 503 otherwise.
 */
export default defineEventHandler(async (event): Promise<HealthResponse> => {
  let database: HealthResponse['database']
  try {
    database = await pingDatabase(await useDb())
  } catch (err) {
    database = { ok: false, latencyMs: null, error: err instanceof Error ? err.message : String(err) }
  }

  setResponseStatus(event, database.ok ? 200 : 503)
  setResponseHeader(event, 'Cache-Control', 'no-store')

  return {
    status: database.ok ? 'ok' : 'degraded',
    version: process.env.npm_package_version ?? '0.1.0',
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    time: new Date().toISOString(),
    database,
  }
})
