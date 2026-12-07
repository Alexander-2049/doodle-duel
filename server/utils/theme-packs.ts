import { BUILT_IN_PACKS } from '#shared/i18n/prompts'
import type { ThemePack, ThemePackSummary } from '#shared/schemas/theme-pack'

/** The built-in packs as API objects (English names and prompt ids; screens translate them). */
export function builtInPacks(): ThemePack[] {
  return BUILT_IN_PACKS.map((p) => ({
    id: p.id,
    name: p.name.en,
    prompts: p.prompts.map((x) => x.en),
    builtIn: true,
    updatedAt: null,
  }))
}

export const toSummary = (p: ThemePack): ThemePackSummary => ({
  id: p.id,
  name: p.name,
  builtIn: p.builtIn,
  updatedAt: p.updatedAt,
  count: p.prompts.length,
})

/**
 * A pack a game may use: any built-in pack, or one of `ownerId`'s own packs (only the account that owns the game
 * can play its own packs). Null when there is no such pack for this person.
 */
export async function resolvePack(id: string, ownerId: string | null | undefined): Promise<ThemePack | null> {
  const builtIn = builtInPacks().find((p) => p.id === id)
  if (builtIn) return builtIn
  if (!ownerId) return null
  const own = await (await useRepositories().themePacks()).find(id, ownerId)
  return own ? { ...own, builtIn: false } : null
}

export function packNotFound(): never {
  throw createError({
    statusCode: 404,
    message: 'No such theme pack.',
    data: { code: 'pack_not_found' },
  })
}
