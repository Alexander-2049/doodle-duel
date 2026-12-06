import { describe, expect, it } from 'vitest'
import { POINTS_PER_WIN } from '#shared/schemas/game'
import { createDuels, pairKey, type DuelState } from '../../server/domain/duels'
import type { Participant } from '../../server/domain/room'
import { rank, scoreRound, type RoundInput } from '../../server/domain/scoring'

const person = (id: string, score = 0, role: Participant['role'] = 'player', joinedAt = 1): Participant => ({
  id,
  nickname: id,
  role,
  avatar: { seed: id },
  tokenHash: id,
  score,
  joinedAt,
  connected: true,
  photoHidden: false,
})

/** Duels where `votes` lists [winner, loser, count] by participant id (drawing id = "d" + participant id). */
function duels(ids: string[], votes: [string, string, number][]): DuelState {
  const s = createDuels(
    1,
    ids.map((id) => ({ drawingId: `d${id}`, participantId: id })),
  )
  for (const [w, l, n] of votes) {
    const key = pairKey(`d${w}`, `d${l}`)
    s.votes[key] = { ...s.votes[key], [`d${w}`]: (s.votes[key]?.[`d${w}`] ?? 0) + n }
    s.totalVotes += n
  }
  return s
}

const input = (over: Partial<RoundInput>): RoundInput => ({
  round: 1,
  isFinal: false,
  participants: [],
  duels: null,
  strokesOf: () => [],
  lastEditAt: new Map(),
  drawingEndedAt: 100_000,
  ...over,
})

describe('scoring', () => {
  it('ranks share places for equal scores', () => {
    const r = rank([person('a', 300), person('b', 100), person('c', 300, 'player', 0), person('d', 0)])
    expect(Object.fromEntries(r)).toEqual({ c: 1, a: 1, b: 3, d: 4 })
  })

  it('gives 100 points per duel won and orders the leaderboard', () => {
    const { participants, results } = scoreRound(
      input({
        participants: [person('a'), person('b'), person('c'), person('v', 0, 'voter')],
        duels: duels(
          ['a', 'b', 'c'],
          [
            ['a', 'b', 2],
            ['c', 'a', 1],
            ['c', 'b', 1],
          ],
        ),
      }),
    )
    expect(participants.find((p) => p.id === 'a')!.score).toBe(2 * POINTS_PER_WIN)
    expect(results.leaderboard.map((r) => [r.participantId, r.score, r.delta, r.rank])).toEqual([
      ['a', 200, 200, 1],
      ['c', 200, 200, 1],
      ['b', 0, 0, 3],
    ])
    expect(results.leaderboard.some((r) => r.participantId === 'v')).toBe(false) // voters are not ranked
    expect(results.top.map((t) => t.participantId)).toEqual(['c', 'a']) // equal wins → fewer losses first
    expect(results.events).toContainEqual({ type: 'tie_for_first', ids: ['a', 'c'] })
    expect(results.events).toContainEqual({ type: 'flawless', participantId: 'c' })
  })

  it('detects a dethroned leader and a comeback', () => {
    const ps = [person('lead', 300), person('b', 200), person('c', 100), person('d', 50), person('e', 0)]
    const { results } = scoreRound(
      input({
        participants: ps,
        duels: duels(['lead', 'e'], [['e', 'lead', 5]]),
      }),
    )
    expect(results.events).toContainEqual({ type: 'leader_dethroned', from: 'lead', to: 'e' })
    expect(results.events).toContainEqual({ type: 'comeback', participantId: 'e', from: 5, to: 1 })
    expect(results.events).toContainEqual({ type: 'unanimous', participantId: 'e' })
    expect(results.leaderboard[0]).toMatchObject({
      participantId: 'e',
      score: 500,
      delta: 500,
      rank: 1,
      prevRank: 5,
    })
  })

  it('a first win of the game is not a "dethroned" event', () => {
    const { results } = scoreRound(
      input({ participants: [person('a'), person('b')], duels: duels(['a', 'b'], [['a', 'b', 1]]) }),
    )
    expect(results.events.map((e) => e.type)).toEqual([])
  })

  it('reports "no contest" without duels and "just in time" for last-second strokes', () => {
    const { results, participants } = scoreRound(
      input({
        participants: [person('a', 100), person('b')],
        lastEditAt: new Map([
          ['a', 99_500],
          ['b', 50_000],
        ]),
      }),
    )
    expect(participants.map((p) => p.score)).toEqual([100, 0])
    expect(results.events).toEqual([{ type: 'no_contest' }, { type: 'just_in_time', participantId: 'a' }])
  })
})
