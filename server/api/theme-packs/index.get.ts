import type { ThemePackSummary } from '#shared/schemas/theme-pack'

/** GET /api/theme-packs — the built-in packs for everyone, plus your own packs when signed in (spec J5). */
export default defineEventHandler(async (event): Promise<ThemePackSummary[]> => {
  rateLimit(event, 'packs:list', 60, 60_000)
  const { user } = await getUserSession(event)
  const own = user ? await (await useRepositories().themePacks()).listByOwner(user.id) : []
  return [...builtInPacks().map(toSummary), ...own.map((p) => ({ ...p, builtIn: false }))]
})
