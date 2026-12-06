import { GalleryQuerySchema, type GalleryDrawing } from '#shared/schemas/gallery'
import { isDrawingHidden } from '../../../domain/room'

/**
 * GET /api/games/{id}/drawings?round=&author= — the strokes of finished rounds, for replay in the gallery.
 * Hidden drawings are sent to the host only (so they can be shown again).
 */
export default defineEventHandler(async (event): Promise<GalleryDrawing[]> => {
  rateLimit(event, 'games:drawings', 60, 60_000)
  const { state, isHost, game } = await loadGame(event)
  const query = GalleryQuerySchema.safeParse(getQuery(event))
  if (!query.success)
    throw createError({ statusCode: 400, message: 'Invalid filter.', data: { code: 'bad_query' } })
  const docs = await (
    await useRepositories().drawings()
  ).findGallery(game, {
    maxRound: finishedRounds(state),
    round: query.data.round,
    participantId: query.data.author,
    includeHidden: isHost,
  })
  // The room's list is the source of truth (the flag on a drawing is written right after it).
  return docs
    .map((d) => ({ ...d, hidden: isDrawingHidden(state, d.round, d.participantId) }))
    .filter((d) => isHost || !d.hidden)
})
