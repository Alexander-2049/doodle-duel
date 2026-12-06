import { describe, expect, it } from 'vitest'
import {
  assignNext,
  castVote,
  createDuels,
  hasMoreFor,
  tally,
  withdrawDrawing,
} from '../../server/domain/duels'
import {
  createRoom,
  hiddenInRound,
  isDrawingHidden,
  setDrawingHidden,
  type RoomState,
} from '../../server/domain/room'

const settings = { drawSec: 60, voteSec: 20, resultsSec: 10, rounds: 5 }
const room = (round: number): RoomState => ({
  ...createRoom({ code: 'ABCDE', hostTokenHash: 'h', settings, now: 1000 }),
  round,
})
const entries = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ drawingId: `d${i}`, participantId: `p${i}` }))
const first = () => 0

describe('hidden drawings (room)', () => {
  it('hides and shows a drawing of a played round, idempotently', () => {
    let s = room(2)
    for (let i = 0; i < 2; i++) {
      const r = setDrawingHidden(s, 1, 'anna', true)
      if (!r.ok) throw new Error(r.error)
      s = r.value
    }
    expect(s.hiddenDrawings).toEqual(['1:anna'])
    expect(isDrawingHidden(s, 1, 'anna')).toBe(true)
    expect(isDrawingHidden(s, 2, 'anna')).toBe(false)
    expect(hiddenInRound(s, 1)).toEqual(['anna'])
    const shown = setDrawingHidden(s, 1, 'anna', false)
    expect(shown.ok && shown.value.hiddenDrawings).toEqual([])
  })

  it('rejects rounds that have not been played', () => {
    expect(setDrawingHidden(room(1), 2, 'anna', true)).toEqual({ ok: false, error: 'no_such_round' })
    expect(setDrawingHidden(room(0), 1, 'anna', true).ok).toBe(false)
  })

  it('works for rooms saved before moderation existed (no hiddenDrawings field)', () => {
    const old = { ...room(1), hiddenDrawings: undefined }
    expect(isDrawingHidden(old, 1, 'x')).toBe(false)
    expect(hiddenInRound(old, 1)).toEqual([])
  })
})

describe('withdrawing a drawing from running duels', () => {
  it('drops its pairs and votes, frees voters waiting on it, keeps other votes', () => {
    let s = createDuels(1, entries(3))
    // voter v1 judges d0~d1 (d0 wins), v2 is shown a pair and has not voted yet
    let a = assignNext(s, 'v1', first)
    s = a.state
    const key1 = a.pairKey!
    const voted = castVote(s, 'v1', key1, key1.split('~')[0]!)
    if (!voted.ok) throw new Error(voted.error)
    s = voted.state
    a = assignNext(s, 'v2', first)
    s = a.state
    const pending = a.pairKey!
    const target = pending.split('~')[0]!

    const w = withdrawDrawing(s, target)
    expect(w.state.entries.map((e) => e.drawingId)).not.toContain(target)
    expect(w.affected).toEqual(['v2'])
    expect(w.state.current.v2).toBeNull()
    expect(Object.keys(w.state.votes).some((k) => k.includes(target))).toBe(false)
    // tally only knows the remaining drawings and never crashes on removed ones
    expect([...tally(w.state).keys()].sort()).toEqual(
      entries(3)
        .map((e) => e.drawingId)
        .filter((d) => d !== target)
        .sort(),
    )
    // the freed voter gets a duel without the hidden drawing
    const next = assignNext(w.state, 'v2', first)
    expect(next.pairKey ?? '').not.toContain(target)
  })

  it('with two drawings left there is nothing more to judge', () => {
    const s = createDuels(1, entries(2))
    const w = withdrawDrawing(s, 'd0')
    expect(hasMoreFor(w.state, 'v1')).toBe(false)
    expect(w.state.totalVotes).toBe(0)
  })

  it('withdrawing an unknown drawing changes nothing', () => {
    const s = createDuels(1, entries(3))
    expect(withdrawDrawing(s, 'nope')).toEqual({ state: s, affected: [] })
  })
})
