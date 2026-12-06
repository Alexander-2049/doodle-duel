import type { Db } from 'mongodb'

export interface DbPing {
  ok: boolean
  latencyMs: number | null
  error?: string
}

/** Sends `{ ping: 1 }` to MongoDB and measures the round-trip. Never throws. */
export async function pingDatabase(db: Db, now: () => number = () => performance.now()): Promise<DbPing> {
  const started = now()
  try {
    await db.command({ ping: 1 })
    return { ok: true, latencyMs: Math.round((now() - started) * 100) / 100 }
  } catch (err) {
    return { ok: false, latencyMs: null, error: err instanceof Error ? err.message : String(err) }
  }
}
