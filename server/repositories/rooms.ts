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

    /** Persists the whole room state (rooms are small; the RoomManager serialises writes per room). */
    async save(room: RoomState): Promise<void> {
      await rooms.replaceOne({ code: room.code, createdAt: room.createdAt }, toDoc(room))
    },
  }
}

export type RoomsRepository = ReturnType<typeof createRoomsRepository>
