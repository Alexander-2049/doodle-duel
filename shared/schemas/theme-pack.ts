import { z } from 'zod'

/** Theme packs (spec J5): built-in packs for everyone, own packs for account users. */

export const PACK_LIMITS = { prompts: { min: 3, max: 100 }, packsPerUser: 50 } as const

const clean = (v: string) =>
  v
    .normalize('NFC')
    .replace(/\p{C}/gu, '') // control/format characters
    .replace(/\s+/g, ' ')
    .trim()

export const PackPromptSchema = z
  .string()
  .transform(clean)
  .pipe(z.string().min(2, 'At least 2 characters').max(60, 'At most 60 characters'))

export const PackNameSchema = z
  .string()
  .transform(clean)
  .pipe(z.string().min(2, 'At least 2 characters').max(40, 'At most 40 characters'))

/** Body of POST /api/theme-packs and PUT /api/theme-packs/{id}. The order of `prompts` is kept. */
export const ThemePackInputSchema = z.object({
  name: PackNameSchema,
  prompts: z
    .array(PackPromptSchema)
    .min(PACK_LIMITS.prompts.min, `At least ${PACK_LIMITS.prompts.min} prompts`)
    .max(PACK_LIMITS.prompts.max, `At most ${PACK_LIMITS.prompts.max} prompts`)
    .refine(
      (ps) => new Set(ps.map((p) => p.toLocaleLowerCase())).size === ps.length,
      'Every prompt only once',
    ),
})
export type ThemePackInput = z.input<typeof ThemePackInputSchema>

/** Built-in ids are words; own packs have MongoDB ids. */
export const PackIdSchema = z.string().regex(/^([a-z]{2,20}|[0-9a-f]{24})$/, 'Unknown theme pack')

export const ThemePackSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Built-in packs: English ids (each screen translates them). Own packs: as written. */
  prompts: z.array(z.string()),
  builtIn: z.boolean(),
  updatedAt: z.number().nullable(),
})
export type ThemePack = z.infer<typeof ThemePackSchema>

/** GET /api/theme-packs: the list without the prompts. */
export const ThemePackSummarySchema = ThemePackSchema.omit({ prompts: true }).extend({
  count: z.number().int(),
})
export type ThemePackSummary = z.infer<typeof ThemePackSummarySchema>
