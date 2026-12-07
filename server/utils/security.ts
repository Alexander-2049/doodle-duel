import { randomBytes } from 'node:crypto'

/**
 * Content-Security-Policy for HTML pages (ADR-0012). Scripts only with this response's nonce (Nuxt's two inline
 * scripts get it in `plugins/security-headers.ts`) or from our own origin; no `eval`. Styles allow inline because Vue
 * style bindings (`:style`) and Nuxt's inlined critical CSS are inline styles; style injection cannot run code.
 */
export function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'", // fetch and the same-origin WebSocket
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

export const newNonce = () => randomBytes(16).toString('base64')

/** Headers for every response (pages, REST, files). */
export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
}

/** Adds the nonce to every `<script` tag that does not have one yet. */
export const addNonce = (html: string, nonce: string) =>
  html.replace(/<script(?![^>]*\snonce=)/g, `<script nonce="${nonce}"`)
