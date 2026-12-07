import { z } from 'zod'
import { AvatarConfigSchema } from './avatar'
import { StrokeSchema } from './drawing'
import { GameModeSchema, ROOM_CODE_REGEX, RoomStatusSchema } from './room'

/**
 * One finished or running game. Room codes are reused after a game ends, so a game is identified by its code
 * plus its creation time (base 36): `K7Q2M-mk3x9a1b`.
 */
export const GAME_ID_REGEX = new RegExp(`^${ROOM_CODE_REGEX.source.slice(1, -1)}-[0-9a-z]{6,10}$`)
export const GameIdSchema = z.string().regex(GAME_ID_REGEX, 'Unknown game')

export const toGameId = (code: string, createdAt: number) => `${code}-${createdAt.toString(36)}`
export function fromGameId(id: string): { code: string; createdAt: number } {
  const [code, created] = id.split('-') as [string, string]
  return { code, createdAt: parseInt(created, 36) }
}

export const GalleryPlayerSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  avatar: AvatarConfigSchema,
  score: z.number().int(),
})

export const GalleryRoundSchema = z.object({ round: z.number().int(), prompt: z.string() })

/** Aggregated numbers for one game (MongoDB aggregation pipelines over drawings and votes). */
export const GameStatsSchema = z.object({
  drawings: z.number().int(),
  votes: z.number().int(),
  strokes: z.number().int(),
  perRound: z.array(
    z.object({ round: z.number().int(), drawings: z.number().int(), votes: z.number().int() }),
  ),
  perPlayer: z.array(
    z.object({
      participantId: z.string(),
      drawings: z.number().int(),
      wins: z.number().int(),
      /** Duels this player judged. */
      judged: z.number().int(),
    }),
  ),
  /** The duel with the most votes where both sides got almost the same number. */
  closestDuel: z
    .object({
      round: z.number().int(),
      a: z.string(),
      b: z.string(),
      votesA: z.number().int(),
      votesB: z.number().int(),
    })
    .nullable(),
})
export type GameStats = z.infer<typeof GameStatsSchema>

/** A telephone chain in the gallery (finished games only); drawings come from /drawings with round = step. */
export const GalleryChainSchema = z.object({
  id: z.number().int(),
  prompt: z.string(),
  entries: z.array(
    z.object({
      step: z.number().int(),
      kind: z.enum(['draw', 'guess']),
      authorId: z.string(),
      text: z.string().nullable(),
      likes: z.number().int(),
    }),
  ),
})
export type GalleryChain = z.infer<typeof GalleryChainSchema>

export const GameSchema = z.object({
  mode: GameModeSchema.default('duel'),
  /** Telephone games, once finished: the chains in order. */
  chains: z.array(GalleryChainSchema).default([]),
  id: GameIdSchema,
  code: z.string(),
  createdAt: z.number(),
  status: RoomStatusSchema,
  /** Only rounds that are over: a running round would reveal who drew what before the votes. */
  rounds: z.array(GalleryRoundSchema),
  players: z.array(GalleryPlayerSchema),
  isHost: z.boolean(),
  stats: GameStatsSchema,
})
export type Game = z.infer<typeof GameSchema>

export const GalleryDrawingSchema = z.object({
  round: z.number().int(),
  participantId: z.string(),
  strokes: z.array(StrokeSchema),
  wins: z.number().int(),
  /** Only the host gets hidden drawings (to show them again); everyone else never receives them. */
  hidden: z.boolean(),
})
export type GalleryDrawing = z.infer<typeof GalleryDrawingSchema>

export const GalleryQuerySchema = z.object({
  round: z.coerce.number().int().min(1).max(20).optional(),
  author: z.string().max(64).optional(),
})

export const ModerateDrawingSchema = z.object({ hidden: z.boolean() })

/** GET /api/stats: whole-site numbers for the last 30 days (everything older expires). */
export const SiteStatsSchema = z.object({
  games: z.number().int(),
  finishedGames: z.number().int(),
  drawings: z.number().int(),
  votes: z.number().int(),
  players: z.number().int(),
  perDay: z.array(z.object({ day: z.string(), drawings: z.number().int(), votes: z.number().int() })),
  topPrompts: z.array(z.object({ prompt: z.string(), games: z.number().int() })),
})
export type SiteStats = z.infer<typeof SiteStatsSchema>
