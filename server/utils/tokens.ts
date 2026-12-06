import { createHash, randomBytes } from 'node:crypto'

/** 256-bit random secret, URL-safe. */
export function createToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Tokens are stored only as SHA-256 hashes (ADR-0005). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export const hostCookieName = (code: string) => `dd_host_${code}`
export const participantCookieName = (code: string) => `dd_p_${code}`

export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const key = part.slice(0, i).trim()
    const value = part.slice(i + 1).trim()
    if (key) out[key] = decodeURIComponent(value)
  }
  return out
}
