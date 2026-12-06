import { z } from 'zod'
import { DrawOpSchema, DrawingViewSchema } from './drawing'
import { ParticipantRoleSchema, PublicParticipantSchema, RoomSettingsSchema, RoomStatusSchema } from './room'

// ---- Client → server -------------------------------------------------------

export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), code: z.string().max(8), as: z.enum(['host', 'participant']) }),
  z.object({ t: z.literal('role'), role: ParticipantRoleSchema }),
  z.object({ t: z.literal('host'), action: z.enum(['start', 'end']) }),
  /** Host moderation of a participant's photo face. */
  z.object({ t: z.literal('moderate'), participantId: z.string().max(64), hidePhoto: z.boolean() }),
  z.object({ t: z.literal('ping'), at: z.number() }),
  /** A drawing edit for the given round (stale rounds are ignored). */
  z.object({ t: z.literal('draw'), round: z.number().int().min(1), op: DrawOpSchema }),
])
export type ClientMessage = z.infer<typeof ClientMessageSchema>

// ---- Server → client -------------------------------------------------------

export const PhaseSchema = z.object({
  status: RoomStatusSchema,
  round: z.number().int(),
  totalRounds: z.number().int(),
  prompt: z.string().nullable(),
  /** Server time (ms) when the phase ends; null in lobby/finished. */
  endsAt: z.number().nullable(),
  durationMs: z.number().nullable(),
  paused: z.boolean(),
})
export type Phase = z.infer<typeof PhaseSchema>

export const SnapshotSchema = z.object({
  code: z.string(),
  settings: RoomSettingsSchema,
  phase: PhaseSchema,
  participants: z.array(PublicParticipantSchema),
  /** Current round's drawings: all of them for the host screen, only your own for a participant. */
  drawings: z.array(DrawingViewSchema),
  /** Who this connection is. */
  you: z.union([
    z.object({ kind: z.literal('host') }),
    z.object({ kind: z.literal('participant'), id: z.string() }),
  ]),
  serverTime: z.number(),
})
export type Snapshot = z.infer<typeof SnapshotSchema>

export const ServerMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('snapshot'), snapshot: SnapshotSchema }),
  z.object({ t: z.literal('participants'), participants: z.array(PublicParticipantSchema) }),
  z.object({ t: z.literal('phase'), phase: PhaseSchema, serverTime: z.number() }),
  z.object({ t: z.literal('pong'), at: z.number(), serverTime: z.number() }),
  /** Drawing edits relayed to host screens, batched every ~40 ms. */
  z.object({
    t: z.literal('draw'),
    round: z.number().int(),
    ops: z.array(z.object({ participantId: z.string(), op: DrawOpSchema })),
  }),
  z.object({ t: z.literal('error'), code: z.string(), message: z.string() }),
])
export type ServerMessage = z.infer<typeof ServerMessageSchema>
