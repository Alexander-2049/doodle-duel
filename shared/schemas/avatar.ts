import { schema as openPeepsSchema } from '@dicebear/open-peeps'
import { z } from 'zod'

type EnumProp = { items?: { enum?: string[] } }
const props = openPeepsSchema.properties as Record<string, EnumProp>
const enumOf = (name: string): [string, ...string[]] => {
  const values = props[name]?.items?.enum
  if (!values?.length) throw new Error(`DiceBear schema has no enum for "${name}"`)
  return values as [string, ...string[]]
}

/** Options of the DiceBear Open Peeps style (CC0 artwork by Pablo Stanley). */
export const AVATAR_HEADS = enumOf('head')
export const AVATAR_ACCESSORIES = enumOf('accessories')
export const AVATAR_FACIAL_HAIR = enumOf('facialHair')
/** Faces are not chosen by the user: the game sets the mood (happy, shocked, …). */
export const AVATAR_FACES = enumOf('face')

export const SKIN_COLORS = ['ffdbb4', 'edb98a', 'd08b5b', 'ae5d29', '694d3d'] as const
export const CLOTHING_COLORS = [
  'e5484d',
  'f2883a',
  'f5c843',
  '3fa66a',
  '2aa7a1',
  '3b6fd8',
  '8a5cd6',
  'e86fae',
] as const
export const BACKGROUND_COLORS = [
  'fde68a',
  'fecaca',
  'bbf7d0',
  'bfdbfe',
  'ddd6fe',
  'fbcfe8',
  'fed7aa',
  'e5e7eb',
] as const

export const AvatarConfigSchema = z.object({
  seed: z.string().min(1).max(32),
  head: z.enum(AVATAR_HEADS).optional(),
  accessories: z.enum(AVATAR_ACCESSORIES).nullable().optional(),
  facialHair: z.enum(AVATAR_FACIAL_HAIR).nullable().optional(),
  skinColor: z.enum(SKIN_COLORS).optional(),
  clothingColor: z.enum(CLOTHING_COLORS).optional(),
  backgroundColor: z.enum(BACKGROUND_COLORS).optional(),
  /** Optional uploaded photo used as the face (step 05). */
  photoId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .nullable()
    .optional(),
})
export type AvatarConfig = z.infer<typeof AvatarConfigSchema>

/** Moods the game can put on an avatar's face. */
export const AVATAR_MOODS = {
  neutral: 'smile',
  happy: 'smileBig',
  ecstatic: 'smileLOL',
  shocked: 'awe',
  scared: 'fear',
  sad: 'tired',
  focused: 'driven',
  sleepy: 'eyesClosed',
  cheeky: 'cheeky',
} as const satisfies Record<string, (typeof AVATAR_FACES)[number]>
export type AvatarMood = keyof typeof AVATAR_MOODS
