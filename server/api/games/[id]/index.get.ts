import type { Game } from '#shared/schemas/gallery'
import { toPublicParticipant } from '../../../domain/room'

/**
 * GET /api/games/{id} — a game for the gallery: finished rounds with their prompts, the players and
 * aggregated statistics. Public: whoever has the link may look (spec J4).
 */
export default defineEventHandler(async (event): Promise<Game> => {
  rateLimit(event, 'games:get', 60, 60_000)
  const { id, state, isHost, game } = await loadGame(event)
  const max = finishedRounds(state)
  return {
    id,
    code: state.code,
    createdAt: state.createdAt,
    status: state.status,
    rounds: state.usedPrompts.slice(0, max).map((prompt, i) => ({ round: i + 1, prompt })),
    players: state.participants.map((p) => {
      const pub = toPublicParticipant(p)
      return { id: pub.id, nickname: pub.nickname, avatar: pub.avatar, score: pub.score }
    }),
    isHost,
    stats: await gameStats(state, game),
  }
})
