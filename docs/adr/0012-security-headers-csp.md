# ADR-0012: Security headers and a nonce-based Content Security Policy

**Status:** Accepted · 2026-12-07

## Context

The app shows content made by other people: nicknames, prompts of own theme packs, drawings, avatar photos. Vue
escapes text, and drawings are data (strokes) rendered to a canvas, never HTML. Still, one mistake (a `v-html`, a
dependency bug) would let a nickname run script on the projector of a lecture hall. Browsers can contain that
with response headers, at no cost to the user. Nuxt's server render puts two inline scripts into every page: the
runtime config (`window.__NUXT__`) and an import map. A plain `script-src 'self'` would block them.

## Decision

- **Every response** (`server/middleware/00.security-headers.ts`) gets:
  - `X-Content-Type-Options: nosniff`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - `X-Frame-Options: DENY`;
  - `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`;
  - a `Permissions-Policy` that turns off camera, microphone, geolocation, payment and USB, none of which the app
    uses (photos are picked from files);
  - `Strict-Transport-Security`, but only when the request came over HTTPS (behind the hosting proxy), so local
    HTTP for phones on the LAN keeps working.
- **Pages** get a CSP with a **fresh nonce per response** (`server/plugins/security-headers.ts`). The plugin adds the
  nonce to every `<script>` tag in the rendered HTML:

  ```
  default-src 'self'; script-src 'self' 'nonce-…'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none';
  base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  ```

- **No `'unsafe-eval'`.** Zod 4 probes `Function('')` once; the client sets `z.config({ jitless: true })`, so the
  probe never runs and no violation is reported.
- **`style-src 'unsafe-inline'` is accepted.** Vue style bindings (`:style`, used for tilt, colours and sizes) and
  Nuxt's inlined critical CSS are inline styles. Injected CSS cannot run code; the dangerous part (scripts) is
  covered by the nonce.
- The avatar photo endpoint keeps its own stricter `default-src 'none'`.
- `X-Powered-By: Nuxt` is removed.

## Consequences

- An injected `<script>` or inline event handler does not run, and the site cannot be framed (no clickjacking).
- Every page is rendered per request anyway (SSR), so a per-response nonce costs nothing. If pages were ever
  prerendered or cached, the nonce would have to move to hashes.
- E2E (`tests/e2e/hardening.spec.ts`):
  - checks the headers and that every script tag carries this response's nonce;
  - walks the home, account and stats pages, the host lobby and a running game on a phone, and fails on any
    `securitypolicyviolation` event.
