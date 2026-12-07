import { createHash } from 'node:crypto'
import type { Duel } from '#shared/schemas/game'
import { isBlank } from '../../domain/drawing'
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
} from '../../domain/duels'
import { scoreRound } from '../../domain/scoring'
import {
  afterDrawing,
  endGame,
  enterNextRound,
  enterResults,
  enterVoting,
  isDrawingHidden,
  isLastRound,
  startGame,
  type RoomState,
} from '../../domain/room'
import { pickPrompt } from '../../domain/prompts'
import type { NewVote } from '../../repositories/votes'
import {
  RoomError,
  type AdvanceReason,
  type GameMode,
  type ModeHost,
  type ModeRoom,
  type ModeSnapshot,
  type Who,
} from './mode'

/**
 * "Duel" mode (the original game, spec §3): everybody draws the same prompt, then voters judge anonymous pairs;
 * wins become points, rounds repeat, a podium ends the game.
 *
 *   lobby ─start─▶ drawing ─▶ voting ─▶ results ─▶ drawing (next round) … ─▶ finished
 *                     │                    ▲
 *                     └─ < 2 drawings ─────┘   (voting is skipped: "no contest")
 */
export class DuelMode implements GameMode {
  /** Duels of the current round (voting phase only). */
  private duels: DuelState | null = null
  /** Votes not yet written to MongoDB (flushed in batches). */
  private pendingVotes: NewVote[] = []
  private progressTimer: ReturnType<typeof setTimeout> | null = null
  private progressDirty = false

  constructor(
    private readonly host: ModeHost,
    private readonly room: ModeRoom,
  ) {}

  start(state: RoomState): RoomState {
    const r = startGame(state, {
      now: this.host.now(),
      prompt: pickPrompt(this.host.rng, state.usedPrompts, state.prompts),
    })
    if (!r.ok) throw new RoomError(r.error, 409, 'The game has already started.')
    return r.value
  }

