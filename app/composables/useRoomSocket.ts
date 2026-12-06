import type { PublicParticipant } from '#shared/schemas/room'
import type { DrawingView } from '#shared/schemas/drawing'
import { ServerMessageSchema, type ClientMessage, type Phase, type Snapshot } from '#shared/schemas/ws'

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
      pingTimer = setInterval(() => send({ t: 'ping', at: Date.now() }), 5000)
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
          snapshotVersion.value++
          clock.sample(Date.now(), msg.snapshot.serverTime)
          break
        case 'participants':
          participants.value = msg.participants
          break
        case 'phase':
          phase.value = msg.phase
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
    snapshotVersion,
    lastError,
    send,
    onMessage,
    rtt: clock.rtt,
  }
}
