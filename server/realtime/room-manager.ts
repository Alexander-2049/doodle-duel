import type { Peer } from 'crossws'
import type { ParticipantRole, PublicParticipant, RoomSettings } from '#shared/schemas/room'
import type { AvatarConfig } from '#shared/schemas/avatar'
import type { ServerMessage, Snapshot } from '#shared/schemas/ws'
import { DRAWING_LIMITS, type DrawOp } from '#shared/schemas/drawing'
import type { DrawingsRepository } from '../repositories/drawings'
import { DrawingBoard } from './drawing-board'
import { generateRoomCode } from '../domain/room-code'
import {
  addParticipant,
  createRoom,
  endGame,
  findByTokenHash,
  setAvatar,
  setConnected,
  setPhotoHidden,
  setRole,
  startGame,
  toPhase,
  toPublicParticipant,
  type Participant,
  type RoomState,
} from '../domain/room'
import { pickPrompt } from '../domain/prompts'
import { DuplicateRoomCodeError, type RoomsRepository } from '../repositories/rooms'

export type Who = { kind: 'host' } | { kind: 'participant'; id: string }

interface Connection {
  peer: Peer
  who: Who
}

interface LiveRoom {
  state: RoomState
  connections: Map<string, Connection>
  /** Serialises mutations so concurrent REST/WS requests cannot overwrite each other. */
  chain: Promise<unknown>
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>
  /** Drawings of the current round (null in the lobby and after the game). */
  board: DrawingBoard | null
}

export class RoomError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface RoomManagerDeps {
  repo: () => Promise<RoomsRepository>
  drawings: () => Promise<DrawingsRepository>
  now?: () => number
  rng?: () => number
  newId?: () => string
  /** How long a participant stays "connected" after their socket closes (page reload, network blip). */
  disconnectGraceMs?: number
}

/**
 * Authoritative in-memory state of active rooms (ADR-0003). Every change goes through `mutate`,
 * is persisted to MongoDB and broadcast to the room's WebSocket connections.
 */
export class RoomManager {
  private rooms = new Map<string, LiveRoom>()
  private peerIndex = new Map<string, string>() // peer.id → room code
  private readonly now: () => number
  private readonly rng: () => number
  private readonly newId: () => string
  private readonly graceMs: number

  constructor(private readonly deps: RoomManagerDeps) {
    this.now = deps.now ?? Date.now
    this.rng = deps.rng ?? Math.random
    this.newId = deps.newId ?? (() => crypto.randomUUID())
    this.graceMs = deps.disconnectGraceMs ?? 4000
  }

  // ---- Loading & mutation -------------------------------------------------

  private async load(code: string): Promise<LiveRoom | null> {
    const cached = this.rooms.get(code)
    if (cached) return cached
    const state = await (await this.deps.repo()).findActive(code)
    if (!state) return null
    // After a restart nobody is connected yet.
    const fresh: RoomState = {
      ...state,
      participants: state.participants.map((p) => ({ ...p, connected: false })),
    }
    const live = this.newLiveRoom(fresh)
    if (live.board)
      live.board.preload(await (await this.deps.drawings()).findRound(live.board.game, live.board.round))
    const winner = this.rooms.get(code)
    if (winner) {
      void live.board?.close()
      return winner
    }
    this.rooms.set(code, live)
    return live
  }

  private newLiveRoom(state: RoomState): LiveRoom {
    const live: LiveRoom = {
      state,
      connections: new Map(),
      chain: Promise.resolve(),
      disconnectTimers: new Map(),
      board: null,
    }
    live.board = this.boardFor(live)
    return live
  }

  /** A drawing board exists from round 1 until the game is finished. */
  private boardFor(room: LiveRoom): DrawingBoard | null {
    const { state } = room
    if (state.round < 1 || state.status === 'lobby' || state.status === 'finished') return null
    return new DrawingBoard({ roomCode: state.code, roomCreatedAt: state.createdAt }, state.round, {
      repo: this.deps.drawings,
      relay: (message) => this.broadcast(room, message, (who) => who.kind === 'host'),
      onError: (err) => console.error('[drawings] save failed', err),
    })
  }

  async getState(code: string): Promise<RoomState | null> {
    return (await this.load(code))?.state ?? null
  }

  private async mutate<T>(
    code: string,
    fn: (state: RoomState) => { state: RoomState; result: T },
  ): Promise<T> {
    const room = await this.load(code)
    if (!room) throw new RoomError('room_not_found', 404, 'This room does not exist or has finished.')
    const run = room.chain.then(async () => {
      const { state, result } = fn(room.state)
      if (state !== room.state) {
        const previous = room.state
        room.state = state
        await (await this.deps.repo()).save(state)
        this.afterChange(room, previous)
      }
      return result
    })
    room.chain = run.catch(() => undefined)
    return run
  }

