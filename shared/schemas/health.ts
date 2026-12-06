import { z } from 'zod'

/** Response of `GET /api/health`. Shared by the server, the client and the tests. */
export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  version: z.string(),
  uptimeSec: z.number().nonnegative(),
  time: z.iso.datetime(),
  database: z.object({
    ok: z.boolean(),
    latencyMs: z.number().nonnegative().nullable(),
    error: z.string().optional(),
  }),
})

export type HealthResponse = z.infer<typeof HealthResponseSchema>
