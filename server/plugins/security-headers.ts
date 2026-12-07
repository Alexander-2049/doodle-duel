/** Per-response CSP nonce for server-rendered pages (see `utils/security.ts`). */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = newNonce()
    for (const part of ['head', 'bodyPrepend', 'body', 'bodyAppend'] as const)
      html[part] = html[part].map((chunk) => addNonce(chunk, nonce))
    setResponseHeader(event, 'Content-Security-Policy', contentSecurityPolicy(nonce))
  })
  // The renderer adds "X-Powered-By: Nuxt" after the middleware ran; no need to advertise the stack.
  nitro.hooks.hook('render:response', (response) => {
    delete response.headers?.['x-powered-by']
  })
})
