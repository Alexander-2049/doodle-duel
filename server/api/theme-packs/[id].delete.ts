import { PackIdSchema } from '#shared/schemas/theme-pack'

/** DELETE /api/theme-packs/{id} — delete an own pack (built-in packs cannot be deleted). 204. */
export default defineEventHandler(async (event) => {
  rateLimit(event, 'packs:write', 30, 60_000)
  const id = parseParam(getRouterParam(event, 'id'), PackIdSchema, 'theme pack id')
  const { user } = await requireUserSession(event)
  if (!(await (await useRepositories().themePacks()).delete(id, user.id))) packNotFound()
  setResponseStatus(event, 204)
  return null
})
