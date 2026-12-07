import type { Stroke } from '#shared/schemas/drawing'
import type { ChainView, LeaderRow, RoundResults, Task } from '#shared/schemas/game'
import { isBlank } from '../../domain/drawing'
import { pickPrompt } from '../../domain/prompts'
import { endGame, enterPhase, isDrawingHidden, type RoomState } from '../../domain/room'
import {
  allGuessed,
  chainOf,
  closeStep,
  drawingBefore,
  like,
  likeKey,
  likesByAuthor,
  nextReveal,
  startTelephone,
  stepKind,
  submitGuess,
  textBefore,
  type TelephoneState,
} from '../../domain/telephone'
import {
  RoomError,
  type AdvanceReason,
  type GameMode,
  type ModeHost,
  type ModeRoom,
  type ModeSnapshot,
  type Who,
} from './mode'

/** How long each reveal card stays on screen (the host can go on earlier). */
export const REVEAL_SEC = { prompt: 4, draw: 8, guess: 6 } as const

/**
 * "Telephone" mode (ADR-0011): draw ↔ guess chains. Rules are in `server/domain/telephone.ts`; this class runs
 * them: tasks for each player per step, guesses, the step-by-step reveal with likes, and the podium of likes.
 * The chains live in `RoomState.telephone` (persisted); drawings stay in the `drawings` collection with
 * round = step, so the gallery, moderation and the live wall work as in duel games.
 */
export class TelephoneMode implements GameMode {
  /** Strokes of finished draw steps, by `step:author` (loaded from MongoDB after a restart). */
  private strokes = new Map<string, Stroke[]>()

  constructor(
    private readonly host: ModeHost,
    private readonly room: ModeRoom,
  ) {}

  private get t(): TelephoneState | undefined {
    return this.room.state.telephone
  }

  start(state: RoomState): RoomState {
    const players = state.participants.filter((p) => p.role === 'player' && p.connected).map((p) => p.id)
    const prompts: string[] = []
    for (const _ of players)
      prompts.push(pickPrompt(this.host.rng, [...state.usedPrompts, ...prompts], state.prompts))
    const telephone = startTelephone(players, prompts)
    return {
      ...enterPhase(state, 'drawing', this.host.now(), state.settings.drawSec),
      round: 1,
      prompt: null,
      usedPrompts: [...state.usedPrompts, ...prompts],
      telephone,
    }
  }

  async advance(state: RoomState, _reason: AdvanceReason): Promise<RoomState> {
    const t = state.telephone
    if (!t) return endGame(state)
    const now = this.host.now()
    const step = state.round
    if (state.status === 'drawing' || state.status === 'guessing') {
      if (state.status === 'drawing') this.keepStrokes(step)
      const closed = closeStep(t, step, (id) => this.strokesOf(state, step, id).length === 0)
      if (step >= t.steps) return this.reveal({ ...state, telephone: closed }, now)
      const next = step + 1
      const status = stepKind(next) === 'draw' ? 'drawing' : 'guessing'
      const seconds = status === 'drawing' ? state.settings.drawSec : state.settings.guessSec
      return { ...enterPhase(state, status, now, seconds), round: next, telephone: closed }
    }
    if (state.status === 'reveal') return this.reveal(state, now)
    return state
  }

  /** Shows the next reveal card, or ends the game with the podium of likes. */
  private reveal(state: RoomState, now: number): RoomState {
    const t = state.telephone!
    const next = nextReveal(t)
    if (!next) return this.finish(state)
    const kind = next.step === 0 ? 'prompt' : stepKind(next.step)
    return { ...enterPhase(state, 'reveal', now, REVEAL_SEC[kind]), telephone: { ...t, reveal: next } }
  }

  private finish(state: RoomState): RoomState {
    const t = state.telephone!
    const likes = likesByAuthor(t)
    const participants = state.participants.map((p) => ({ ...p, score: likes.get(p.id) ?? 0 }))
    const sorted = [...participants].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
    const leaderboard: LeaderRow[] = sorted.map((p) => ({
      participantId: p.id,
      score: p.score,
      delta: p.score,
      rank: sorted.findIndex((q) => q.score === p.score) + 1,
      prevRank: null,
    }))
    const results: RoundResults = {
      round: t.steps,
      isFinal: true,
      totalVotes: [...likes.values()].reduce((a, b) => a + b, 0),
      leaderboard,
      top: [],
      events: [],
    }
    return { ...endGame(state), participants, lastResults: results }
  }

  phaseEntered(): void {
    const { state } = this.room
    if (state.status === 'drawing' || state.status === 'guessing') {
      for (const id of this.t?.players ?? [])
        this.host.sendTo(this.room, id, { t: 'task', task: this.taskFor(id) })
      this.sendSubmitted()
    }
  }

  /** Each reveal card is a state change within the same phase: send the chain as it now stands. */
  afterChange(previous: RoomState): void {
    const { state } = this.room
    if (state.status === 'reveal' && state.telephone?.reveal !== previous.telephone?.reveal) this.sendChain()
  }

  participantsChanged(changedId?: string): void {
    if (changedId && (this.room.state.status === 'drawing' || this.room.state.status === 'guessing'))
      this.host.sendTo(this.room, changedId, { t: 'task', task: this.taskFor(changedId) })
  }

  snapshot(who: Who): ModeSnapshot {
    return {
      duel: null,
      votes: null,
      task: who.kind === 'participant' ? this.taskFor(who.id) : null,
      chain: this.chainView(who),
      submitted: this.submitted(),
    }
  }