  // ---- Commands -------------------------------------------------------------

  async createRoom(input: { settings: RoomSettings; hostTokenHash: string }): Promise<RoomState> {
    const repo = await this.deps.repo()
    for (let attempt = 0; attempt < 8; attempt++) {
      const state = createRoom({
        code: generateRoomCode(this.rng),
        hostTokenHash: input.hostTokenHash,
        settings: input.settings,
        now: this.now(),
      })
      try {
        await repo.insert(state)
        this.rooms.set(state.code, this.newLiveRoom(state))
        return state
      } catch (err) {
        if (!(err instanceof DuplicateRoomCodeError)) throw err
      }
    }
    throw new RoomError('code_exhausted', 503, 'Could not allocate a room code, try again.')
  }

  async join(
    code: string,
    input: { nickname: string; role: ParticipantRole; avatar: AvatarConfig; tokenHash: string },
  ): Promise<Participant> {
    return this.mutate(code, (state) => {
      const r = addParticipant(state, { id: this.newId(), joinedAt: this.now(), ...input })
      if (!r.ok) {
        const messages = {
          room_finished: ['This game has already finished.', 410],
          room_full: ['The room is full.', 409],
          nickname_taken: ['Somebody already uses this nickname, pick another one.', 409],
        } as const
        const [message, status] = messages[r.error]
        throw new RoomError(r.error, status, message)
      }
      return { state: r.value.state, result: r.value.participant }
    })
  }

  async changeRole(code: string, participantId: string, role: ParticipantRole): Promise<void> {
    await this.mutate(code, (state) => ({ state: setRole(state, participantId, role), result: undefined }))
  }

  async changeAvatar(code: string, participantId: string, avatar: AvatarConfig): Promise<void> {
    await this.mutate(code, (state) => ({
      state: setAvatar(state, participantId, avatar),
      result: undefined,
    }))
  }

  async moderatePhoto(code: string, participantId: string, hidden: boolean): Promise<void> {
    await this.mutate(code, (state) => {
      if (!state.participants.some((p) => p.id === participantId)) {
        throw new RoomError('participant_not_found', 404, 'No such participant.')
      }
      return { state: setPhotoHidden(state, participantId, hidden), result: undefined }
    })
  }

  async start(code: string): Promise<void> {
    await this.mutate(code, (state) => {
      const r = startGame(state, { now: this.now(), prompt: pickPrompt(this.rng, state.usedPrompts) })
      if (!r.ok) {
        throw new RoomError(
          r.error,
          409,
          r.error === 'not_enough_players'
            ? 'At least 2 players must be online.'
            : 'The game has already started.',
        )
      }
      return { state: r.value, result: undefined }
    })
  }

  async end(code: string): Promise<void> {
    await this.mutate(code, (state) => ({ state: endGame(state), result: undefined }))
  }

  /**
   * A drawing edit from a player. Not a room mutation: it changes only the round's drawing board,
   * which batches the relay to host screens and the writes to MongoDB.
   */
  draw(code: string, participantId: string, round: number, op: DrawOp): void {
    const room = this.rooms.get(code)
    const { state } = room ?? {}
    if (!room || !state) throw new RoomError('room_not_found', 404, 'Room not found.')
    if (state.status !== 'drawing' || !room.board || round !== state.round) {
      throw new RoomError('not_drawing_now', 409, 'Pencils down: this round is not in the drawing phase.')
    }
    if (state.phaseEndsAt !== null && this.now() > state.phaseEndsAt + DRAWING_LIMITS.lateGraceMs) {
      throw new RoomError('time_is_up', 409, "Time's up for this round!")
    }
    const me = state.participants.find((p) => p.id === participantId)
    if (me?.role !== 'player') throw new RoomError('not_a_player', 403, 'Switch to "play" to draw.')
    const r = room.board.apply(participantId, op)
    if (!r.ok) {
      const messages = {
        too_many_strokes: 'That is a lot of strokes! Undo some to keep drawing.',
        stroke_too_long: 'That stroke is too long, lift the pencil and continue.',
        drawing_too_big: 'Your drawing is full, undo some strokes.',
        stroke_changed: 'This stroke cannot be changed.',
      } as const
      throw new RoomError(r.error, 422, messages[r.error])
    }
  }

  /** Waits until pending drawings are saved (tests, shutdown). */
  async flushDrawings(code: string): Promise<void> {
    await this.rooms.get(code)?.board?.flush()
  }

