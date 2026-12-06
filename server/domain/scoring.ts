import {
  POINTS_PER_WIN,
  type LeaderRow,
  type RareEvent,
  type RoundResults,
  type RoundWinner,
} from '#shared/schemas/game'
import type { Stroke } from '#shared/schemas/drawing'
import { pairOf, tally, type DuelState } from './duels'
import type { Participant } from './room'

/** Ranks with shared places for equal scores ("1, 1, 3"); order: score desc, then who joined first. */
export function rank(participants: Pick<Participant, 'id' | 'score' | 'joinedAt'>[]): Map<string, number> {
  const sorted = [...participants].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
  const ranks = new Map<string, number>()
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1]
    ranks.set(p.id, prev && prev.score === p.score ? ranks.get(prev.id)! : i + 1)
  })
  return ranks
}

/** Who is on the leaderboard: players and anyone who has scored. */
const ranked = (ps: Participant[]) => ps.filter((p) => p.role === 'player' || p.score > 0)

export interface RoundInput {
  round: number
  isFinal: boolean
  participants: Participant[]
  duels: DuelState | null
  strokesOf: (participantId: string) => Stroke[]
  /** participantId → server time of their last drawing edit */
  lastEditAt: Map<string, number>
  drawingEndedAt: number
}

/**
 * Turns the votes of a round into points, a leaderboard with rank changes, the round's best drawings
 * and the rare events the host screen celebrates.
 */
export function scoreRound(input: RoundInput): { participants: Participant[]; results: RoundResults } {
  const { duels } = input
  const counts = duels ? tally(duels) : new Map<string, { wins: number; losses: number }>()
  const authorOf = new Map(duels?.entries.map((e) => [e.drawingId, e.participantId]) ?? [])
  const winsByParticipant = new Map<string, { wins: number; losses: number }>()
  for (const [drawingId, c] of counts) winsByParticipant.set(authorOf.get(drawingId)!, c)

  const before = rank(ranked(input.participants))
  const participants = input.participants.map((p) => {
    const w = winsByParticipant.get(p.id)?.wins ?? 0
    return w > 0 ? { ...p, score: p.score + w * POINTS_PER_WIN } : p
  })
  const onBoard = ranked(participants)
  const after = rank(onBoard)

  const leaderboard: LeaderRow[] = onBoard
    .map((p) => ({
      participantId: p.id,
      score: p.score,
      delta: (winsByParticipant.get(p.id)?.wins ?? 0) * POINTS_PER_WIN,
      rank: after.get(p.id)!,
      prevRank: before.get(p.id) ?? null,
    }))
    .sort((a, b) => a.rank - b.rank || b.score - a.score)

  const top: RoundWinner[] = [...winsByParticipant.entries()]
    .filter(([, c]) => c.wins > 0)
    .sort(([, a], [, b]) => b.wins - a.wins || a.losses - b.losses)
    .slice(0, 3)
    .map(([participantId, c]) => ({
      participantId,
      wins: c.wins,
      losses: c.losses,
      strokes: input.strokesOf(participantId),
    }))

  const events = detectEvents({
    input,
    before,
    after,
    onBoard,
    participantsBefore: input.participants,
    winsByParticipant,
  })
  return {
    participants,
    results: {
      round: input.round,
      isFinal: input.isFinal,
      totalVotes: duels?.totalVotes ?? 0,
      leaderboard,
      top,
      events,
    },
  }
}

function detectEvents(ctx: {
  input: RoundInput
  before: Map<string, number>
  after: Map<string, number>
  onBoard: Participant[]
  participantsBefore: Participant[]
  winsByParticipant: Map<string, { wins: number; losses: number }>
}): RareEvent[] {
  const { input, before, after, onBoard, participantsBefore, winsByParticipant } = ctx
  const events: RareEvent[] = []
  if (!input.duels || input.duels.entries.length < 2) events.push({ type: 'no_contest' })

  const scoreBefore = new Map(participantsBefore.map((p) => [p.id, p.score]))
  const leadersBefore = [...before.entries()]
    .filter(([id, r]) => r === 1 && (scoreBefore.get(id) ?? 0) > 0)
    .map(([id]) => id)
  const leadersAfter = onBoard.filter((p) => after.get(p.id) === 1 && p.score > 0).map((p) => p.id)

  // Leader dethroned: there was a single leader, and now somebody else is (or shares) the top.
  const oldLeader = leadersBefore.length === 1 ? leadersBefore[0]! : null
  const newLeader = leadersAfter.length >= 1 ? leadersAfter.find((id) => id !== oldLeader) : undefined
  if (oldLeader && newLeader && !leadersAfter.includes(oldLeader)) {
    events.push({ type: 'leader_dethroned', from: oldLeader, to: newLeader })
  }
  if (leadersAfter.length >= 2) events.push({ type: 'tie_for_first', ids: leadersAfter })

  for (const p of onBoard) {
    const from = before.get(p.id)
    const to = after.get(p.id)!
    if (from !== undefined && from - to >= 3) events.push({ type: 'comeback', participantId: p.id, from, to })
  }

  for (const [participantId, c] of winsByParticipant) {
    if (c.wins >= 2 && c.losses === 0) events.push({ type: 'flawless', participantId })
  }

  if (input.duels) {
    const authorOf = new Map(input.duels.entries.map((e) => [e.drawingId, e.participantId]))
    const unanimous = new Set<string>()
    for (const [key, byDrawing] of Object.entries(input.duels.votes)) {
      const [a, b] = pairOf(key)
      const va = byDrawing[a] ?? 0
      const vb = byDrawing[b] ?? 0
      if (va + vb >= 3 && (va === 0 || vb === 0)) unanimous.add(authorOf.get(va > 0 ? a : b)!)
    }
    for (const participantId of unanimous) events.push({ type: 'unanimous', participantId })
  }

  for (const [participantId, at] of input.lastEditAt) {
    if (at >= input.drawingEndedAt - 2000 && at <= input.drawingEndedAt + 1500) {
      events.push({ type: 'just_in_time', participantId })
    }
  }
  return events
}
