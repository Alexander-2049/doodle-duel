/** GET /api/join-origin: the address phones should open (domain, or LAN IP instead of localhost). */
export default defineEventHandler((event) => ({ origin: joinOrigin(event) }))
