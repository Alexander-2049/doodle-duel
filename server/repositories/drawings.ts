import type { Collection, Db } from 'mongodb'
import type { Stroke } from '#shared/schemas/drawing'
import { isBlank, type Drawing } from '../domain/drawing'

export const DRAWING_TTL_MS = 30 * 24 * 60 * 60 * 1000

/** Identifies one game: room codes are reused after a game ends, so the creation time is part of the key. */
export interface GameKey {
  roomCode: string
  roomCreatedAt: number
}

export interface DrawingDoc extends GameKey {
  round: number
  participantId: string
  strokes: Stroke[]
  pointCount: number
  blank: boolean
  /** Filled in by the game loop (step 07) and moderation (step 11). */
  wins: number
  hidden: boolean
  updatedAt: Date
  expiresAt: Date
}

export function drawingsCollection(db: Db): Collection<DrawingDoc> {
  return db.collection<DrawingDoc>('drawings')
}

export async function ensureDrawingIndexes(db: Db): Promise<void> {
  await drawingsCollection(db).createIndexes([
    {
      key: { roomCode: 1, roomCreatedAt: 1, round: 1, participantId: 1 },
      name: 'one_drawing_per_player_per_round',
      unique: true,
    },
    { key: { expiresAt: 1 }, name: 'ttl_expiresAt', expireAfterSeconds: 0 },
    // Site statistics by day.
    { key: { updatedAt: 1 }, name: 'updatedAt' },
  ])
}

export function createDrawingsRepository(db: Db) {
  const drawings = drawingsCollection(db)
  return {
    /** Upserts the full stroke list of each drawing (drawings are small, writes are batched by the caller). */
    async saveMany(game: GameKey, items: Drawing[], now = new Date()): Promise<void> {
      if (items.length === 0) return
      await drawings.bulkWrite(
        items.map((d) => ({
          updateOne: {
            filter: { ...game, round: d.round, participantId: d.participantId },
            update: {
              $set: { strokes: d.strokes, pointCount: d.pointCount, blank: isBlank(d), updatedAt: now },
              $setOnInsert: {
                wins: 0,
                hidden: false,
                expiresAt: new Date(game.roomCreatedAt + DRAWING_TTL_MS),
              },
            },
            upsert: true,
          },
        })),
        { ordered: false },
      )
    },

    async findRound(game: GameKey, round: number): Promise<Drawing[]> {
      const docs = await drawings.find({ ...game, round }).toArray()
      return docs.map((d) => ({
        participantId: d.participantId,
        round: d.round,
        strokes: d.strokes,
        pointCount: d.pointCount,
      }))
    },

    /** Marks a drawing hidden or visible (host moderation); returns false when there is no such drawing. */
    async setHidden(game: GameKey, round: number, participantId: string, hidden: boolean): Promise<boolean> {
      const r = await drawings.updateOne({ ...game, round, participantId }, { $set: { hidden } })
      return r.matchedCount > 0
    },

    /** Drawings for the gallery: no blank ones, newest round first, then the most wins. */
    async findGallery(game: GameKey, f: GalleryFilter) {
      return drawings
        .find(
          {
            ...game,
            blank: false,
            round: f.round === undefined ? { $lte: f.maxRound } : Math.min(f.round, f.maxRound),
            ...(f.participantId ? { participantId: f.participantId } : {}),
            ...(f.includeHidden ? {} : { hidden: false }),
          },
          { projection: { _id: 0, round: 1, participantId: 1, strokes: 1, wins: 1, hidden: 1 } },
        )
        .sort({ round: 1, wins: -1, participantId: 1 })
        .limit(500)
        .toArray()
    },

    /** Per-round and per-player numbers of visible drawings, in one aggregation ($facet). */
    async aggregateGame(game: GameKey, maxRound: number): Promise<DrawingAggregates> {
      const [r] = await drawings
        .aggregate<{
          totals: { drawings: number; strokes: number }[]
          perRound: { round: number; drawings: number }[]
          perPlayer: { participantId: string; drawings: number; wins: number }[]
        }>([
          { $match: { ...game, blank: false, hidden: false, round: { $lte: maxRound } } },
          {
            $facet: {
              totals: [
                { $group: { _id: null, drawings: { $sum: 1 }, strokes: { $sum: { $size: '$strokes' } } } },
                { $project: { _id: 0 } },
              ],
              perRound: [
                { $group: { _id: '$round', drawings: { $sum: 1 } } },
                { $project: { _id: 0, round: '$_id', drawings: 1 } },
                { $sort: { round: 1 } },
              ],
              perPlayer: [
                { $group: { _id: '$participantId', drawings: { $sum: 1 }, wins: { $sum: '$wins' } } },
                { $project: { _id: 0, participantId: '$_id', drawings: 1, wins: 1 } },
                { $sort: { wins: -1, participantId: 1 } },
              ],
            },
          },
        ])
        .toArray()
      return {
        drawings: r?.totals[0]?.drawings ?? 0,
        strokes: r?.totals[0]?.strokes ?? 0,
        perRound: r?.perRound ?? [],
        perPlayer: r?.perPlayer ?? [],
      }
    },

    /** Non-blank drawings per day since `since` (site statistics). */
    async perDay(since: Date): Promise<{ day: string; drawings: number }[]> {
      return drawings
        .aggregate<{ day: string; drawings: number }>([
          { $match: { blank: false, updatedAt: { $gte: since } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$updatedAt' } },
              drawings: { $sum: 1 },
            },
          },
          { $project: { _id: 0, day: '$_id', drawings: 1 } },
          { $sort: { day: 1 } },
        ])
        .toArray()
    },

    async countVisible(): Promise<number> {
      return drawings.countDocuments({ blank: false })
    },

    /** Stores how many duels each drawing of a round won (gallery and stats, step 11). */
    async setWins(game: GameKey, round: number, wins: Map<string, number>): Promise<void> {
      if (wins.size === 0) return
      await drawings.bulkWrite(
        [...wins].map(([participantId, w]) => ({
          updateOne: { filter: { ...game, round, participantId }, update: { $set: { wins: w } } },
        })),
        { ordered: false },
      )
    },
  }
}

export interface GalleryFilter {
  /** Only rounds up to this one (later rounds are still running). */
  maxRound: number
  round?: number
  participantId?: string
  includeHidden: boolean
}

export interface DrawingAggregates {
  drawings: number
  strokes: number
  perRound: { round: number; drawings: number }[]
  perPlayer: { participantId: string; drawings: number; wins: number }[]
}

export type DrawingsRepository = ReturnType<typeof createDrawingsRepository>
