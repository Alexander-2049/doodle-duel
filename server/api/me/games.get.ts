import { toGameId } from '#shared/schemas/gallery'
import type { MyGame } from '#shared/schemas/account'

/** GET /api/me/games — the games this account hosted, with basic numbers (spec AC4.2). */
export default defineEventHandler(async (event): Promise<MyGame[]> => {
  rateLimit(event, 'me:games', 60, 60_000)
  const { user } = await requireUserSession(event)
  const games = await (await useRepositories().rooms()).findByOwner(user.id)
  return games.map((g) => ({ ...g, id: toGameId(g.code, g.createdAt) }))
})
