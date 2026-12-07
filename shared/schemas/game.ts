import { z } from 'zod'
import { StrokeSchema } from './drawing'

/** Points for each duel a drawing wins (spec §3.6). */
export const POINTS_PER_WIN = 100

/** A drawing in a duel is anonymous: only an opaque per-round id, never the author. */
export const DuelSideSchema = z.object({ drawingId: z.string(), strokes: z.array(StrokeSchema) })
export const DuelSchema = z.object({
  pairKey: z.string(),
  left: DuelSideSchema,
  right: DuelSideSchema,
})
export type Duel = z.infer<typeof DuelSchema>

export const LeaderRowSchema = z.object({
  participantId: z.string(),
  score: z.number().int(),
  delta: z.number().int(),
  rank: z.number().int(),
  prevRank: z.number().int().nullable(),
})
export type LeaderRow = z.infer<typeof LeaderRowSchema>

export const RoundWinnerSchema = z.object({
  participantId: z.string(),
  wins: z.number().int(),
  losses: z.number().int(),
  strokes: z.array(StrokeSchema),
})
export type RoundWinner = z.infer<typeof RoundWinnerSchema>

/** Rare events detected at the end of a round; each has its own choreography on the host screen (spec §5). */
export const RareEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('leader_dethroned'), from: z.string(), to: z.string() }),
  z.object({ type: z.literal('tie_for_first'), ids: z.array(z.string()) }),
  z.object({ type: z.literal('comeback'), participantId: z.string(), from: z.number(), to: z.number() }),
  z.object({ type: z.literal('flawless'), participantId: z.string() }),
  z.object({ type: z.literal('unanimous'), participantId: z.string() }),
  z.object({ type: z.literal('just_in_time'), participantId: z.string() }),
  z.object({ type: z.literal('no_contest') }),
])
export type RareEvent = z.infer<typeof RareEventSchema>

export const RoundResultsSchema = z.object({
  round: z.number().int(),
  isFinal: z.boolean(),
  totalVotes: z.number().int(),
  leaderboard: z.array(LeaderRowSchema),
  /** The best drawings of the round (up to 3), with their strokes for the podium. */
  top: z.array(RoundWinnerSchema),
  events: z.array(RareEventSchema),
})
export type RoundResults = z.infer<typeof RoundResultsSchema>

// ---- Telephone (ADR-0011) -----------------------------------------------------

/** What one player is asked to do in the running telephone step. */
export const TaskSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('draw'), step: z.number().int(), chain: z.number().int(), prompt: z.string() }),
  z.object({
    kind: z.literal('guess'),
    step: z.number().int(),
    chain: z.number().int(),
    /** The drawing to guess (empty when nothing was drawn). */
    strokes: z.array(StrokeSchema),
    /** The guess this player already sent (they may change it until the step ends). */
    guess: z.string().nullable(),
  }),
])
export type Task = z.infer<typeof TaskSchema>

export const ChainEntryViewSchema = z.object({
  step: z.number().int(),
  kind: z.enum(['draw', 'guess']),
  authorId: z.string(),
  text: z.string().nullable(),
  blank: z.boolean(),
  strokes: z.array(StrokeSchema),
  likes: z.number().int(),
  /** This connection already liked it. */
  youLiked: z.boolean(),
})
export type ChainEntryView = z.infer<typeof ChainEntryViewSchema>

/** The chain being revealed, up to the entry on screen (`shown`; 0 = only the prompt). */
export const ChainViewSchema = z.object({
  chain: z.number().int(),
  chains: z.number().int(),
  steps: z.number().int(),
  shown: z.number().int(),
  prompt: z.string(),
  /** Who started the chain (the prompt was theirs, secretly). */
  ownerId: z.string(),
  entries: z.array(ChainEntryViewSchema),
})
export type ChainView = z.infer<typeof ChainViewSchema>

export const VoteProgressSchema = z.object({ votes: z.number().int(), voters: z.number().int() })
