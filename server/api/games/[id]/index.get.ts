import type { Game } from '#shared/schemas/gallery'
import { toPublicParticipant } from '../../../domain/room'
import { likeKey } from '../../../domain/telephone'

/**
 * GET /api/games/{id} — a game for the gallery: finished rounds with their prompts, the players and
 * aggregated statistics. Public: whoever has the link may look (spec J4).
 */
export default defineEventHandler(async (event): Promise<Game> => {
  rateLimit(event, 'games:get', 60, 60_000)
  const { id, state, isHost, game } = await loadGame(event)
  const max = finishedRounds(state)
  const t = state.telephone
  return {
    mode: state.settings.mode ?? 'duel',
    chains:
      t && state.status === 'finished'
        ? t.chains.map((c) => ({
            id: c.id,
            prompt: c.prompt,
            entries: c.entries.map((e) => ({
              step: e.step,
              kind: e.kind,
              authorId: e.authorId,
              text: e.text,
              likes: t.likes[likeKey(c.id, e.step)]?.length ?? 0,
            })),
          }))
        : [],
    id,
    code: state.code,
    createdAt: state.createdAt,
    status: state.status,
    // Telephone steps have no shared prompt (each chain has its own).
    rounds: t ? [] : state.usedPrompts.slice(0, max).map((prompt, i) => ({ round: i + 1, prompt })),
    players: state.participants.map((p) => {
      const pub = toPublicParticipant(p)
      return { id: pub.id, nickname: pub.nickname, avatar: pub.avatar, score: pub.score }
    }),
    isHost,
    stats: await gameStats(state, game),
  }
})
