import { z } from 'zod'
import { AvatarConfigSchema } from './avatar'
import { PackIdSchema } from './theme-pack'

export const ROOM_CODE_REGEX = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{5}$/

export const RoomCodeSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
  .pipe(z.string().regex(ROOM_CODE_REGEX, 'Room codes have 5 characters'))

export const ParticipantRoleSchema = z.enum(['player', 'voter', 'spectator'])
export type ParticipantRole = z.infer<typeof ParticipantRoleSchema>

/** Duel uses drawing → voting → results; telephone uses drawing ↔ guessing → reveal (ADR-0011). */
export const RoomStatusSchema = z.enum([
  'lobby',
  'drawing',
  'voting',
  'results',
  'guessing',
  'reveal',
  'finished',
])
export type RoomStatus = z.infer<typeof RoomStatusSchema>

/** Game modes (ADR-0011): duel = same prompt + anonymous pair voting; telephone = draw ↔ guess chains. */
export const GameModeSchema = z.enum(['duel', 'telephone'])
export type GameModeId = z.infer<typeof GameModeSchema>

export const RoomSettingsSchema = z.object({
  mode: GameModeSchema.default('duel'),
  /** Theme pack the prompts come from (spec J5): a built-in id or an own pack of the game's account. */
  packId: PackIdSchema.default('classic'),
  drawSec: z.number().int().min(20).max(180).default(60),
  voteSec: z.number().int().min(10).max(60).default(20),
  resultsSec: z.number().int().min(5).max(30).default(10),
  rounds: z.number().int().min(1).max(20).default(5),
  /** Telephone: seconds to write a guess. */
  guessSec: z.number().int().min(10).max(90).default(30),
})
export type RoomSettings = z.infer<typeof RoomSettingsSchema>

export const NicknameSchema = z
  .string()
  .transform((v) =>
    v
      .normalize('NFC')
      .replace(/\p{C}/gu, '') // control/format characters
      .replace(/\s+/g, ' ')
      .trim(),
  )
  .pipe(z.string().min(2, 'At least 2 characters').max(16, 'At most 16 characters'))

/** POST /api/rooms */
export const CreateRoomRequestSchema = z.object({
  settings: RoomSettingsSchema.partial().optional(),
})
export const CreateRoomResponseSchema = z.object({ code: z.string() })
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>

/** POST /api/rooms/{code}/join */
export const JoinRoomRequestSchema = z.object({
  nickname: NicknameSchema,
  role: ParticipantRoleSchema.default('player'),
  avatar: AvatarConfigSchema,
})
export type JoinRoomRequest = z.input<typeof JoinRoomRequestSchema>

/** A participant as every client sees it (no secrets). */
export const PublicParticipantSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  role: ParticipantRoleSchema,
  avatar: AvatarConfigSchema,
  /** The participant uploaded a photo face (it may be hidden by the host). */
  hasPhoto: z.boolean(),
  photoHidden: z.boolean(),
  connected: z.boolean(),
  score: z.number().int(),
  joinedAt: z.number(),
})
export type PublicParticipant = z.infer<typeof PublicParticipantSchema>

/** GET /api/rooms/{code} */
export const PublicRoomSchema = z.object({
  code: z.string(),
  status: RoomStatusSchema,
  settings: RoomSettingsSchema,
  participantCount: z.number().int(),
  createdAt: z.number(),
})
export type PublicRoom = z.infer<typeof PublicRoomSchema>
