import type { PublicParticipant } from '#shared/schemas/room'
import type { DrawingView } from '#shared/schemas/drawing'
import type { Duel, DuelReveal, RoundResults } from '#shared/schemas/game'
import {
  ServerMessageSchema,
  type ClientMessage,
  type Hud,
  type Phase,
  type Snapshot,
} from '#shared/schemas/ws'

export type SocketStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'

/**
 * Live connection to a room. Reconnects with exponential backoff and receives a fresh
 * snapshot after every reconnect, so state is always consistent with the server.
 */
export function useRoomSocket(code: string, as: 'host' | 'participant') {
  const status = ref<SocketStatus>('idle')
  const snapshot = shallowRef<Snapshot | null>(null)
  const participants = shallowRef<PublicParticipant[]>([])
  const phase = shallowRef<Phase | null>(null)
  /** Drawings of the current round from the latest snapshot; live edits arrive as `draw` messages. */
  const drawings = shallowRef<DrawingView[]>([])
  /** Voting: this participant's current duel (null = nothing to judge right now). */
  const duel = shallowRef<Duel | null>(null)
  /** Voting: who drew the last duel this participant judged. */
  const reveal = shallowRef<DuelReveal | null>(null)
  /** Voting: votes in so far (host screens). */
  const votes = shallowRef<{ votes: number; voters: number } | null>(null)
  /** Tech HUD numbers (host screens, once per second). */
  const hud = shallowRef<Hud | null>(null)
  /** Results of the last round. */
  const results = shallowRef<RoundResults | null>(null)
  /** Increments with every snapshot, so views can re-sync after a reconnect. */
  const snapshotVersion = ref(0)
  const lastError = ref<{ code: string; message: string } | null>(null)
  const clock = useServerClock()

  let ws: WebSocket | null = null
  let attempts = 0
  let stopped = false
  let pingTimer: ReturnType<typeof setInterval> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<(msg: ReturnType<typeof ServerMessageSchema.parse>) => void>()

  function send(msg: ClientMessage) {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
  }

  function connect() {
    if (stopped) return
    status.value = attempts === 0 ? 'connecting' : 'reconnecting'
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/_ws`
    ws = new WebSocket(url)

    ws.onopen = () => {
      attempts = 0
      send({ t: 'hello', code, as })
      send({ t: 'ping', at: Date.now() })
      clearInterval(pingTimer)
      pingTimer = setInterval(() => send({ t: 'ping', at: Date.now(), rtt: clock.rtt.value }), 5000)
    }

    ws.onmessage = (event) => {
      const parsed = ServerMessageSchema.safeParse(JSON.parse(String(event.data)))
      if (!parsed.success) return
      const msg = parsed.data
      switch (msg.t) {
        case 'snapshot':
          status.value = 'open'
          lastError.value = null
          snapshot.value = msg.snapshot
          participants.value = msg.snapshot.participants
          phase.value = msg.snapshot.phase
          drawings.value = msg.snapshot.drawings
          duel.value = msg.snapshot.duel
          votes.value = msg.snapshot.votes
          results.value = msg.snapshot.results
          snapshotVersion.value++
          clock.sample(Date.now(), msg.snapshot.serverTime)
          break
        case 'participants':
          participants.value = msg.participants
          break
        case 'phase':
          if (msg.phase.status !== 'voting') {
            duel.value = null
            votes.value = null
          }
          if (msg.phase.status === 'drawing') {
            reveal.value = null
            results.value = null
          }
          phase.value = msg.phase
          break
        case 'duel':
          duel.value = msg.duel
          break
        case 'reveal':
          reveal.value = msg.reveal
          break
        case 'votes':
          votes.value = msg.progress
          break
        case 'results':
          results.value = msg.results
          break
        case 'hud':
          hud.value = msg.hud
          break
        case 'pong':
          clock.sample(msg.at, msg.serverTime)
          break
        case 'error':
          lastError.value = { code: msg.code, message: msg.message }
          if (['not_host', 'not_joined', 'room_not_found'].includes(msg.code) && status.value !== 'open')
            stop()
          break
      }
      for (const l of listeners) l(msg)
    }

    ws.onclose = () => {
      clearInterval(pingTimer)
      if (stopped) {
        status.value = 'closed'
        return
      }
      status.value = 'reconnecting'
      const delay = Math.min(10_000, 500 * 2 ** attempts) * (0.75 + Math.random() * 0.5)
      attempts++
      retryTimer = setTimeout(connect, delay)
    }
  }

  function stop() {
    stopped = true
    clearInterval(pingTimer)
    clearTimeout(retryTimer)
    ws?.close()
    status.value = 'closed'
  }

  function onMessage(listener: (msg: ReturnType<typeof ServerMessageSchema.parse>) => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  // Reconnect immediately when the phone wakes up or comes back online.
  function wake() {
    if (!stopped && ws && ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) {
      clearTimeout(retryTimer)
      connect()
    }
  }

  onMounted(() => {
    connect()
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('online', wake)
    document.removeEventListener('visibilitychange', wake)
    stop()
  })

  return {
    status,
    snapshot,
    participants,
    phase,
    drawings,
    duel,
    reveal,
    votes,
    results,
    hud,
    snapshotVersion,
    lastError,
    send,
    onMessage,
    rtt: clock.rtt,
  }
}