  async advance(state: RoomState, reason: AdvanceReason): Promise<RoomState> {
    const { room } = this
    const now = this.host.now()
    if (state.status === 'drawing') {
      // "Just in time!" only makes sense when the clock ran out, not when the host pressed "next".
      room.drawingEndedAt = reason === 'timer' ? now : null
      const duels = this.duelsFor()
      if (afterDrawing(duels.entries.length) === 'voting') {
        this.duels = duels
        return enterVoting(state, now)
      }
      this.duels = null
      return enterResults(state, now, this.score(state, null))
    }
    if (state.status === 'voting') {
      const duels = this.duels
      this.duels = null
      await this.flush().catch((err: unknown) => console.error('[votes] save failed', err))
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
            await (await this.host.drawings()).setWins(board.game, state.round, wins)
            room.stats.db += wins.size
          })
          .catch((err: unknown) => console.error('[drawings] wins failed', err))
      }
      return enterResults(state, now, this.score(state, duels))
    }
    if (state.status === 'results') {
      if (isLastRound(state)) return endGame(state)
      return enterNextRound(state, now, pickPrompt(this.host.rng, state.usedPrompts, state.prompts))
    }
    return state
  }

  phaseEntered(): void {
    if (this.room.state.status !== 'voting') return
    for (const p of this.room.state.participants) {
      if (p.connected && this.canVote(p.id)) this.sendDuel(p.id)
    }
    this.queueProgress()
  }

  participantsChanged(changedId?: string): void {
    if (this.room.state.status !== 'voting') return
    if (changedId) this.sendDuel(changedId)
    this.queueProgress()
  }

  snapshot(who: Who): ModeSnapshot {
    return {
      duel: who.kind === 'participant' ? this.duelFor(who.id) : null,
      votes: who.kind === 'host' ? this.voteProgress() : null,
      task: null,
      chain: null,
      submitted: [],
    }
  }

  async restore(): Promise<void> {
    const { room } = this
    if (room.state.status !== 'voting' || !room.board) return
    // Rebuild the duels from the saved drawings and votes.
    const duels = this.duelsFor()
    const byAuthor = new Map(duels.entries.map((e) => [e.participantId, e.drawingId]))
    const saved = await (await this.host.votes()).findRound(room.board.game, room.state.round)
    this.duels = restoreVotes(
      duels,
      saved.flatMap((v) => {
        const w = byAuthor.get(v.winnerId)
        const l = byAuthor.get(v.loserId)
        return w && l ? [{ voterId: v.voterId, winnerDrawingId: w, loserDrawingId: l }] : []
      }),
    )
  }

  /**
   * A drawing hidden during voting leaves the duels at once (its votes do not count); voters who were looking at
   * it get a new duel.
   */
  drawingHidden(participantId: string, hidden: boolean): void {
    let affected: string[] = []
    if (hidden && this.room.state.status === 'voting' && this.duels) {
      const entry = this.duels.entries.find((e) => e.participantId === participantId)
      if (entry) {
        const w = withdrawDrawing(this.duels, entry.drawingId)
        this.duels = w.state
        affected = w.affected
      }
    }
    for (const voterId of affected) this.sendDuel(voterId)
    if (affected.length > 0 || hidden) {
      this.queueProgress()
      this.endIfAllVoted()
    }
  }

  async flush(): Promise<void> {
    if (this.pendingVotes.length === 0 || !this.room.board) return
    const batch = this.pendingVotes
    this.pendingVotes = []
    await (await this.host.votes()).insertMany(this.room.board.game, batch)
    this.room.stats.db += batch.length
  }

  dispose(): void {
    this.duels = null
    if (this.progressTimer) clearTimeout(this.progressTimer)
    this.progressTimer = null
  }

  vote(voterId: string, key: string, pick: string): void {
    const { room } = this
    if (room.state.status !== 'voting' || !this.duels) {
      throw new RoomError('not_voting_now', 409, 'Voting is over for this round.')
    }
    if (!this.canVote(voterId)) throw new RoomError('not_a_voter', 403, 'Switch to "vote" to judge duels.')
    const duels = this.duels
    const r = castVote(duels, voterId, key, pick)
    if (!r.ok) {
      throw new RoomError(
        r.error,
        409,
        r.error === 'bad_choice' ? 'Pick one of the two drawings.' : 'That duel is over.',
      )
    }
    this.duels = r.state
    const authors = Object.fromEntries(
      pairOf(key).map((id) => [id, duels.entries.find((e) => e.drawingId === id)!.participantId]),
    )
    const loser = pairOf(key).find((id) => id !== pick)!
    const [x, y] = [authors[pick]!, authors[loser]!].sort()
    this.pendingVotes.push({
      round: room.state.round,
      voterId,
      pairKey: `${x}~${y}`,
      winnerId: authors[pick]!,
      loserId: authors[loser]!,
    })
    if (this.pendingVotes.length >= 50) void this.flush().catch(() => undefined)
    else
      setTimeout(
        () => void this.flush().catch((err: unknown) => console.error('[votes] save failed', err)),
        500,
      ).unref?.()

    // No author reveal after a vote: names stay hidden until the round's results (anonymous voting, step 13).
    this.sendDuel(voterId)
    this.queueProgress()
    this.endIfAllVoted()
  }

  // ---- Duel internals -------------------------------------------------------

  /** Opaque per-round drawing id: voters must not learn the author from the duel. */
  private drawingId(state: RoomState, participantId: string): string {
    return createHash('sha256')
      .update(`${state.hostTokenHash}:${state.createdAt}:${state.round}:${participantId}`)
      .digest('base64url')
      .slice(0, 12)
  }

  private duelsFor(): DuelState {
    const { state, board } = this.room
    const entries = [...(board?.drawings.values() ?? [])]
      .filter((d) => !isBlank(d) && !isDrawingHidden(state, state.round, d.participantId))
      .map((d) => ({ drawingId: this.drawingId(state, d.participantId), participantId: d.participantId }))
    return createDuels(state.round, entries)
  }

  private score(state: RoomState, duels: DuelState | null) {
    const { board, drawingEndedAt } = this.room
    const strokes = new Map([...(board?.drawings.values() ?? [])].map((d) => [d.participantId, d.strokes]))
    return scoreRound({
      round: state.round,
      isFinal: isLastRound(state),
      participants: state.participants,
      duels,
      strokesOf: (id) => strokes.get(id) ?? [],
      lastEditAt: drawingEndedAt === null ? new Map() : (board?.lastEditAt ?? new Map()),
      drawingEndedAt: drawingEndedAt ?? 0,
    })
  }

  private canVote(participantId: string): boolean {
    const p = this.room.state.participants.find((x) => x.id === participantId)
    return p?.role === 'player' || p?.role === 'voter'
  }

  /** The participant's current duel, assigning the next one if needed. */
  private duelFor(participantId: string): Duel | null {
    const { room } = this
    if (room.state.status !== 'voting' || !this.duels || !this.canVote(participantId)) return null
    const r = assignNext(this.duels, participantId, this.host.rng)
    this.duels = r.state
    if (!r.pairKey) return null
    const [a, b] = pairOf(r.pairKey)
    const strokesOf = (drawingId: string) => {
      const author = this.duels!.entries.find((e) => e.drawingId === drawingId)?.participantId
      return (author && room.board?.drawings.get(author)?.strokes) || []
    }
    // Randomise which side each drawing is on.
    const [left, right] = this.host.rng() < 0.5 ? [a, b] : [b, a]
    return {
      pairKey: r.pairKey,
      left: { drawingId: left, strokes: strokesOf(left) },
      right: { drawingId: right, strokes: strokesOf(right) },
    }
  }

  private sendDuel(participantId: string): void {
    const duel = this.duelFor(participantId)
    this.host.sendTo(this.room, participantId, { t: 'duel', round: this.room.state.round, duel })
  }

  private voteProgress(): { votes: number; voters: number } | null {
    const { state } = this.room
    if (state.status !== 'voting' || !this.duels) return null
    const voters = state.participants.filter((p) => p.connected && this.canVote(p.id)).length
    return { votes: this.duels.totalVotes, voters }
  }

  /** Everybody has judged everything they can: no need to wait for the timer. */
  private endIfAllVoted(): void {
    const { state } = this.room
    if (state.status !== 'voting') return
    const left = state.participants.some(
      (p) => p.connected && this.canVote(p.id) && this.duels && hasMoreFor(this.duels, p.id),
    )
    if (left) return
    const { code, round } = state
    const go = () => void this.host.advance(code, 'voting', round, 'everyone_voted').catch(() => undefined)
    const delay = this.host.earlyEndDelayMs
    if (delay <= 0) go()
    else setTimeout(go, delay).unref?.()
  }

  /** Vote progress for host screens: sent at once, then at most every 150 ms (trailing update included). */
  private queueProgress(): void {
    const send = () => {
      const progress = this.voteProgress()
      if (progress)
        this.host.broadcast(
          this.room,
          { t: 'votes', round: this.room.state.round, progress },
          (w) => w.kind === 'host',
        )
    }
    if (this.progressTimer) {
      this.progressDirty = true
      return
    }
    send()
    this.progressTimer = setTimeout(() => {
      this.progressTimer = null
      if (this.progressDirty) {
        this.progressDirty = false
        send()
      }
    }, 150)
    this.progressTimer.unref?.()
  }
}
