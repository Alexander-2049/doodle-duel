/** GET /api/openapi.json: the OpenAPI 3.1 description of this API (generated from the Zod schemas). */
let cached: ReturnType<typeof buildOpenApi> | null = null
export default defineEventHandler((event) => {
  rateLimit(event, 'openapi', 30, 60_000)
  cached ??= buildOpenApi()
  setResponseHeader(event, 'Cache-Control', 'public, max-age=300')
  return cached
})
