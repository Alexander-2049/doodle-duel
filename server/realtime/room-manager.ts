import { createHash } from 'node:crypto'
import type { Peer } from 'crossws'
import type { ParticipantRole, PublicParticipant, RoomSettings } from '#shared/schemas/room'
import type { AvatarConfig } from '#shared/schemas/avatar'
import type { Hud, ServerMessage, Snapshot } from '#shared/schemas/ws'
import { DRAWING_LIMITS, type DrawOp } from '#shared/schemas/drawing'
import type { Duel } from '#shared/schemas/game'
import { toGameId } from '#shared/schemas/gallery'
import type { DrawingsRepository } from '../repositories/drawings'
import type { NewVote, VotesRepository } from '../repositories/votes'
import { isBlank } from '../domain/drawing'
import {
  assignNext,
  castVote,
  createDuels,
  hasMoreFor,
  pairOf,
  restoreVotes,
  tally,
  type DuelState,
  withdrawDrawing,
} from '../domain/duels'
import { scoreRound } from '../domain/scoring'
import { DrawingBoard } from './drawing-board'
import { generateRoomCode } from '../domain/room-code'
import {
  addParticipant,
  afterDrawing,
  createRoom,
  endGame,
  enterNextRound,
  enterResults,
  enterVoting,
  isLastRound,
  pauseGame,
  resumeGame,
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
  isDrawingHidden,
  setDrawingHidden,
} from '../domain/room'
import { pickPrompt } from '../domain/prompts'
import { DuplicateRoomCodeError, type RoomsRepository } from '../repositories/rooms'

export type Who = { kind: 'host' } | { kind: 'participant'; id: string }

interface Connection {
  peer: Peer
  who: Who
  /** Round-trip time the client last reported (ms). */
  rtt: number | null
}

/** Traffic of one room in the current HUD second. */
interface RoomStats {
  in: number
  out: number
  db: number
}

interface LiveRoom {
  state: RoomState
  connections: Map<string, Connection>
  /** Serialises mutations so concurrent REST/WS requests cannot overwrite each other. */
  chain: Promise<unknown>
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>
  /** Drawings of the current round (null in the lobby and after the game). */
  board: DrawingBoard | null
  /** Duels of the current round (voting phase only). */
  duels: DuelState | null
  /** Votes not yet written to MongoDB (flushed in batches). */
  pendingVotes: NewVote[]
  phaseTimer: (() => void) | null
  /** When the drawing phase of the current round ended (for the "just in time!" event). */
  drawingEndedAt: number | null
  progressTimer: ReturnType<typeof setTimeout> | null
  stats: RoomStats
  hudTimer: ReturnType<typeof setInterval> | null
  progressDirty: boolean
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
  votes: () => Promise<VotesRepository>
  /** Schedules the end of a phase; returns a cancel function. Tests pass a manual scheduler. */
  schedule?: (fn: () => void, ms: number) => () => void
  now?: () => number
  rng?: () => number
  newId?: () => string
  /** Pause between the last possible vote and the results, so the last voter sees the stamp on their pick. */
  earlyEndDelayMs?: number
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
  private readonly schedule: (fn: () => void, ms: number) => () => void

  constructor(private readonly deps: RoomManagerDeps) {
    this.now = deps.now ?? Date.now
    this.rng = deps.rng ?? Math.random
    this.newId = deps.newId ?? (() => crypto.randomUUID())
    this.graceMs = deps.disconnectGraceMs ?? 4000
    this.schedule =
      deps.schedule ??
      ((fn, ms) => {
        const t = setTimeout(fn, ms)
        t.unref?.()
        return () => clearTimeout(t)
      })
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
    if (fresh.status === 'voting' && live.board) {
      // Rebuild the duels from the saved drawings and votes.
      const duels = this.duelsFor(live)
      const byAuthor = new Map(duels.entries.map((e) => [e.participantId, e.drawingId]))
      const saved = await (await this.deps.votes()).findRound(live.board.game, fresh.round)
      live.duels = restoreVotes(
        duels,
        saved.flatMap((v) => {
          const w = byAuthor.get(v.winnerId)
          const l = byAuthor.get(v.loserId)
          return w && l ? [{ voterId: v.voterId, winnerDrawingId: w, loserDrawingId: l }] : []
        }),
      )
    }
    const winner = this.rooms.get(code)
    if (winner) {
      void live.board?.close()
      return winner
    }
    this.rooms.set(code, live)
    this.armPhaseTimer(live)
    return live
  }

