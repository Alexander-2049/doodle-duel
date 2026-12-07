import { BUILT_IN_PACKS } from '#shared/i18n/prompts'

/** The "Classic" pack, used when the host has not chosen another one (English text = id; see shared/i18n). */
export const DEFAULT_PROMPTS: readonly string[] = BUILT_IN_PACKS[0].prompts.map((p) => p.en)

/** The prompts of a built-in pack (English ids), or null for an unknown id. */
export function builtInPrompts(id: string): string[] | null {
  return BUILT_IN_PACKS.find((p) => p.id === id)?.prompts.map((p) => p.en) ?? null
}
/** Picks an unused prompt; when all are used, starts over. `rng` returns [0, 1). */
export function pickPrompt(
  rng: () => number,
  used: readonly string[],
  pool: readonly string[] | undefined = DEFAULT_PROMPTS,
): string {
  pool = pool?.length ? pool : DEFAULT_PROMPTS
  const fresh = pool.filter((p) => !used.includes(p))
  const source = fresh.length > 0 ? fresh : pool
  const index = Math.min(Math.floor(rng() * source.length), source.length - 1)
  const prompt = source[index]
  if (prompt === undefined) throw new Error('Prompt pool is empty')
  return prompt
}
