import { BUILT_IN_PROMPTS } from '#shared/i18n/prompts'

/** Built-in theme pack used when the host has not chosen another one (English text = id; see shared/i18n). */
export const DEFAULT_PROMPTS: readonly string[] = BUILT_IN_PROMPTS.map((p) => p.en)
/** Picks an unused prompt; when all are used, starts over. `rng` returns [0, 1). */
export function pickPrompt(
  rng: () => number,
  used: readonly string[],
  pool: readonly string[] = DEFAULT_PROMPTS,
): string {
  const fresh = pool.filter((p) => !used.includes(p))
  const source = fresh.length > 0 ? fresh : pool
  const index = Math.min(Math.floor(rng() * source.length), source.length - 1)
  const prompt = source[index]
  if (prompt === undefined) throw new Error('Prompt pool is empty')
  return prompt
}
