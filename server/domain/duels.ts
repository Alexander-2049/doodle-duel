/**
 * Duel assignment and voting for one round (spec §3.4). Pure: state in, state out.
 *
 * - Only non-blank drawings take part (`entries`).
 * - A voter never gets a duel with their own drawing, and never the same pair twice.
 * - Coverage is balanced: the next duel is the eligible pair shown the fewest times so far (ties broken by the RNG),
 *   so with many voters every pair gets roughly the same number of votes.
 * - A vote is accepted only for the duel currently assigned to that voter.
 */
export interface DuelEntry {
  /** Opaque per-round id, so a duel does not reveal the author. */
  drawingId: string
  participantId: string
}

export interface DuelState {
  round: number
  entries: DuelEntry[]
  shown: Record<string, number>
  /** pairKey → drawingId → votes */
  votes: Record<string, Record<string, number>>
  /** voterId → pairKeys already assigned to them */
  seen: Record<string, string[]>
  /** voterId → pairKey awaiting their vote */
  current: Record<string, string | null>
  totalVotes: number
}

export const pairKey = (a: string, b: string): string => (a < b ? `${a}~${b}` : `${b}~${a}`)
export const pairOf = (key: string): [string, string] => key.split('~') as [string, string]

export function createDuels(round: number, entries: DuelEntry[]): DuelState {
  return { round, entries, shown: {}, votes: {}, seen: {}, current: {}, totalVotes: 0 }
}

export function allPairs(state: DuelState): string[] {
  const keys: string[] = []
  for (let i = 0; i < state.entries.length; i++) {
    for (let j = i + 1; j < state.entries.length; j++)
      keys.push(pairKey(state.entries[i]!.drawingId, state.entries[j]!.drawingId))
  }
  return keys
}

/** Assigns the next duel to a voter (or keeps the pending one). Returns null when there is nothing left to judge. */
export function assignNext(
  state: DuelState,
  voterId: string,
  rng: () => number,
): { state: DuelState; pairKey: string | null } {
  const pending = state.current[voterId]
  if (pending) return { state, pairKey: pending }

  const authorOf = new Map(state.entries.map((e) => [e.drawingId, e.participantId]))
  const seen = new Set(state.seen[voterId] ?? [])
  let best: string[] = []
  let bestShown = Infinity
  for (const key of allPairs(state)) {
    if (seen.has(key)) continue
    const [a, b] = pairOf(key)
    if (authorOf.get(a) === voterId || authorOf.get(b) === voterId) continue
    const shown = state.shown[key] ?? 0
    if (shown < bestShown) {
      bestShown = shown
      best = [key]
    } else if (shown === bestShown) best.push(key)
  }
  if (best.length === 0)
    return { state: { ...state, current: { ...state.current, [voterId]: null } }, pairKey: null }
  const key = best[Math.min(best.length - 1, Math.floor(rng() * best.length))]!
  return {
    pairKey: key,
    state: {
      ...state,
      shown: { ...state.shown, [key]: (state.shown[key] ?? 0) + 1 },
      seen: { ...state.seen, [voterId]: [...(state.seen[voterId] ?? []), key] },
      current: { ...state.current, [voterId]: key },
    },
  }
}

export type VoteError = 'no_duel' | 'not_current' | 'bad_choice'

export function castVote(
  state: DuelState,
  voterId: string,
  key: string,
  winnerDrawingId: string,
): { ok: true; state: DuelState } | { ok: false; error: VoteError } {
  const current = state.current[voterId]
  if (!current) return { ok: false, error: 'no_duel' }
  if (current !== key) return { ok: false, error: 'not_current' }
  if (!pairOf(key).includes(winnerDrawingId)) return { ok: false, error: 'bad_choice' }
  const pairVotes = state.votes[key] ?? {}
  return {
    ok: true,
    state: {
      ...state,
      votes: {
        ...state.votes,
        [key]: { ...pairVotes, [winnerDrawingId]: (pairVotes[winnerDrawingId] ?? 0) + 1 },
      },
      current: { ...state.current, [voterId]: null },
      totalVotes: state.totalVotes + 1,
    },
  }
}

/** Wins and losses per drawing. */
export function tally(state: DuelState): Map<string, { wins: number; losses: number }> {
  const result = new Map(state.entries.map((e) => [e.drawingId, { wins: 0, losses: 0 }]))
  for (const [key, byDrawing] of Object.entries(state.votes)) {
    const [a, b] = pairOf(key)
    const va = byDrawing[a] ?? 0
    const vb = byDrawing[b] ?? 0
    result.get(a)!.wins += va
    result.get(a)!.losses += vb
    result.get(b)!.wins += vb
    result.get(b)!.losses += va
  }
  return result
}

/** Rebuilds the duel state from stored votes after a server restart (pending assignments are lost, votes are not). */
export function restoreVotes(
  state: DuelState,
  votes: { voterId: string; winnerDrawingId: string; loserDrawingId: string }[],
): DuelState {
  let s = state
  for (const v of votes) {
    const key = pairKey(v.winnerDrawingId, v.loserDrawingId)
    const pairVotes = s.votes[key] ?? {}
    s = {
      ...s,
      shown: { ...s.shown, [key]: (s.shown[key] ?? 0) + 1 },
      seen: { ...s.seen, [v.voterId]: [...(s.seen[v.voterId] ?? []), key] },
      votes: {
        ...s.votes,
        [key]: { ...pairVotes, [v.winnerDrawingId]: (pairVotes[v.winnerDrawingId] ?? 0) + 1 },
      },
      totalVotes: s.totalVotes + 1,
    }
  }
  return s
}

/** Can this voter still get a duel (pending or unseen eligible pair)? */
export function hasMoreFor(state: DuelState, voterId: string): boolean {
  if (state.current[voterId]) return true
  const authorOf = new Map(state.entries.map((e) => [e.drawingId, e.participantId]))
  const seen = new Set(state.seen[voterId] ?? [])
  return allPairs(state).some((key) => {
    if (seen.has(key)) return false
    const [a, b] = pairOf(key)
    return authorOf.get(a) !== voterId && authorOf.get(b) !== voterId
  })
}

/**
 * Takes a drawing out of the running duels (host moderation). The drawing leaves the entries, votes in its pairs
 * are discarded (it does not count as a win or a loss for anyone), and voters whose pending duel contains it lose
 * that duel. Returns the voters who need a new duel.
 */
export function withdrawDrawing(
  state: DuelState,
  drawingId: string,
): { state: DuelState; affected: string[] } {
  if (!state.entries.some((e) => e.drawingId === drawingId)) return { state, affected: [] }
  const involves = (key: string) => pairOf(key).includes(drawingId)
  const affected = Object.entries(state.current)
    .filter(([, key]) => key && involves(key))
    .map(([voterId]) => voterId)
  const removedVotes = Object.entries(state.votes)
    .filter(([key]) => involves(key))
    .reduce((n, [, byDrawing]) => n + Object.values(byDrawing).reduce((a, b) => a + b, 0), 0)
  return {
    affected,
    state: {
      ...state,
      entries: state.entries.filter((e) => e.drawingId !== drawingId),
      votes: Object.fromEntries(Object.entries(state.votes).filter(([key]) => !involves(key))),
      current: Object.fromEntries(
        Object.entries(state.current).map(([voterId, key]) => [voterId, key && involves(key) ? null : key]),
      ),
      totalVotes: state.totalVotes - removedVotes,
    },
  }
}
