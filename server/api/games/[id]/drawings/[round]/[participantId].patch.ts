import { z } from 'zod'
import { ModerateDrawingSchema } from '#shared/schemas/gallery'
import { setDrawingHidden } from '../../../../../domain/room'

/**
 * PATCH /api/games/{id}/drawings/{round}/{participantId} {hidden} — host moderation: hide or show a drawing,
 * live on the projector during the game and in the gallery afterwards.
 */
export default defineEventHandler(async (event): Promise<{ hidden: boolean }> => {
  rateLimit(event, 'games:moderate', 60, 60_000)
  const { state, isHost, game } = await loadGame(event)
  if (!isHost)
    throw createError({ statusCode: 403, message: 'Only the host can do that.', data: { code: 'not_host' } })
  const round = parseParam(getRouterParam(event, 'round'), z.coerce.number().int().min(1).max(20), 'round')
  const participantId = parseParam(
    getRouterParam(event, 'participantId'),
    z.string().min(1).max(64),
    'participant',
  )
  const { hidden } = await readBody$(event, ModerateDrawingSchema)
  if (!state.participants.some((p) => p.id === participantId))
    throw createError({
      statusCode: 404,
      message: 'No such participant.',
      data: { code: 'participant_not_found' },
    })

  const live = await useRoomManager()
    .hideDrawing(game.roomCode, game.roomCreatedAt, round, participantId, hidden)
    .catch(toHttpError)
  if (!live) {
    // Finished game, no longer in memory: update MongoDB directly.
    const r = setDrawingHidden(state, round, participantId, hidden)
    if (!r.ok)
      throw createError({
        statusCode: 404,
        message: 'This round has not been played yet.',
        data: { code: 'no_such_round' },
      })
    const repos = useRepositories()
    await (
      await repos.rooms()
    ).setDrawingHidden(game.roomCode, game.roomCreatedAt, `${round}:${participantId}`, hidden)
    await (await repos.drawings()).setHidden(game, round, participantId, hidden)
  }
  return { hidden }
})
