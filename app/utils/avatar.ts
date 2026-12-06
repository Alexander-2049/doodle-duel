import { createAvatar } from '@dicebear/core'
import * as openPeeps from '@dicebear/open-peeps'
import {
  AVATAR_ACCESSORIES,
  AVATAR_FACIAL_HAIR,
  AVATAR_HEADS,
  AVATAR_MOODS,
  BACKGROUND_COLORS,
  CLOTHING_COLORS,
  SKIN_COLORS,
  type AvatarConfig,
  type AvatarMood,
} from '#shared/schemas/avatar'

const pick = <T>(list: readonly T[], rng: () => number): T =>
  list[Math.floor(rng() * list.length) % list.length] as T

/** A complete random avatar (every option explicit, so it looks the same everywhere). */
export function randomAvatar(rng: () => number = Math.random): AvatarConfig {
  return {
    seed: Math.floor(rng() * 1e9).toString(36),
    head: pick(AVATAR_HEADS, rng),
    accessories: rng() < 0.25 ? pick(AVATAR_ACCESSORIES, rng) : null,
    facialHair: rng() < 0.2 ? pick(AVATAR_FACIAL_HAIR, rng) : null,
    skinColor: pick(SKIN_COLORS, rng),
    clothingColor: pick(CLOTHING_COLORS, rng),
    backgroundColor: pick(BACKGROUND_COLORS, rng),
  }
}

const cache = new Map<string, string>()

/** Renders an Open Peeps SVG (DiceBear, CC0 artwork by Pablo Stanley) with the face set by the mood. */
export function renderAvatarSvg(config: AvatarConfig, mood: AvatarMood = 'neutral'): string {
  const key = `${JSON.stringify(config)}|${mood}`
  const hit = cache.get(key)
  if (hit) return hit
  const svg = createAvatar(openPeeps, {
    seed: config.seed,
    head: config.head ? [config.head as never] : undefined,
    accessories: config.accessories ? [config.accessories as never] : undefined,
    accessoriesProbability: config.accessories ? 100 : 0,
    facialHair: config.facialHair ? [config.facialHair as never] : undefined,
    facialHairProbability: config.facialHair ? 100 : 0,
    skinColor: config.skinColor ? [config.skinColor] : undefined,
    clothingColor: config.clothingColor ? [config.clothingColor] : undefined,
    backgroundColor: config.backgroundColor ? [config.backgroundColor] : undefined,
    face: [AVATAR_MOODS[mood] as never],
    maskProbability: 0,
  }).toString()
  if (cache.size > 500) cache.clear()
  cache.set(key, svg)
  return svg
}
