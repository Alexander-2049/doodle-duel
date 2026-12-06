import type { Collection, Db } from 'mongodb'
import type { RoomState } from '../domain/room'

/** Rooms of anonymous games are deleted 30 days after creation (TTL index, spec §8). */
export const ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000

export interface RoomDoc extends RoomState {
  /** true while the room is not finished; the code is unique among active rooms. */
  active: boolean
  expiresAt: Date
  updatedAt: Date
}

export class DuplicateRoomCodeError extends Error {}

export function roomsCollection(db: Db): Collection<RoomDoc> {
  return db.collection<RoomDoc>('rooms')
}

export async function ensureRoomIndexes(db: Db): Promise<void> {
  const rooms = roomsCollection(db)
  await rooms.createIndexes([
    { key: { code: 1 }, name: 'code_unique_active', unique: true, partialFilterExpression: { active: true } },
    { key: { expiresAt: 1 }, name: 'ttl_expiresAt', expireAfterSeconds: 0 },
    { key: { 'participants.tokenHash': 1 }, name: 'participant_token' },
    { key: { code: 1, createdAt: 1 }, name: 'game' },
    {
      key: { ownerId: 1, createdAt: -1 },
      name: 'owner_games',
      partialFilterExpression: { ownerId: { $type: 'string' } },
    },
  ])
}

const toDoc = (room: RoomState): RoomDoc => ({
  ...room,
  active: room.status !== 'finished',
  expiresAt: new Date(room.createdAt + ROOM_TTL_MS),
  updatedAt: new Date(),
})

const fromDoc = ({
  _id: _ignored,
  active: _a,
  expiresAt: _e,
  updatedAt: _u,
  ...room
}: RoomDoc & { _id?: unknown }): RoomState => room

export function createRoomsRepository(db: Db) {
  const rooms = roomsCollection(db)
  return {
    async insert(room: RoomState): Promise<void> {
      try {
        await rooms.insertOne(toDoc(room))
      } catch (err) {
        if ((err as { code?: number }).code === 11000) throw new DuplicateRoomCodeError(room.code)
        throw err
      }
    },

    async findActive(code: string): Promise<RoomState | null> {
      const doc = await rooms.findOne({ code, active: true })
      return doc ? fromDoc(doc) : null
    },

    /** Any game, running or finished, by its code and creation time (the gallery outlives the room code). */
    async findGame(code: string, createdAt: number): Promise<RoomState | null> {
      const doc = await rooms.findOne({ code, createdAt })
      return doc ? fromDoc(doc) : null
    },

    /** Hides or shows a drawing of a game that is not in memory any more (finished games). */
    async setDrawingHidden(code: string, createdAt: number, key: string, hidden: boolean): Promise<void> {
      await rooms.updateOne(
        { code, createdAt },
        hidden ? { $addToSet: { hiddenDrawings: key } } : { $pull: { hiddenDrawings: key } },
      )
    },

    /** Games, finished games, players and the most drawn prompts since `since` (one $facet aggregation). */
    async siteStats(since: Date) {
      const [r] = await rooms
        .aggregate<{
          totals: { games: number; finished: number; players: number }[]
          topPrompts: { prompt: string; games: number }[]
        }>([
          { $match: { createdAt: { $gte: since.getTime() } } },
          {
            $facet: {
              totals: [
                {
                  $group: {
                    _id: null,
                    games: { $sum: { $cond: [{ $gt: ['$round', 0] }, 1, 0] } },
                    finished: { $sum: { $cond: [{ $eq: ['$status', 'finished'] }, 1, 0] } },
                    players: { $sum: { $size: '$participants' } },
                  },
                },
                { $project: { _id: 0 } },
              ],
              topPrompts: [
                { $unwind: '$usedPrompts' },
                { $group: { _id: '$usedPrompts', games: { $sum: 1 } } },
                { $sort: { games: -1, _id: 1 } },
                { $limit: 5 },
                { $project: { _id: 0, prompt: '$_id', games: 1 } },
              ],
            },
          },
        ])
        .toArray()
      return {
        games: r?.totals[0]?.games ?? 0,
        finished: r?.totals[0]?.finished ?? 0,
        players: r?.totals[0]?.players ?? 0,
        topPrompts: r?.topPrompts ?? [],
      }
    },

    /**
     * "My games" (AC4.2): the account's games, newest first, with numbers joined from the drawings and votes
     * collections ($lookup) and the winner picked inside the pipeline ($sortArray).
     */
    async findByOwner(ownerId: string, limit = 50) {
      return rooms
        .aggregate<{
          code: string
          createdAt: number
          status: RoomState['status']
          rounds: number
          participants: number
          drawings: number
          votes: number
          winner: string | null
        }>([
          { $match: { ownerId } },
          { $sort: { createdAt: -1 } },
          { $limit: limit },
          {
            $lookup: {
              from: 'drawings',
              let: { code: '$code', created: '$createdAt' },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [{ $eq: ['$roomCode', '$$code'] }, { $eq: ['$roomCreatedAt', '$$created'] }],
                    },
                    blank: false,
                  },
                },
                { $count: 'n' },
              ],
              as: 'drawingCount',
            },
          },
          {
            $lookup: {
              from: 'votes',
              let: { code: '$code', created: '$createdAt' },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [{ $eq: ['$roomCode', '$$code'] }, { $eq: ['$roomCreatedAt', '$$created'] }],
                    },
                  },
                },
                { $count: 'n' },
              ],
              as: 'voteCount',
            },
          },
          {
            $addFields: {
              best: {
                $first: { $sortArray: { input: '$participants', sortBy: { score: -1, joinedAt: 1 } } },
              },
            },
          },
          {
            $project: {
              _id: 0,
              code: 1,
              createdAt: 1,
              status: 1,
              rounds: '$round',
              participants: { $size: '$participants' },
              drawings: { $ifNull: [{ $first: '$drawingCount.n' }, 0] },
              votes: { $ifNull: [{ $first: '$voteCount.n' }, 0] },
              winner: { $cond: [{ $gt: ['$best.score', 0] }, '$best.nickname', null] },
            },
          },
        ])
        .toArray()
    },

    /** Account deleted: its games stay (other people played them) but no longer point to it. */
    async forgetOwner(ownerId: string): Promise<void> {
      await rooms.updateMany({ ownerId }, { $set: { ownerId: null } })
    },

    /** Persists the whole room state (rooms are small; the RoomManager serialises writes per room). */
    async save(room: RoomState): Promise<void> {
      await rooms.replaceOne({ code: room.code, createdAt: room.createdAt }, toDoc(room))
    },
  }
}

export type RoomsRepository = ReturnType<typeof createRoomsRepository>
