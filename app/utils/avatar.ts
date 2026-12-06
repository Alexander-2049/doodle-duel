import { createAvatar } from '@dicebear/core'
import * as openPeeps from '@dicebear/open-peeps'
import { hashString } from './seed'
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

/** Deterministic RNG (mulberry32) seeded from a string. */
function seededRng(seed: string): () => number {
  let a = hashString(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Fills the options a config leaves out (e.g. bots or old clients send only a seed) with values derived from the
 * seed, so a partial avatar still gets hair, skin and colours, and looks the same on every screen.
 * `null` means "explicitly none" and is kept.
 */
export function completeAvatar(config: AvatarConfig): AvatarConfig {
  const fill = randomAvatar(seededRng(config.seed))
  return {
    ...config,
    head: config.head ?? fill.head,
    accessories: config.accessories === undefined ? fill.accessories : config.accessories,
    facialHair: config.facialHair === undefined ? fill.facialHair : config.facialHair,
    skinColor: config.skinColor ?? fill.skinColor,
    clothingColor: config.clothingColor ?? fill.clothingColor,
    backgroundColor: config.backgroundColor ?? fill.backgroundColor,
  }
}

const cache = new Map<string, string>()

/**
 * Where the face sits in the Open Peeps 704×704 artwork (measured for every head shape, see changes/05).
 * The drawn face group is emptied and the photo is clipped to this ellipse; facial hair and accessories
 * (glasses, eye patch…) are drawn later in the SVG, so they stay on top of the photo.
 */
export const PHOTO_FACE_ELLIPSE = { cx: 440, cy: 378, rx: 110, ry: 122 } as const
const FACE_GROUP = /<g transform="translate\(315 248\)">.*?<\/g>/

export function photoUrl(photoId: string): string {
  return `/api/avatars/photos/${photoId}`
}

function withPhotoFace(svg: string, photoId: string): string {
  const { cx, cy, rx, ry } = PHOTO_FACE_ELLIPSE
  const clipId = `dd-face-${photoId}`
  const face =
    `<g transform="translate(315 248)"></g>` +
    `<defs><clipPath id="${clipId}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath></defs>` +
    `<image href="${photoUrl(photoId)}" x="${cx - rx}" y="${cy - ry}" width="${rx * 2}" height="${ry * 2}" ` +
    `preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/>` +
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#000" stroke-width="9"/>`
  return svg.replace(FACE_GROUP, face)
}

/** Renders an Open Peeps SVG (DiceBear, CC0 artwork by Pablo Stanley) with the face set by the mood. */
export function renderAvatarSvg(partial: AvatarConfig, mood: AvatarMood = 'neutral'): string {
  const config = completeAvatar(partial)
  const key = `${JSON.stringify(config)}|${mood}`
  const hit = cache.get(key)
  if (hit) return hit
  const raw = createAvatar(openPeeps, {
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
  const svg = config.photoId ? withPhotoFace(raw, config.photoId) : raw
  if (cache.size > 500) cache.clear()
  cache.set(key, svg)
  return svg
}
