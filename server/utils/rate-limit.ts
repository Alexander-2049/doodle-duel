import type { H3Event } from 'h3'

/** Fixed-window in-memory rate limiter (single instance, ADR-0003). */
export function createLimiter() {
  const windows = new Map<string, { count: number; resetAt: number }>()
  return {
    /** Counts one request for `key`; `retryAfterMs` > 0 when it is over `limit` in the current window. */
    hit(key: string, limit: number, windowMs: number, now: number): { ok: boolean; retryAfterMs: number } {
      const w = windows.get(key)
      if (!w || w.resetAt <= now) {
        windows.set(key, { count: 1, resetAt: now + windowMs })
        return { ok: true, retryAfterMs: 0 }
      }
      w.count++
      return w.count > limit ? { ok: false, retryAfterMs: w.resetAt - now } : { ok: true, retryAfterMs: 0 }
    },
    /** Housekeeping so the map does not grow forever. */
    sweep(now: number): void {
      for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k)
    },
    get size() {
      return windows.size
    },
  }
}

/**
 * The limit for one IP address, times NUXT_RATE_LIMIT_SCALE. Per IP is coarse: a lecture hall on one Wi-Fi is one
 * public address (NAT) for 40+ phones, so production raises the scale (render.yaml) instead of each limit.
 */
export const scaledLimit = (limit: number, scale: unknown) => {
  const s = Number(scale)
  return Math.max(1, Math.round(limit * (Number.isFinite(s) && s > 0 ? s : 1)))
}

const limiter = createLimiter()
setInterval(() => limiter.sweep(Date.now()), 60_000).unref?.()

export function rateLimit(event: H3Event, bucket: string, limit: number, windowMs: number): void {
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
  const max = scaledLimit(limit, useRuntimeConfig(event).rateLimitScale)
  const r = limiter.hit(`${bucket}:${ip}`, max, windowMs, Date.now())
  if (r.ok) return
  setResponseHeader(event, 'Retry-After', Math.ceil(r.retryAfterMs / 1000))
  throw createError({
    statusCode: 429,
    statusMessage: 'Too Many Requests',
    message: 'Slow down a little 🙂',
    data: { code: 'too_many_requests' },
  })
}