  // ---- Connections ----------------------------------------------------------

  /** Authenticates a socket by its cookie token and attaches it to the room. */
  async attach(code: string, peer: Peer, as: 'host' | 'participant', tokenHash: string | null): Promise<Who> {
    const room = await this.load(code)
    if (!room) throw new RoomError('room_not_found', 404, 'This room does not exist or has finished.')
    let who: Who
    if (as === 'host') {
      if (!tokenHash || tokenHash !== room.state.hostTokenHash)
        throw new RoomError('not_host', 403, 'Only the host can open this screen.')
      who = { kind: 'host' }
    } else {
      const p = tokenHash ? findByTokenHash(room.state, tokenHash) : undefined
      if (!p) throw new RoomError('not_joined', 401, 'Join the room first.')
      who = { kind: 'participant', id: p.id }
    }
    this.detach(peer) // a socket can only be in one room
    room.connections.set(peer.id, { peer, who })
    this.peerIndex.set(peer.id, code)
    this.send(peer, { t: 'snapshot', snapshot: this.snapshot(room, who) })
    if (who.kind === 'participant') {
      const id = who.id
      const pending = room.disconnectTimers.get(id)
      if (pending) clearTimeout(pending)
      room.disconnectTimers.delete(id)
      if (!room.state.participants.find((p) => p.id === id)?.connected) {
        await this.mutate(code, (state) => ({ state: setConnected(state, id, true), result: undefined }))
      }
    }
    return who
  }

  detach(peer: Peer): void {
    const code = this.peerIndex.get(peer.id)
    if (!code) return
    this.peerIndex.delete(peer.id)
    const room = this.rooms.get(code)
    const conn = room?.connections.get(peer.id)
    if (!room || !conn) return
    room.connections.delete(peer.id)
    if (conn.who.kind !== 'participant') return
    const id = conn.who.id
    const stillOpen = [...room.connections.values()].some(
      (c) => c.who.kind === 'participant' && c.who.id === id,
    )
    if (stillOpen) return
    const timer = setTimeout(() => {
      room.disconnectTimers.delete(id)
      void this.mutate(code, (state) => ({ state: setConnected(state, id, false), result: undefined })).catch(
        () => undefined,
      )
    }, this.graceMs)
    timer.unref?.()
    room.disconnectTimers.set(id, timer)
  }

  whoIs(peer: Peer): { code: string; who: Who } | null {
    const code = this.peerIndex.get(peer.id)
    const who = code ? this.rooms.get(code)?.connections.get(peer.id)?.who : undefined
    return code && who ? { code, who } : null
  }

  // ---- Broadcasting ---------------------------------------------------------

  private afterChange(room: LiveRoom, previous: RoomState): void {
    if (
      previous.round !== room.state.round ||
      room.state.status === 'finished' ||
      room.state.status === 'lobby'
    ) {
      if (room.board && (room.board.round !== room.state.round || room.state.status === 'finished')) {
        const old = room.board
        room.board = null
        void old.close().catch((err: unknown) => console.error('[drawings] final save failed', err))
      }
      room.board ??= this.boardFor(room)
    }
    if (previous.participants !== room.state.participants) {
      this.broadcast(room, { t: 'participants', participants: this.publicParticipants(room.state) })
    }
    if (
      previous.status !== room.state.status ||
      previous.round !== room.state.round ||
      previous.phaseEndsAt !== room.state.phaseEndsAt ||
      previous.paused !== room.state.paused
    ) {
      this.broadcast(room, { t: 'phase', phase: toPhase(room.state), serverTime: this.now() })
    }
    if (room.state.status === 'finished') {
      // Keep it in memory briefly so late clients get the final state, then drop it.
      setTimeout(() => this.rooms.delete(room.state.code), 60_000).unref?.()
    }
  }

  private publicParticipants(state: RoomState): PublicParticipant[] {
    return state.participants.map(toPublicParticipant)
  }

  private snapshot(room: LiveRoom, who: Who): Snapshot {
    return {
      code: room.state.code,
      settings: room.state.settings,
      phase: toPhase(room.state),
      participants: this.publicParticipants(room.state),
      drawings: !room.board ? [] : who.kind === 'host' ? room.board.views() : room.board.viewOf(who.id),
      you: who,
      serverTime: this.now(),
    }
  }

  private broadcast(room: LiveRoom, message: ServerMessage, to: (who: Who) => boolean = () => true): void {
    const data = JSON.stringify(message)
    for (const { peer, who } of room.connections.values()) if (to(who)) peer.send(data)
  }

  send(peer: Peer, message: ServerMessage): void {
    peer.send(JSON.stringify(message))
  }
}
