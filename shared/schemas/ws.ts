import { z } from 'zod'
import { PackIdSchema } from './theme-pack'
import { DrawOpSchema, DrawingViewSchema } from './drawing'
import { ChainViewSchema, DuelSchema, RoundResultsSchema, TaskSchema, VoteProgressSchema } from './game'
import {
  GameModeSchema,
  ParticipantRoleSchema,
  PublicParticipantSchema,
  RoomSettingsSchema,
  RoomStatusSchema,
} from './room'

// ---- Client → server -------------------------------------------------------

export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), code: z.string().max(8), as: z.enum(['host', 'participant']) }),
  z.object({ t: z.literal('role'), role: ParticipantRoleSchema }),
  z.object({ t: z.literal('host'), action: z.enum(['start', 'pause', 'resume', 'skip', 'end']) }),
  /** Host moderation of a participant's photo face. */
  z.object({ t: z.literal('moderate'), participantId: z.string().max(64), hidePhoto: z.boolean() }),
  /** `rtt`: the client's smoothed round-trip time, reported for the host HUD. */
  z.object({ t: z.literal('ping'), at: z.number(), rtt: z.number().min(0).max(60_000).nullish() }),
  /** A drawing edit for the given round (stale rounds are ignored). */
  z.object({ t: z.literal('draw'), round: z.number().int().min(1), op: DrawOpSchema }),
  /** The voter's pick in their current duel. */
  z.object({ t: z.literal('vote'), pairKey: z.string().max(64), pick: z.string().max(32) }),
  /** Host, in the lobby only: choose the theme pack. */
  z.object({ t: z.literal('pack'), packId: PackIdSchema }),
  /** Host, in the lobby only: choose the game mode. */
  z.object({ t: z.literal('mode'), mode: GameModeSchema }),
  /** Telephone: the player's guess for the running guess step (may be sent again to change it). */
  z.object({ t: z.literal('guess'), step: z.number().int().min(1), text: z.string().max(200) }),
  /** Telephone reveal: like an entry of a chain. */
  z.object({ t: z.literal('like'), chain: z.number().int().min(0), step: z.number().int().min(0) }),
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
  /** While paused: how much of the phase is left. */
  pausedRemainingMs: z.number().nullable().default(null),
  /** Participants whose drawing of this round the host hid (moderation). */
  hidden: z.array(z.string().max(64)).max(200).default([]),
})
export type Phase = z.infer<typeof PhaseSchema>

/** Tech HUD (spec J6): live numbers for the projector, once per second. */
export const HudSchema = z.object({
  online: z.number().int(),
  connections: z.number().int(),
  wsInPerSec: z.number().int(),
  wsOutPerSec: z.number().int(),
  dbWritesPerSec: z.number().int(),
  /** Average client round-trip time (ms) of this room's connections, null before the first report. */
  avgRttMs: z.number().int().nullable(),
  phase: RoomStatusSchema,
  /** Process-wide: active rooms, resident memory, uptime. */
  rooms: z.number().int(),
  memoryMb: z.number().int(),
  uptimeSec: z.number().int(),
})
export type Hud = z.infer<typeof HudSchema>

export const SnapshotSchema = z.object({
  code: z.string(),
  /** Gallery link of this game (`/g/{gameId}`). */
  gameId: z.string(),
  settings: RoomSettingsSchema,
  phase: PhaseSchema,
  participants: z.array(PublicParticipantSchema),
  /** Current round's drawings: all of them for the host screen, only your own for a participant. */
  drawings: z.array(DrawingViewSchema),
  /** Voting phase: this participant's current duel (null when there is none for them). */
  duel: DuelSchema.nullable(),
  /** Voting phase: how many votes are in (host screens). */
  votes: VoteProgressSchema.nullable(),
  /** Results of the last round (results phase and the final screen). */
  results: RoundResultsSchema.nullable(),
  /** Telephone: this participant's task in the running step. */
  task: TaskSchema.nullable().default(null),
  /** Telephone reveal: the chain on screen. */
  chain: ChainViewSchema.nullable().default(null),
  /** Telephone: who has sent their guess in the running step. */
  submitted: z.array(z.string()).default([]),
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
  /** The next duel for this voter; null = nothing left to judge in this round. */
  z.object({ t: z.literal('duel'), round: z.number().int(), duel: DuelSchema.nullable() }),
  z.object({ t: z.literal('votes'), round: z.number().int(), progress: VoteProgressSchema }),
  z.object({ t: z.literal('results'), results: RoundResultsSchema }),
  z.object({ t: z.literal('settings'), settings: RoomSettingsSchema }),
  z.object({ t: z.literal('task'), task: TaskSchema.nullable() }),
  z.object({ t: z.literal('chain'), chain: ChainViewSchema.nullable() }),
  z.object({ t: z.literal('submitted'), step: z.number().int(), ids: z.array(z.string()) }),
  z.object({ t: z.literal('hud'), hud: HudSchema }),
  z.object({ t: z.literal('error'), code: z.string(), message: z.string() }),
])
export type ServerMessage = z.infer<typeof ServerMessageSchema>
