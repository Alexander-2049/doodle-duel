import type { Peer } from 'crossws'
import type { ParticipantRole, PublicParticipant, RoomSettings } from '#shared/schemas/room'
import type { AvatarConfig } from '#shared/schemas/avatar'
import type { ServerMessage, Snapshot } from '#shared/schemas/ws'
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
    const live: LiveRoom = {
      state: fresh,
      connections: new Map(),
      chain: Promise.resolve(),
      disconnectTimers: new Map(),
    }
    this.rooms.set(code, this.rooms.get(code) ?? live)
    return this.rooms.get(code)!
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
        this.rooms.set(state.code, {
          state,
          connections: new Map(),
          chain: Promise.resolve(),
          disconnectTimers: new Map(),
        })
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
      you: who,
      serverTime: this.now(),
    }
  }

  private broadcast(room: LiveRoom, message: ServerMessage): void {
    const data = JSON.stringify(message)
    for (const { peer } of room.connections.values()) peer.send(data)
  }

  send(peer: Peer, message: ServerMessage): void {
    peer.send(JSON.stringify(message))
  }
}
