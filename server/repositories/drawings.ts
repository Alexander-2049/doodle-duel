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

export type DrawingsRepository = ReturnType<typeof createDrawingsRepository>
