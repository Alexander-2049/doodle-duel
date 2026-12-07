import { ClientMessageSchema } from '#shared/schemas/ws'
import { RoomCodeSchema } from '#shared/schemas/room'
import { RoomError } from '../realtime/room-manager'

const MAX_MESSAGE_BYTES = 64 * 1024
const MAX_MESSAGES_PER_SECOND = 80

/** Per-socket message budget (resets every second). */
const budgets = new WeakMap<object, { count: number; resetAt: number }>()
function withinBudget(peer: object): boolean {
  const now = Date.now()
  const b = budgets.get(peer)
  if (!b || b.resetAt <= now) {
    budgets.set(peer, { count: 1, resetAt: now + 1000 })
    return true
  }
  return ++b.count <= MAX_MESSAGES_PER_SECOND
}

/**
 * WebSocket endpoint /_ws. Authentication uses the same httpOnly cookies as REST:
 * browsers send them with the upgrade request, so tokens never reach JavaScript.
 */
export default defineWebSocketHandler({
  async message(peer, raw) {
    const manager = useRoomManager()
    const text = raw.text()
    if (text.length > MAX_MESSAGE_BYTES || !withinBudget(peer)) {
      manager.send(peer, { t: 'error', code: 'rate_limited', message: 'Too many messages.' })
      return
    }

    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      manager.send(peer, { t: 'error', code: 'bad_json', message: 'Invalid message.' })
      return
    }
    const parsed = ClientMessageSchema.safeParse(json)
    if (!parsed.success) {
      manager.send(peer, { t: 'error', code: 'bad_message', message: 'Invalid message.' })
      return
    }
    const msg = parsed.data
    manager.countIn(peer)

    try {
      if (msg.t === 'ping') {
        if (typeof msg.rtt === 'number') manager.reportRtt(peer, msg.rtt)
        manager.send(peer, { t: 'pong', at: msg.at, serverTime: Date.now() })
        return
      }
      if (msg.t === 'hello') {
        const code = RoomCodeSchema.parse(msg.code)
        const cookies = parseCookieHeader(peer.request?.headers.get('cookie'))
        const token = msg.as === 'host' ? cookies[hostCookieName(code)] : cookies[participantCookieName(code)]
        await manager.attach(code, peer, msg.as, token ? hashToken(token) : null)
        return
      }

      const ctx = manager.whoIs(peer)
      if (!ctx) {
        manager.send(peer, { t: 'error', code: 'not_attached', message: 'Say hello first.' })
        return
      }
      if (msg.t === 'draw') {
        if (ctx.who.kind !== 'participant') throw new RoomError('not_participant', 403, 'Only players draw.')
        manager.draw(ctx.code, ctx.who.id, msg.round, msg.op)
        return
      }
      if (msg.t === 'role') {
        if (ctx.who.kind !== 'participant')
          throw new RoomError('not_participant', 403, 'Only participants have roles.')
        await manager.changeRole(ctx.code, ctx.who.id, msg.role)
        return
      }
      if (msg.t === 'moderate') {
        if (ctx.who.kind !== 'host') throw new RoomError('not_host', 403, 'Only the host can do that.')
        await manager.moderatePhoto(ctx.code, msg.participantId, msg.hidePhoto)
        return
      }
      if (msg.t === 'host') {
        if (ctx.who.kind !== 'host') throw new RoomError('not_host', 403, 'Only the host can do that.')
        const actions = {
          start: () => manager.start(ctx.code),
          pause: () => manager.pause(ctx.code),
          resume: () => manager.resume(ctx.code),
          skip: () => manager.skip(ctx.code),
          end: () => manager.end(ctx.code),
        }
        await actions[msg.action]()
        return
      }
      if (msg.t === 'vote') {
        if (ctx.who.kind !== 'participant')
          throw new RoomError('not_participant', 403, 'Only participants vote.')
        await manager.vote(ctx.code, ctx.who.id, msg.pairKey, msg.pick)
        return
      }
      if (msg.t === 'mode') {
        if (ctx.who.kind !== 'host') throw new RoomError('not_host', 403, 'Only the host can do that.')
        await manager.setMode(ctx.code, msg.mode)
        return
      }
      if (msg.t === 'pack') {
        if (ctx.who.kind !== 'host') throw new RoomError('not_host', 403, 'Only the host can do that.')
        // Own packs only for the account that owns the game (it signed in before creating it).
        await manager.setPack(
          ctx.code,
          msg.packId,
          async (ownerId) => (await resolvePack(msg.packId, ownerId))?.prompts ?? null,
        )
        return
      }
      if (msg.t === 'guess') {
        if (ctx.who.kind !== 'participant') throw new RoomError('not_participant', 403, 'Only players guess.')
        await manager.guess(ctx.code, ctx.who.id, msg.step, msg.text)
        return
      }
      if (msg.t === 'like') {
        if (ctx.who.kind !== 'participant')
          throw new RoomError('not_participant', 403, 'Only participants like.')
        await manager.like(ctx.code, ctx.who.id, msg.chain, msg.step)
      }
    } catch (err) {
      const e = err instanceof RoomError ? err : new RoomError('server_error', 500, 'Something went wrong.')
      if (!(err instanceof RoomError)) console.error('[ws]', err)
      manager.send(peer, { t: 'error', code: e.code, message: e.message })
    }
  },

  close(peer) {
    useRoomManager().detach(peer)
  },

  error(peer) {
    useRoomManager().detach(peer)
  },
})
