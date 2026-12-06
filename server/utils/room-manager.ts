import { RoomManager } from '../realtime/room-manager'
import { createRoomsRepository, ensureRoomIndexes, type RoomsRepository } from '../repositories/rooms'

let manager: RoomManager | null = null
let repoPromise: Promise<RoomsRepository> | null = null

async function roomsRepo(): Promise<RoomsRepository> {
  repoPromise ??= (async () => {
    const db = await useDb()
    await ensureRoomIndexes(db)
    return createRoomsRepository(db)
  })().catch((err: unknown) => {
    repoPromise = null
    throw err
  })
  return repoPromise
}

/** The process-wide RoomManager (single instance, ADR-0003). */
export function useRoomManager(): RoomManager {
  manager ??= new RoomManager({ repo: roomsRepo })
  return manager
}
