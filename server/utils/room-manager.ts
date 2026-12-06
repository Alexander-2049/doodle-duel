import { RoomManager } from '../realtime/room-manager'
import { createRoomsRepository, ensureRoomIndexes, type RoomsRepository } from '../repositories/rooms'
import {
  createDrawingsRepository,
  ensureDrawingIndexes,
  type DrawingsRepository,
} from '../repositories/drawings'
import { createVotesRepository, ensureVoteIndexes, type VotesRepository } from '../repositories/votes'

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

let drawingsPromise: Promise<DrawingsRepository> | null = null
async function drawingsRepo(): Promise<DrawingsRepository> {
  drawingsPromise ??= (async () => {
    const db = await useDb()
    await ensureDrawingIndexes(db)
    return createDrawingsRepository(db)
  })().catch((err: unknown) => {
    drawingsPromise = null
    throw err
  })
  return drawingsPromise
}

let votesPromise: Promise<VotesRepository> | null = null
async function votesRepo(): Promise<VotesRepository> {
  votesPromise ??= (async () => {
    const db = await useDb()
    await ensureVoteIndexes(db)
    return createVotesRepository(db)
  })().catch((err: unknown) => {
    votesPromise = null
    throw err
  })
  return votesPromise
}

/** The process-wide RoomManager (single instance, ADR-0003). */
export function useRoomManager(): RoomManager {
  manager ??= new RoomManager({ repo: roomsRepo, drawings: drawingsRepo, votes: votesRepo })
  return manager
}

/** The repositories for read-only REST handlers (gallery, statistics). */
export const useRepositories = () => ({ rooms: roomsRepo, drawings: drawingsRepo, votes: votesRepo })
