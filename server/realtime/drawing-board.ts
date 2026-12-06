import type { DrawOp, DrawingView } from '#shared/schemas/drawing'
import type { ServerMessage } from '#shared/schemas/ws'
import { applyDrawOp, emptyDrawing, type DrawError, type Drawing } from '../domain/drawing'
import type { DrawingsRepository, GameKey } from '../repositories/drawings'

export interface DrawingBoardOptions {
  repo: () => Promise<DrawingsRepository>
  /** Sends a message to the host screens of the room. */
  relay: (message: ServerMessage) => void
  relayEveryMs?: number
  saveEveryMs?: number
  onError?: (err: unknown) => void
  /** Called with the number of documents written by each successful save (HUD). */
  onSaved?: (count: number) => void
  now?: () => number
}

/**
 * The drawings of one round of one room, held in memory while players draw.
 * - Edits are relayed to host screens in batches (default every 40 ms) instead of one message per pointer move.
 * - Changed drawings are written to MongoDB in the background (default every second) and on `flush()`.
 */
export class DrawingBoard {
  readonly drawings = new Map<string, Drawing>()
  /** participantId → server time of their last accepted edit ("just in time!" event). */
  readonly lastEditAt = new Map<string, number>()
  private dirty = new Set<string>()
  private queue: { participantId: string; op: DrawOp }[] = []
  private relayTimer: ReturnType<typeof setTimeout> | undefined
  private saveTimer: ReturnType<typeof setInterval> | undefined
  private saving: Promise<void> = Promise.resolve()
  private readonly relayEveryMs: number

  constructor(
    readonly game: GameKey,
    readonly round: number,
    private readonly options: DrawingBoardOptions,
  ) {
    this.relayEveryMs = options.relayEveryMs ?? 40
    this.saveTimer = setInterval(() => void this.flush().catch(options.onError), options.saveEveryMs ?? 1000)
    this.saveTimer.unref?.()
  }

  /** Restores drawings after a server restart. */
  preload(drawings: Drawing[]): void {
    for (const d of drawings) this.drawings.set(d.participantId, d)
  }

  apply(participantId: string, op: DrawOp): { ok: true } | { ok: false; error: DrawError } {
    const current = this.drawings.get(participantId) ?? emptyDrawing(participantId, this.round)
    const result = applyDrawOp(current, op)
    if (!result.ok) return result
    if (result.drawing === current) return { ok: true } // e.g. undo on an empty drawing
    this.drawings.set(participantId, result.drawing)
    this.dirty.add(participantId)
    this.lastEditAt.set(participantId, (this.options.now ?? Date.now)())
    this.queue.push({ participantId, op })
    this.relayTimer ??= setTimeout(() => this.relayNow(), this.relayEveryMs)
    return { ok: true }
  }

  private relayNow(): void {
    this.relayTimer = undefined
    if (this.queue.length === 0) return
    const ops = this.queue
    this.queue = []
    this.options.relay({ t: 'draw', round: this.round, ops })
  }

  views(): DrawingView[] {
    return [...this.drawings.values()].map((d) => ({ participantId: d.participantId, strokes: d.strokes }))
  }

  viewOf(participantId: string): DrawingView[] {
    const d = this.drawings.get(participantId)
    return d ? [{ participantId, strokes: d.strokes }] : []
  }

  /** Persists every changed drawing. Calls are serialised. */
  flush(): Promise<void> {
    this.saving = this.saving.then(async () => {
      if (this.dirty.size === 0) return
      const ids = [...this.dirty]
      this.dirty.clear()
      const items = ids.map((id) => this.drawings.get(id)).filter((d): d is Drawing => !!d)
      try {
        await (await this.options.repo()).saveMany(this.game, items)
        this.options.onSaved?.(items.length)
      } catch (err) {
        for (const id of ids) this.dirty.add(id) // retry on the next tick
        throw err
      }
    })
    return this.saving
  }

  /** Stops the timers after relaying and saving what is pending. */
  async close(): Promise<void> {
    clearInterval(this.saveTimer)
    clearTimeout(this.relayTimer)
    this.relayNow()
    await this.flush()
  }
}
