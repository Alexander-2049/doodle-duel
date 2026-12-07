import type { H3Event } from 'h3'
import { fromGameId, GameIdSchema, type GameStats } from '#shared/schemas/gallery'
import type { RoomState } from '../domain/room'

/** Rounds whose drawings may be shown: a running round would reveal the authors before the votes. */
export function finishedRounds(state: RoomState): number {
  // Telephone: every step's drawing belongs to a chain that is revealed only at the end (ADR-0011).
  if (state.telephone) return state.status === 'finished' ? state.round : 0
  if (state.status === 'finished' || state.status === 'results') return state.round
  return Math.max(0, state.round - 1)
}

/** Loads a game by its gallery id; 404 when it never existed or expired. */
export async function loadGame(event: H3Event) {
  const id = parseParam(getRouterParam(event, 'id'), GameIdSchema, 'game id')
  const { code, createdAt } = fromGameId(id)
  const state = await (await useRepositories().rooms()).findGame(code, createdAt)
  if (!state)
    throw createError({
      statusCode: 404,
      message: 'This game does not exist or has expired.',
      data: { code: 'game_not_found' },
    })
  const hostToken = getCookie(event, hostCookieName(code))
  const isHost = !!hostToken && hashToken(hostToken) === state.hostTokenHash
  return { id, state, isHost, game: { roomCode: code, roomCreatedAt: createdAt } }
}

/** Per-game statistics from two aggregation pipelines (drawings and votes). Hidden drawings do not count. */
export async function gameStats(state: RoomState, game: { roomCode: string; roomCreatedAt: number }) {
  const max = finishedRounds(state)
  const repos = useRepositories()
  const [d, v] = await Promise.all([
    (await repos.drawings()).aggregateGame(game, max),
    (await repos.votes()).aggregateGame(game, max, state.hiddenDrawings ?? []),
  ])
  const votesByRound = new Map(v.perRound.map((r) => [r.round, r.votes]))
  const judged = new Map(v.perVoter.map((x) => [x.voterId, x.judged]))
  const drawn = new Map(d.perPlayer.map((x) => [x.participantId, x]))
  const ids = new Set([...drawn.keys(), ...judged.keys()])
  const closest = v.closest
  const [a, b] = closest ? (closest.pairKey.split('~') as [string, string]) : ['', '']
  const votesOf = (id: string) => closest?.split.find((s) => s.winnerId === id)?.votes ?? 0
  const stats: GameStats = {
    drawings: d.drawings,
    strokes: d.strokes,
    votes: v.perRound.reduce((n, r) => n + r.votes, 0),
    perRound: Array.from({ length: max }, (_, i) => ({
      round: i + 1,
      drawings: d.perRound.find((r) => r.round === i + 1)?.drawings ?? 0,
      votes: votesByRound.get(i + 1) ?? 0,
    })),
    perPlayer: [...ids]
      .map((id) => ({
        participantId: id,
        drawings: drawn.get(id)?.drawings ?? 0,
        wins: drawn.get(id)?.wins ?? 0,
        judged: judged.get(id) ?? 0,
      }))
      .sort(
        (x, y) => y.wins - x.wins || y.judged - x.judged || x.participantId.localeCompare(y.participantId),
      ),
    closestDuel: closest ? { round: closest.round, a, b, votesA: votesOf(a), votesB: votesOf(b) } : null,
  }
  return stats
}
