import { PackIdSchema, ThemePackInputSchema, type ThemePack } from '#shared/schemas/theme-pack'

/**
 * PUT /api/theme-packs/{id} — replace the name and the prompts of an own pack. Adding, removing and reordering
 * prompts are all one PUT of the new list. Games that already started keep their copy of the prompts.
 */
export default defineEventHandler(async (event): Promise<ThemePack> => {
  rateLimit(event, 'packs:write', 30, 60_000)
  const id = parseParam(getRouterParam(event, 'id'), PackIdSchema, 'theme pack id')
  const { user } = await requireUserSession(event)
  const input = await readBody$(event, ThemePackInputSchema)
  const pack = await (await useRepositories().themePacks()).update(id, user.id, input)
  return pack ? { ...pack, builtIn: false } : packNotFound()
})
