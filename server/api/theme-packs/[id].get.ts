import { PackIdSchema, type ThemePack } from '#shared/schemas/theme-pack'

/** GET /api/theme-packs/{id} — a built-in pack, or one of your own (someone else's pack is a 404). */
export default defineEventHandler(async (event): Promise<ThemePack> => {
  rateLimit(event, 'packs:get', 60, 60_000)
  const id = parseParam(getRouterParam(event, 'id'), PackIdSchema, 'theme pack id')
  const { user } = await getUserSession(event)
  return (await resolvePack(id, user?.id)) ?? packNotFound()
})
