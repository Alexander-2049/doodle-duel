/** Security headers on every response; HSTS only over HTTPS (behind the hosting proxy). */
export default defineEventHandler((event) => {
  setResponseHeaders(event, SECURITY_HEADERS)
  removeResponseHeader(event, 'X-Powered-By')
  if (getRequestProtocol(event, { xForwardedProto: true }) === 'https')
    setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
})
