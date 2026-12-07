import type { Peer } from 'crossws'
import type { RoomState } from '../../domain/room'
import type { DrawingBoard } from '../drawing-board'
import type { ServerMessage, Snapshot } from '#shared/schemas/ws'
import type { DrawingsRepository } from '../../repositories/drawings'
import type { VotesRepository } from '../../repositories/votes'

/**
 * Pluggable game modes (ADR-0011). The RoomManager owns what every mode shares: rooms, sockets, participants and
 * roles, the phase timer, pause/resume/skip/end, the drawing board of the current round, moderation and the HUD.
 * A GameMode owns the rules: which phase follows which, what each participant is asked to do, and how a game is
 * scored. One instance per live room; its in-memory state (duels, caches) is rebuilt by `restore` after a restart,
 * everything that must survive lives in RoomState.
 */

export type Who = { kind: 'host' } | { kind: 'participant'; id: string }

export interface Connection {
  peer: Peer
  who: Who
  /** Round-trip time the client last reported (ms). */
  rtt: number | null
}

/** Traffic of one room in the current HUD second. */
export interface RoomStats {
  in: number
  out: number
  db: number
}

/** The part of a live room a mode may read (and the board it may use). */
export interface ModeRoom {
  state: RoomState
  board: DrawingBoard | null
  connections: Map<string, Connection>
  stats: RoomStats
  /** When the drawing phase of the current round ended because the clock ran out (null after a skip). */
  drawingEndedAt: number | null
}

export type AdvanceReason = 'timer' | 'skip' | 'everyone_voted' | 'everyone_done'

/** Services of the RoomManager a mode may use. */
export interface ModeHost {
  readonly now: () => number
  readonly rng: () => number
  readonly drawings: () => Promise<DrawingsRepository>
  readonly votes: () => Promise<VotesRepository>
  /** Pause before an early end, so the last action is seen (the voter's stamp). */
  readonly earlyEndDelayMs: number
  broadcast(room: ModeRoom, message: ServerMessage, to?: (who: Who) => boolean): void
  /** Sends to every open socket of one participant. */
  sendTo(room: ModeRoom, participantId: string, message: ServerMessage): void
  /** Changes the room state through the room's mutation queue (persisted and broadcast like any change). */
  update(code: string, fn: (state: RoomState) => RoomState): Promise<void>
  /** Ends the phase `from` of `round` (ignored when the room has moved on meanwhile). */
  advance(code: string, from: RoomState['status'], round: number, reason: AdvanceReason): Promise<void>
}

/** Mode-specific parts of a snapshot. */
export type ModeSnapshot = Pick<Snapshot, 'duel' | 'votes' | 'task' | 'chain' | 'submitted'>

export class RoomError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface GameMode {
  /** Lobby → first phase. The caller already checked that the game can start. */
  start(state: RoomState): RoomState
  /** The state after the current phase ends (called inside the room's mutation queue). */
  advance(state: RoomState, reason: AdvanceReason): Promise<RoomState>
  /** A new phase began: send everybody their personal part (a duel, a task …). */
  phaseEntered(): void
  /** Any committed change of the room state (after the shared broadcasts). */
  afterChange?(previous: RoomState): void
  /** Participants changed (joined, left, switched role) while a phase runs. */
  participantsChanged(changedId?: string): void
  snapshot(who: Who): ModeSnapshot
  /** Rebuilds the in-memory state after a server restart (state loaded from MongoDB). */
  restore(): Promise<void>
  /** The host hid or showed a drawing of the current round. */
  drawingHidden(participantId: string, hidden: boolean): void
  /** Writes whatever is buffered (tests, shutdown). */
  flush(): Promise<void>
  /** The game finished or the room is dropped. */
  dispose(): void
  vote?(voterId: string, pairKey: string, pick: string): void
  guess?(participantId: string, step: number, text: string): Promise<void>
  like?(participantId: string, chain: number, step: number): Promise<void>
}