  private newLiveRoom(state: RoomState): LiveRoom {
    const live: LiveRoom = {
      state,
      connections: new Map(),
      chain: Promise.resolve(),
      disconnectTimers: new Map(),
      board: null,
      duels: null,
      pendingVotes: [],
      phaseTimer: null,
      drawingEndedAt: null,
      progressTimer: null,
      stats: { in: 0, out: 0, db: 0 },
      hudTimer: null,
      progressDirty: false,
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
      onSaved: (count) => (room.stats.db += count),
      now: this.now,
    })
  }

  async getState(code: string): Promise<RoomState | null> {
    return (await this.load(code))?.state ?? null
  }

  private async mutate<T>(
    code: string,
    fn: (
      state: RoomState,
      room: LiveRoom,
    ) => { state: RoomState; result: T } | Promise<{ state: RoomState; result: T }>,
  ): Promise<T> {
    const room = await this.load(code)
    if (!room) throw new RoomError('room_not_found', 404, 'This room does not exist or has finished.')
    const run = room.chain.then(async () => {
      const { state, result } = await fn(room.state, room)
      if (state !== room.state) {
        const previous = room.state
        room.state = state
        await (await this.deps.repo()).save(state)
        room.stats.db++
        this.afterChange(room, previous)
      }
      return result
    })
    room.chain = run.catch(() => undefined)
    return run
  }

  // ---- Commands -------------------------------------------------------------

  async createRoom(input: {
    settings: RoomSettings
    hostTokenHash: string
    ownerId?: string | null
  }): Promise<RoomState> {
    const repo = await this.deps.repo()
    for (let attempt = 0; attempt < 8; attempt++) {
      const state = createRoom({
        code: generateRoomCode(this.rng),
        hostTokenHash: input.hostTokenHash,
        settings: input.settings,
        now: this.now(),
        ownerId: input.ownerId ?? null,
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
    const room = this.rooms.get(code)
    if (room?.state.status === 'voting') {
      this.sendDuel(room, participantId)
      this.queueProgress(room)
    }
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

  async pause(code: string): Promise<void> {
    await this.mutate(code, (state) => ({ state: pauseGame(state, this.now()), result: undefined }))
  }

  async resume(code: string): Promise<void> {
    await this.mutate(code, (state) => ({ state: resumeGame(state, this.now()), result: undefined }))
  }

  /** Host "skip": ends the current phase now. */
  async skip(code: string): Promise<void> {
    const state = await this.getState(code)
    if (!state || state.status === 'lobby' || state.status === 'finished') {
      throw new RoomError('nothing_to_skip', 409, 'There is no running phase to skip.')
    }
    await this.advance(code, state.status, state.round)
  }

  // ---- Game loop ------------------------------------------------------------

  /** (Re)arms the timer that ends the current phase. */
  private armPhaseTimer(room: LiveRoom): void {
    room.phaseTimer?.()
    room.phaseTimer = null
    const { status, phaseEndsAt, paused, round, code } = room.state
    if (phaseEndsAt === null || paused || status === 'lobby' || status === 'finished') return
    room.phaseTimer = this.schedule(
      () => {
        room.phaseTimer = null
        void this.advance(code, status, round, 'timer').catch((err: unknown) =>
          console.error('[game] advance failed', err),
        )
      },
      Math.max(0, phaseEndsAt - this.now()),
    )
  }

  /**
   * Moves the game to its next phase, if it is still in `from` of `round` (a timer and a "skip" may race).
   * drawing → voting (or results when there is nothing to vote on) → results → next round … → finished.
   */
  async advance(
    code: string,
    from: RoomState['status'],
    round: number,
    reason: 'timer' | 'skip' | 'everyone_voted' = 'skip',
  ): Promise<void> {
    await this.mutate(code, async (state, room) => {
      if (state.status !== from || state.round !== round) return { state, result: undefined }
      const now = this.now()
      if (state.status === 'drawing') {
        // "Just in time!" only makes sense when the clock ran out, not when the host pressed "next".
        room.drawingEndedAt = reason === 'timer' ? now : null
        const duels = this.duelsFor(room)
        if (afterDrawing(duels.entries.length) === 'voting') {
          room.duels = duels
          return { state: enterVoting(state, now), result: undefined }
        }
        room.duels = null
        return { state: enterResults(state, now, this.score(room, state, null)), result: undefined }
      }
      if (state.status === 'voting') {
        const duels = room.duels
        room.duels = null
        await this.flushVotes(room).catch((err: unknown) => console.error('[votes] save failed', err))
        if (duels && room.board) {
          const wins = new Map<string, number>()
          for (const [drawingId, c] of tally(duels)) {
            const author = duels.entries.find((e) => e.drawingId === drawingId)?.participantId
            if (author) wins.set(author, c.wins)
          }
          // The drawings must be in MongoDB before their wins can be set.
          const board = room.board
          await board
            .flush()
            .then(async () => {
              await (await this.deps.drawings()).setWins(board.game, state.round, wins)
              room.stats.db += wins.size
            })
            .catch((err: unknown) => console.error('[drawings] wins failed', err))
        }
        return { state: enterResults(state, now, this.score(room, state, duels)), result: undefined }
      }
      if (state.status === 'results') {
        if (isLastRound(state)) return { state: endGame(state), result: undefined }
        return {
          state: enterNextRound(state, now, pickPrompt(this.rng, state.usedPrompts)),
          result: undefined,
        }
      }
      return { state, result: undefined }
    })
  }

  /** Opaque per-round drawing id: voters must not learn the author from the duel. */
  private drawingId(state: RoomState, participantId: string): string {
    return createHash('sha256')
      .update(`${state.hostTokenHash}:${state.createdAt}:${state.round}:${participantId}`)
      .digest('base64url')
      .slice(0, 12)
  }

  private duelsFor(room: LiveRoom): DuelState {
    const entries = [...(room.board?.drawings.values() ?? [])]
      .filter((d) => !isBlank(d) && !isDrawingHidden(room.state, room.state.round, d.participantId))
      .map((d) => ({
        drawingId: this.drawingId(room.state, d.participantId),
        participantId: d.participantId,
      }))
    return createDuels(room.state.round, entries)
  }

  private score(room: LiveRoom, state: RoomState, duels: DuelState | null) {
    const strokes = new Map(
      [...(room.board?.drawings.values() ?? [])].map((d) => [d.participantId, d.strokes]),
    )
    return scoreRound({
      round: state.round,
      isFinal: isLastRound(state),
      participants: state.participants,
      duels,
      strokesOf: (id) => strokes.get(id) ?? [],
      lastEditAt: room.drawingEndedAt === null ? new Map() : (room.board?.lastEditAt ?? new Map()),
      drawingEndedAt: room.drawingEndedAt ?? 0,
    })
  }

  private canVote(state: RoomState, participantId: string): boolean {
    const p = state.participants.find((x) => x.id === participantId)
    return p?.role === 'player' || p?.role === 'voter'
  }

  /** The participant's current duel, assigning the next one if needed. */
  private duelFor(room: LiveRoom, participantId: string): Duel | null {
    if (room.state.status !== 'voting' || !room.duels || !this.canVote(room.state, participantId)) return null
    const r = assignNext(room.duels, participantId, this.rng)
    room.duels = r.state
    if (!r.pairKey) return null
    const [a, b] = pairOf(r.pairKey)
    const strokesOf = (drawingId: string) => {
      const author = room.duels!.entries.find((e) => e.drawingId === drawingId)?.participantId
      return (author && room.board?.drawings.get(author)?.strokes) || []
    }
    // Randomise which side each drawing is on.
    const [left, right] = this.rng() < 0.5 ? [a, b] : [b, a]
    return {
      pairKey: r.pairKey,
      left: { drawingId: left, strokes: strokesOf(left) },
      right: { drawingId: right, strokes: strokesOf(right) },
    }
  }

  private sendDuel(room: LiveRoom, participantId: string): void {
    const duel = this.duelFor(room, participantId)
    for (const c of room.connections.values()) {
      if (c.who.kind === 'participant' && c.who.id === participantId) {
        this.send(c.peer, { t: 'duel', round: room.state.round, duel })
      }
    }
  }

  private voteProgress(room: LiveRoom): { votes: number; voters: number } | null {
    if (room.state.status !== 'voting' || !room.duels) return null
    const voters = room.state.participants.filter((p) => p.connected && this.canVote(room.state, p.id)).length
    return { votes: room.duels.totalVotes, voters }
  }

  async vote(code: string, voterId: string, key: string, pick: string): Promise<void> {
    const room = this.rooms.get(code)
    if (!room) throw new RoomError('room_not_found', 404, 'Room not found.')
    if (room.state.status !== 'voting' || !room.duels) {
      throw new RoomError('not_voting_now', 409, 'Voting is over for this round.')
    }
    if (!this.canVote(room.state, voterId))
      throw new RoomError('not_a_voter', 403, 'Switch to "vote" to judge duels.')
    const duels = room.duels
    const r = castVote(duels, voterId, key, pick)
    if (!r.ok) {
      throw new RoomError(
        r.error,
        409,
        r.error === 'bad_choice' ? 'Pick one of the two drawings.' : 'That duel is over.',
      )
    }
    room.duels = r.state
    const authors = Object.fromEntries(
      pairOf(key).map((id) => [id, duels.entries.find((e) => e.drawingId === id)!.participantId]),
    )
    const loser = pairOf(key).find((id) => id !== pick)!
    const [x, y] = [authors[pick]!, authors[loser]!].sort()
    room.pendingVotes.push({
      round: room.state.round,
      voterId,
      pairKey: `${x}~${y}`,
      winnerId: authors[pick]!,
      loserId: authors[loser]!,
    })
    if (room.pendingVotes.length >= 50) void this.flushVotes(room).catch(() => undefined)
    else
      setTimeout(
        () => void this.flushVotes(room).catch((err: unknown) => console.error('[votes] save failed', err)),
        500,
      ).unref?.()

    // No author reveal after a vote: names stay hidden until the round's results (anonymous voting, step 13).
    this.sendDuel(room, voterId)
    this.queueProgress(room)
    this.endIfAllVoted(room)
  }

  /** Everybody has judged everything they can: no need to wait for the timer. */
  private endIfAllVoted(room: LiveRoom): void {
    if (room.state.status !== 'voting') return
    const left = room.state.participants.some(
      (p) => p.connected && this.canVote(room.state, p.id) && room.duels && hasMoreFor(room.duels, p.id),
    )
    if (left) return
    const { code, round } = room.state
    const go = () => void this.advance(code, 'voting', round, 'everyone_voted').catch(() => undefined)
    const delay = this.deps.earlyEndDelayMs ?? 1500
    if (delay <= 0) go()
    else setTimeout(go, delay).unref?.()
  }

  /**
   * Host moderation: hides or shows one drawing of a game that is in memory. A drawing hidden during voting
   * leaves the duels at once (its votes do not count); voters who were looking at it get a new duel.
   * Returns false when the game is not live here (the caller then updates MongoDB directly).
   */
  async hideDrawing(
    code: string,
    createdAt: number,
    round: number,
    participantId: string,
    hidden: boolean,
  ): Promise<boolean> {
    const live = this.rooms.get(code)
    if (!live || live.state.createdAt !== createdAt) return false
    let affected: string[] = []
    await this.mutate(code, (state, room) => {
      const r = setDrawingHidden(state, round, participantId, hidden)
      if (!r.ok) throw new RoomError('no_such_round', 404, 'This round has not been played yet.')
      if (hidden && state.status === 'voting' && round === state.round && room.duels) {
        const entry = room.duels.entries.find((e) => e.participantId === participantId)
        if (entry) {
          const w = withdrawDrawing(room.duels, entry.drawingId)
          room.duels = w.state
          affected = w.affected
        }
      }
      return { state: r.value, result: undefined }
    })
    for (const voterId of affected) this.sendDuel(live, voterId)
    if (affected.length > 0 || hidden) {
      this.queueProgress(live)
      this.endIfAllVoted(live)
    }
    // Mirror the flag on the drawing itself (gallery queries and statistics filter on it).
    const game = { roomCode: code, roomCreatedAt: createdAt }
    if (live.board?.round === round) await live.board.flush()
    await (await this.deps.drawings()).setHidden(game, round, participantId, hidden)
    live.stats.db++
    return true
  }

  /** Vote progress for host screens: sent at once, then at most every 150 ms (trailing update included). */
  private queueProgress(room: LiveRoom): void {
    const send = () => {
      const progress = this.voteProgress(room)
      if (progress)
        this.broadcast(room, { t: 'votes', round: room.state.round, progress }, (w) => w.kind === 'host')
    }
    if (room.progressTimer) {
      room.progressDirty = true
      return
    }
    send()
    room.progressTimer = setTimeout(() => {
      room.progressTimer = null
      if (room.progressDirty) {
        room.progressDirty = false
        send()
      }
    }, 150)
    room.progressTimer.unref?.()
  }

  private async flushVotes(room: LiveRoom): Promise<void> {
    if (room.pendingVotes.length === 0 || !room.board) return
    const batch = room.pendingVotes
    room.pendingVotes = []
    await (await this.deps.votes()).insertMany(room.board.game, batch)
    room.stats.db += batch.length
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
        too_many_fills: 'That is a lot of fills! Undo some to fill again.',
        bad_fill: 'A fill is a single tap.',
      } as const
      throw new RoomError(r.error, 422, messages[r.error])
    }
  }

  /** Waits until pending drawings are saved (tests, shutdown). */
  async flushDrawings(code: string): Promise<void> {
    const room = this.rooms.get(code)
    await room?.board?.flush()
    if (room) await this.flushVotes(room)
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
    room.connections.set(peer.id, { peer, who, rtt: null })
    if (who.kind === 'host') this.startHud(room)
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
    const phaseChanged = previous.status !== room.state.status || previous.round !== room.state.round
    if (
      phaseChanged ||
      previous.phaseEndsAt !== room.state.phaseEndsAt ||
      previous.paused !== room.state.paused ||
      previous.hiddenDrawings !== room.state.hiddenDrawings
    ) {
      this.armPhaseTimer(room)
      if (
        phaseChanged &&
        room.state.lastResults &&
        (room.state.status === 'results' || room.state.status === 'finished')
      ) {
        this.broadcast(room, { t: 'results', results: room.state.lastResults })
      }
      this.broadcast(room, { t: 'phase', phase: toPhase(room.state), serverTime: this.now() })
      if (phaseChanged && room.state.status === 'voting') {
        for (const p of room.state.participants) {
          if (p.connected && this.canVote(room.state, p.id)) this.sendDuel(room, p.id)
        }
        this.queueProgress(room)
      }
    } else if (previous.participants !== room.state.participants && room.state.status === 'voting') {
      this.queueProgress(room)
    }
    if (room.state.status === 'finished') {
      room.phaseTimer?.()
      room.phaseTimer = null
      room.duels = null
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
      gameId: toGameId(room.state.code, room.state.createdAt),
      settings: room.state.settings,
      phase: toPhase(room.state),
      participants: this.publicParticipants(room.state),
      drawings: !room.board ? [] : who.kind === 'host' ? room.board.views() : room.board.viewOf(who.id),
      duel: who.kind === 'participant' ? this.duelFor(room, who.id) : null,
      votes: who.kind === 'host' ? this.voteProgress(room) : null,
      results:
        room.state.status === 'results' || room.state.status === 'finished'
          ? (room.state.lastResults ?? null)
          : null,
      you: who,
      serverTime: this.now(),
    }
  }

  private broadcast(room: LiveRoom, message: ServerMessage, to: (who: Who) => boolean = () => true): void {
    const data = JSON.stringify(message)
    for (const { peer, who } of room.connections.values()) {
      if (!to(who)) continue
      peer.send(data)
      room.stats.out++
    }
  }

  send(peer: Peer, message: ServerMessage): void {
    peer.send(JSON.stringify(message))
    const code = this.peerIndex.get(peer.id)
    if (code) {
      const room = this.rooms.get(code)
      if (room) room.stats.out++
    }
  }

  // ---- Tech HUD (spec J6) -----------------------------------------------------

  /** Counts an incoming WebSocket message of an attached socket. */
  countIn(peer: Peer): void {
    const code = this.peerIndex.get(peer.id)
    const room = code ? this.rooms.get(code) : undefined
    if (room) room.stats.in++
  }

  reportRtt(peer: Peer, rtt: number): void {
    const code = this.peerIndex.get(peer.id)
    const conn = code ? this.rooms.get(code)?.connections.get(peer.id) : undefined
    if (conn) conn.rtt = Math.round(rtt)
  }

  /** While a host screen is connected, sends it the room's numbers once per second. */
  private startHud(room: LiveRoom): void {
    if (room.hudTimer) return
    room.stats = { in: 0, out: 0, db: 0 }
    room.hudTimer = setInterval(() => {
      const hosts = [...room.connections.values()].some((c) => c.who.kind === 'host')
      if (!hosts || room.state.status === 'finished') {
        clearInterval(room.hudTimer!)
        room.hudTimer = null
        return
      }
      const hud = this.hud(room)
      room.stats = { in: 0, out: 0, db: 0 }
      this.broadcast(room, { t: 'hud', hud }, (w) => w.kind === 'host')
    }, 1000)
    room.hudTimer.unref?.()
  }

  hud(room: LiveRoom): Hud {
    const rtts = [...room.connections.values()].map((c) => c.rtt).filter((r): r is number => r !== null)
    return {
      online: room.state.participants.filter((p) => p.connected).length,
      connections: room.connections.size,
      wsInPerSec: room.stats.in,
      wsOutPerSec: room.stats.out,
      dbWritesPerSec: room.stats.db,
      avgRttMs: rtts.length ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : null,
      phase: room.state.status,
      rooms: this.rooms.size,
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      uptimeSec: Math.round(process.uptime()),
    }
  }
}
