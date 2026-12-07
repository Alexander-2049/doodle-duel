import { describe, expect, it } from 'vitest'
import { createLimiter, scaledLimit } from '../../server/utils/rate-limit'

describe('rate limiter', () => {
  it('allows `limit` requests per window and key, then says how long to wait', () => {
    const l = createLimiter()
    for (let i = 0; i < 3; i++) expect(l.hit('join:1.2.3.4', 3, 60_000, 1000 + i).ok).toBe(true)
    expect(l.hit('join:1.2.3.4', 3, 60_000, 1010)).toEqual({ ok: false, retryAfterMs: 59_990 })
    expect(l.hit('join:5.6.7.8', 3, 60_000, 1010).ok).toBe(true) // another address
    expect(l.hit('photo:1.2.3.4', 3, 60_000, 1010).ok).toBe(true) // another bucket
    expect(l.hit('join:1.2.3.4', 3, 60_000, 61_000).ok).toBe(true) // next window
  })

  it('sweeps finished windows', () => {
    const l = createLimiter()
    l.hit('a', 1, 1000, 0)
    l.hit('b', 1, 5000, 0)
    l.sweep(2000)
    expect(l.size).toBe(1)
  })

  it('scales limits for shared addresses; nonsense scales mean 1', () => {
    expect(scaledLimit(20, 8)).toBe(160)
    expect(scaledLimit(10, '8')).toBe(80) // environment variables arrive as strings
    expect(scaledLimit(20, undefined)).toBe(20)
    expect(scaledLimit(20, 'abc')).toBe(20)
    expect(scaledLimit(20, -3)).toBe(20)
    expect(scaledLimit(5, 0.01)).toBe(1) // never below one request
  })
})
