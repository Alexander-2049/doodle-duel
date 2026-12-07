import { PACK_LIMITS, ThemePackInputSchema, type ThemePack } from '#shared/schemas/theme-pack'

/** POST /api/theme-packs — create an own pack (account users, spec AC5.2). 201 + Location. */
export default defineEventHandler(async (event): Promise<ThemePack> => {
  rateLimit(event, 'packs:write', 30, 60_000)
  const { user } = await requireUserSession(event)
  const input = await readBody$(event, ThemePackInputSchema)
  const repo = await useRepositories().themePacks()
  if ((await repo.countByOwner(user.id)) >= PACK_LIMITS.packsPerUser) {
    throw createError({
      statusCode: 409,
      message: `At most ${PACK_LIMITS.packsPerUser} theme packs per account.`,
      data: { code: 'too_many_packs' },
    })
  }
  const pack = await repo.create(user.id, input)
  setResponseStatus(event, 201)
  setResponseHeader(event, 'Location', `/api/theme-packs/${pack.id}`)
  return { ...pack, builtIn: false }
})