  async restore(): Promise<void> {
    const { state, board } = this.room
    if (!this.t || state.status === 'lobby') return
    const game = board?.game ?? { roomCode: state.code, roomCreatedAt: state.createdAt }
    const repo = await this.host.drawings()
    for (let step = 1; step <= Math.min(state.round, this.t.steps); step += 2) {
      if (step === state.round && state.status === 'drawing') continue // still on the board
      for (const d of await repo.findRound(game, step))
        this.strokes.set(`${step}:${d.participantId}`, d.strokes)
    }
  }

  drawingHidden(): void {
    // A hidden drawing is shown as blank: tasks and the reveal read the flag when they are built.
    if (this.room.state.status === 'reveal') this.sendChain()
  }

  async flush(): Promise<void> {}

  dispose(): void {
    this.strokes.clear()
  }

  async guess(participantId: string, step: number, text: string): Promise<void> {
    const { code, round, status } = this.room.state
    if (status !== 'guessing' || step !== round || !this.t)
      throw new RoomError('not_guessing_now', 409, 'Time is up for this guess.')
    const r = submitGuess(this.t, participantId, step, text)
    if (!r.ok) {
      const messages = {
        not_guessing: 'Time is up for this guess.',
        not_a_player: 'You joined after the start: you can like the chains at the end.',
        empty_guess: 'Write what you see.',
      } as const
      throw new RoomError(r.error, r.error === 'empty_guess' ? 422 : 409, messages[r.error])
    }
    await this.host.update(code, (state) =>
      state.status === 'guessing' && state.round === step ? { ...state, telephone: r.value } : state,
    )
    this.sendSubmitted()
    const t = this.t
    const connected = (id: string) =>
      this.room.state.participants.find((p) => p.id === id)?.connected ?? false
    if (t && allGuessed(t, connected)) {
      const go = () => void this.host.advance(code, 'guessing', step, 'everyone_done').catch(() => undefined)
      if (this.host.earlyEndDelayMs <= 0) go()
      else setTimeout(go, this.host.earlyEndDelayMs).unref?.()
    }
  }

  async like(participantId: string, chain: number, step: number): Promise<void> {
    const { code, status } = this.room.state
    if (status !== 'reveal' || !this.t)
      throw new RoomError('not_revealing', 409, 'Likes are given during the reveal.')
    const r = like(this.t, participantId, chain, step)
    if (!r.ok) {
      const messages = {
        not_revealed: 'That one has not been shown yet.',
        own_entry: 'That one is yours!',
        already_liked: 'You already liked it.',
      } as const
      throw new RoomError(r.error, 409, messages[r.error])
    }
    await this.host.update(code, (state) =>
      state.status === 'reveal' && state.telephone
        ? { ...state, telephone: { ...state.telephone, likes: r.value.likes } }
        : state,
    )
    this.sendChain()
  }

  // ---- Internals -----------------------------------------------------------------

  /** Copies the finished draw step from the board (the board is replaced when the step changes). */
  private keepStrokes(step: number): void {
    for (const d of this.room.board?.drawings.values() ?? []) {
      if (!isBlank(d)) this.strokes.set(`${step}:${d.participantId}`, d.strokes)
    }
  }

  private strokesOf(state: RoomState, step: number, authorId: string): Stroke[] {
    if (isDrawingHidden(state, step, authorId)) return []
    return this.strokes.get(`${step}:${authorId}`) ?? []
  }

  private taskFor(participantId: string): Task | null {
    const { state } = this.room
    const t = this.t
    if (!t || (state.status !== 'drawing' && state.status !== 'guessing')) return null
    const step = state.round
    const chainId = chainOf(t, participantId, step)
    if (chainId === null) return null
    const chain = t.chains[chainId]!
    if (state.status === 'drawing')
      return { kind: 'draw', step, chain: chainId, prompt: textBefore(chain, step) }
    const drawing = drawingBefore(chain, step)
    return {
      kind: 'guess',
      step,
      chain: chainId,
      strokes: drawing && !drawing.blank ? this.strokesOf(state, drawing.step, drawing.authorId) : [],
      guess: t.pending[participantId] ?? null,
    }
  }

  private submitted(): string[] {
    return this.room.state.status === 'guessing' ? Object.keys(this.t?.pending ?? {}) : []
  }

  private sendSubmitted(): void {
    this.host.broadcast(this.room, { t: 'submitted', step: this.room.state.round, ids: this.submitted() })
  }

  /** The chain on screen during the reveal, up to the card being shown. */
  private chainView(who: Who): ChainView | null {
    const { state } = this.room
    const t = this.t
    if (!t?.reveal || state.status !== 'reveal') return null
    const { chain: id, step: shown } = t.reveal
    const chain = t.chains[id]!
    const me = who.kind === 'participant' ? who.id : null
    return {
      chain: id,
      chains: t.chains.length,
      steps: t.steps,
      shown,
      prompt: chain.prompt,
      ownerId: t.players[id]!,
      entries: chain.entries
        .filter((e) => e.step <= shown)
        .map((e) => {
          const voters = t.likes[likeKey(id, e.step)] ?? []
          const strokes = e.kind === 'draw' ? this.strokesOf(state, e.step, e.authorId) : []
          return {
            step: e.step,
            kind: e.kind,
            authorId: e.authorId,
            text: e.text,
            blank: e.kind === 'draw' && strokes.length === 0,
            strokes,
            likes: voters.length,
            youLiked: me !== null && voters.includes(me),
          }
        }),
    }
  }

  private sendChain(): void {
    for (const c of this.room.connections.values()) {
      this.host.broadcast(this.room, { t: 'chain', chain: this.chainView(c.who) }, (w) => w === c.who)
    }
  }
}
