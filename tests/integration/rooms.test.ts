import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Peer } from 'crossws'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { createRoom, endGame } from '../../server/domain/room'
import {
  DuplicateRoomCodeError,
  createRoomsRepository,
  ensureRoomIndexes,
  roomsCollection,
} from '../../server/repositories/rooms'
import { RoomError, RoomManager } from '../../server/realtime/room-manager'
import { createDrawingsRepository } from '../../server/repositories/drawings'
import { createVotesRepository } from '../../server/repositories/votes'

const settings = RoomSettingsSchema.parse({})

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`rooms-test-${Date.now()}`)
  await ensureRoomIndexes(db)
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

describe('rooms repository (real MongoDB)', () => {
  it('creates the partial-unique, TTL and token indexes', async () => {
    const indexes = await roomsCollection(db).indexes()
    const byName = Object.fromEntries(indexes.map((i) => [i.name, i]))
    expect(byName.code_unique_active).toMatchObject({
      unique: true,
      partialFilterExpression: { active: true },
    })
    expect(byName.ttl_expiresAt).toMatchObject({ expireAfterSeconds: 0 })
    expect(byName.participant_token).toBeDefined()
  })

  it('rejects a second active room with the same code, but allows reuse after the first one finished', async () => {
    const repo = createRoomsRepository(db)
    const first = createRoom({ code: 'AAAA2', hostTokenHash: 'h1', settings, now: 1 })
    await repo.insert(first)
    await expect(
      repo.insert(createRoom({ code: 'AAAA2', hostTokenHash: 'h2', settings, now: 2 })),
    ).rejects.toBeInstanceOf(DuplicateRoomCodeError)

    await repo.save(endGame(first))
    expect(await repo.findActive('AAAA2')).toBeNull()
    await repo.insert(createRoom({ code: 'AAAA2', hostTokenHash: 'h3', settings, now: 3 }))
    expect(await repo.findActive('AAAA2')).toMatchObject({ hostTokenHash: 'h3', status: 'lobby' })
  })

  it('round-trips the room state without storage-only fields', async () => {
    const repo = createRoomsRepository(db)
    const room = createRoom({ code: 'BBBB3', hostTokenHash: 'h', settings, now: Date.now() })
    await repo.insert(room)
    const loaded = await repo.findActive('BBBB3')
    expect(loaded).toEqual(room)
    const raw = await roomsCollection(db).findOne({ code: 'BBBB3' })
    expect(raw?.expiresAt.getTime()).toBe(room.createdAt + 30 * 24 * 3600 * 1000)
  })
})

/** Minimal stand-in for a crossws peer that records what it was sent. */
function fakePeer(id: string) {
  const inbox: { t: string; [k: string]: unknown }[] = []
  const peer = { id, send: (data: string) => inbox.push(JSON.parse(data)) } as unknown as Peer
  return { peer, inbox }
}

describe('RoomManager with MongoDB', () => {
  const repo = () => Promise.resolve(createRoomsRepository(db))
  const drawings = () => Promise.resolve(createDrawingsRepository(db))
  const votes = () => Promise.resolve(createVotesRepository(db))

  it('persists joins and broadcasts presence to every connection of the room', async () => {
    let n = 0
    const manager = new RoomManager({ repo, drawings, votes, newId: () => `p${++n}`, disconnectGraceMs: 10 })
    const room = await manager.createRoom({ settings, hostTokenHash: 'host-hash' })

    const host = fakePeer('host')
    await manager.attach(room.code, host.peer, 'host', 'host-hash')
    expect(host.inbox[0]).toMatchObject({ t: 'snapshot', snapshot: { you: { kind: 'host' } } })

    await manager.join(room.code, {
      nickname: 'Anna',
      role: 'player',
      avatar: { seed: 'a' },
      tokenHash: 't-anna',
    })
    const anna = fakePeer('anna')
    await manager.attach(room.code, anna.peer, 'participant', 't-anna')

    const presence = host.inbox.filter((m) => m.t === 'participants').at(-1) as {
      participants: { connected: boolean }[]
    }
    expect(presence.participants).toEqual([expect.objectContaining({ nickname: 'Anna', connected: true })])

    // Persisted: a fresh manager (as after a restart) sees the participant, but offline.
    const restarted = new RoomManager({ repo, drawings, votes })
    const state = await restarted.getState(room.code)
    expect(state?.participants).toEqual([expect.objectContaining({ nickname: 'Anna', connected: false })])

    // Closing the socket marks the participant offline after the grace period.
    manager.detach(anna.peer)
    await new Promise((r) => setTimeout(r, 60))
    expect((await manager.getState(room.code))?.participants[0]?.connected).toBe(false)
  })

  it('serialises concurrent joins so no participant is lost', async () => {
    let n = 0
    const manager = new RoomManager({ repo, drawings, votes, newId: () => `c${++n}` })
    const room = await manager.createRoom({ settings, hostTokenHash: 'h' })
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        manager.join(room.code, {
          nickname: `Player${i}`,
          role: 'player',
          avatar: { seed: `${i}` },
          tokenHash: `t${i}`,
        }),
      ),
    )
    const stored = await createRoomsRepository(db).findActive(room.code)
    expect(stored?.participants).toHaveLength(12)
  })

  it('refuses the host screen without the host token and unknown participants', async () => {
    const manager = new RoomManager({ repo, drawings, votes })
    const room = await manager.createRoom({ settings, hostTokenHash: 'right' })
    await expect(manager.attach(room.code, fakePeer('x').peer, 'host', 'wrong')).rejects.toMatchObject({
      code: 'not_host',
    })
    await expect(manager.attach(room.code, fakePeer('y').peer, 'participant', 'nope')).rejects.toBeInstanceOf(
      RoomError,
    )
    await expect(manager.attach('ZZZZZ', fakePeer('z').peer, 'host', 'right')).rejects.toMatchObject({
      status: 404,
    })
  })
})
