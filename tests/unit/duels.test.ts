import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  allPairs,
  assignNext,
  castVote,
  createDuels,
  hasMoreFor,
  pairOf,
  restoreVotes,
  tally,
  type DuelState,
} from '../../server/domain/duels'

const entries = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ drawingId: `d${i}`, participantId: `p${i}` }))
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]!
}

describe('duels', () => {
  it('builds every pair once', () => {
    expect(allPairs(createDuels(1, entries(4)))).toHaveLength(6)
  })

  it('never gives a voter a duel with their own drawing, nor the same pair twice', () => {
    let s = createDuels(1, entries(4))
    const got: string[] = []
    for (;;) {
      const r = assignNext(s, 'p0', Math.random)
      s = r.state
      if (!r.pairKey) break
      got.push(r.pairKey)
      const v = castVote(s, 'p0', r.pairKey, pairOf(r.pairKey)[0])
      if (!v.ok) throw new Error(v.error)
      s = v.state
    }
    // 3 other drawings → 3 pairs without d0
    expect(got.sort()).toEqual(['d1~d2', 'd1~d3', 'd2~d3'])
    expect(hasMoreFor(s, 'p0')).toBe(false)
    expect(hasMoreFor(s, 'outsider')).toBe(true)
  })

  it('keeps the pending duel until the voter votes', () => {
    const s = createDuels(1, entries(3))
    const a = assignNext(s, 'v', seq(0))
    const b = assignNext(a.state, 'v', seq(0.9))
    expect(b.pairKey).toBe(a.pairKey)
    expect(b.state).toBe(a.state)
  })

  it('accepts only the current duel and one of its drawings', () => {
    const s = assignNext(createDuels(1, entries(3)), 'v', seq(0))
    const key = s.pairKey!
    expect(castVote(s.state, 'other', key, pairOf(key)[0])).toEqual({ ok: false, error: 'no_duel' })
    expect(castVote(s.state, 'v', 'x~y', 'x')).toEqual({ ok: false, error: 'not_current' })
    expect(castVote(s.state, 'v', key, 'd9')).toEqual({ ok: false, error: 'bad_choice' })
    const ok = castVote(s.state, 'v', key, pairOf(key)[1])
    expect(ok.ok && ok.state.totalVotes).toBe(1)
    // the same duel cannot be voted twice
    expect(ok.ok && castVote(ok.state, 'v', key, pairOf(key)[1])).toEqual({ ok: false, error: 'no_duel' })
  })

  it('tallies wins and losses', () => {
    let s: DuelState = createDuels(1, entries(2))
    for (const voter of ['a', 'b', 'c']) {
      const r = assignNext(s, voter, Math.random)
      const v = castVote(r.state, voter, r.pairKey!, voter === 'c' ? 'd1' : 'd0')
      if (!v.ok) throw new Error(v.error)
      s = v.state
    }
    expect(tally(s).get('d0')).toEqual({ wins: 2, losses: 1 })
    expect(tally(s).get('d1')).toEqual({ wins: 1, losses: 2 })
  })

  it('restores votes after a restart', () => {
    const s = restoreVotes(createDuels(1, entries(3)), [
      { voterId: 'v', winnerDrawingId: 'd0', loserDrawingId: 'd1' },
      { voterId: 'w', winnerDrawingId: 'd2', loserDrawingId: 'd0' },
    ])
    expect(s.totalVotes).toBe(2)
    expect(tally(s).get('d0')).toEqual({ wins: 1, losses: 1 })
    expect(assignNext(s, 'v', seq(0)).pairKey).not.toBe('d0~d1')
  })

  it('property: coverage stays balanced and nobody judges their own drawing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }),
        fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 1, maxLength: 120 }),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        (n, voterSeq, r) => {
          let s = createDuels(1, entries(n))
          const rng = () => r
          for (const v of voterSeq) {
            const voter = `p${v}` // p0..p(n-1) are authors, the others only vote
            // The pairs this voter may get: not seen yet, not containing their own drawing.
            const seen = new Set(s.seen[voter] ?? [])
            const ownIds = new Set(s.entries.filter((e) => e.participantId === voter).map((e) => e.drawingId))
            const eligible = allPairs(s).filter((k) => !seen.has(k) && !pairOf(k).some((d) => ownIds.has(d)))
            const before = { ...s.shown }
            const a = assignNext(s, voter, rng)
            s = a.state
            // Nothing eligible ⇔ no duel.
            if (!a.pairKey) {
              if (eligible.length > 0) return false
              continue
            }
            // The balancing rule itself: the assigned pair was among the least shown of this voter's options.
            const least = Math.min(...eligible.map((k) => before[k] ?? 0))
            if (!eligible.includes(a.pairKey) || (before[a.pairKey] ?? 0) !== least) return false
            const [x, y] = pairOf(a.pairKey)
            const own = s.entries.filter((e) => e.participantId === voter).map((e) => e.drawingId)
            if (own.includes(x) || own.includes(y)) return false
            const cast = castVote(s, voter, a.pairKey, x)
            if (!cast.ok) return false
            s = cast.state
          }
          // No voter saw a pair twice.
          for (const keys of Object.values(s.seen)) if (new Set(keys).size !== keys.length) return false
          // No global "spread ≤ 2" bound: voters' restrictions (own drawing, pairs already seen) can force one
          // pair to be shown more, e.g. n=3, voters [p3,p6,p3,p4,p2,p6,p6], rng=0 → shown 4/1/2, every step
          // still choosing a least-shown option. The rule is checked at every assignment above instead.
          return true
        },
      ),
    )
  })
})
