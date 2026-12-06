import type { DrawingView, Stroke } from '#shared/schemas/drawing'

export interface LiveDrawing {
  strokes: Stroke[]
  /** Bumped on every change, so thumbnails know when to paint. */
  version: number
  /** Last time this player drew something (for the "is drawing" pencil). */
  activeAt: number
}

/**
 * Mirror of the current round's drawings on a host screen: seeded from the snapshot,
 * then kept up to date by relayed `draw` messages.
 */
export function useLiveDrawings(socket: ReturnType<typeof useRoomSocket>) {
  const byPlayer = shallowReactive(new Map<string, LiveDrawing>())
  let round = 0

  function reset(views: DrawingView[], nextRound: number) {
    round = nextRound
    byPlayer.clear()
    for (const v of views) {
      byPlayer.set(v.participantId, {
        strokes: v.strokes.map((s) => ({ ...s, points: [...s.points] })),
        version: 1,
        activeAt: 0,
      })
    }
  }

  watch(socket.snapshotVersion, () => reset(socket.drawings.value, socket.phase.value?.round ?? 0))
  watch(
    () => socket.phase.value?.round,
    (r) => {
      if (r !== undefined && r !== round) reset([], r)
    },
  )

  const off = socket.onMessage((msg) => {
    if (msg.t !== 'draw' || msg.round !== round) return
    const now = performance.now()
    const touched = new Set<string>()
    for (const { participantId, op } of msg.ops) {
      let d = byPlayer.get(participantId)
      if (!d) {
        d = { strokes: [], version: 0, activeAt: now }
        byPlayer.set(participantId, d)
      }
      applyOpTo(d.strokes, op)
      touched.add(participantId)
    }
    for (const id of touched) {
      const d = byPlayer.get(id)!
      // Replace the entry so shallowReactive notifies dependants of this key.
      byPlayer.set(id, { ...d, version: d.version + 1, activeAt: now })
    }
  })
  onBeforeUnmount(off)

  return { byPlayer }
}
