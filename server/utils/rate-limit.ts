import type { H3Event } from 'h3'

/** Fixed-window in-memory rate limiter (single instance, ADR-0003). */
const windows = new Map<string, { count: number; resetAt: number }>()

export function rateLimit(event: H3Event, bucket: string, limit: number, windowMs: number): void {
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
  const key = `${bucket}:${ip}`
  const now = Date.now()
  const w = windows.get(key)
  if (!w || w.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs })
    return
  }
  w.count++
  if (w.count > limit) {
    setResponseHeader(event, 'Retry-After', Math.ceil((w.resetAt - now) / 1000))
    throw createError({
      statusCode: 429,
      statusMessage: 'Too Many Requests',
      message: 'Slow down a little 🙂',
      data: { code: 'too_many_requests' },
    })
  }
}

// Housekeeping so the map does not grow forever.
setInterval(() => {
  const now = Date.now()
  for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k)
}, 60_000).unref?.()
