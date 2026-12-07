import { z } from 'zod'

/**
 * Zod 4 probes `Function('')` once to see whether it may compile parsers. Our CSP has no 'unsafe-eval' (ADR-0012),
 * so the probe is blocked and reported as a violation on every page. Tell Zod up front to interpret instead; the
 * schemas here are small, the speed-up of compiled parsers does not matter in the browser.
 */
z.config({ jitless: true })

export default defineNuxtPlugin({ name: 'zod-jitless', enforce: 'pre', setup: () => {} })
