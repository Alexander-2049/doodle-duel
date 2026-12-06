import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Peer } from 'crossws'
import { BRUSH_SIZES, PALETTE } from '#shared/schemas/drawing'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { RoomManager } from '../../server/realtime/room-manager'
import { createDrawingsRepository, ensureDrawingIndexes } from '../../server/repositories/drawings'
import { createRoomsRepository, ensureRoomIndexes } from '../../server/repositories/rooms'
import {
  createUsersRepository,
  DuplicateEmailError,
  ensureUserIndexes,
} from '../../server/repositories/users'
import { createVotesRepository, ensureVoteIndexes } from '../../server/repositories/votes'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`accounts-test-${Date.now()}`)
  await Promise.all([
    ensureRoomIndexes(db),
    ensureDrawingIndexes(db),
    ensureVoteIndexes(db),
    ensureUserIndexes(db),
  ])
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

describe('users repository', () => {
  it('creates, finds and deletes an account; one account per email', async () => {
    const users = createUsersRepository(db)
    const anna = await users.create({ email: 'anna@example.com', name: 'Anna', passwordHash: 'h1' })
    expect(anna).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      name: 'Anna',
      email: 'anna@example.com',
    })
    await expect(
      users.create({ email: 'anna@example.com', name: 'Other', passwordHash: 'h2' }),
    ).rejects.toBeInstanceOf(DuplicateEmailError)
    expect((await users.findByEmail('anna@example.com'))?.passwordHash).toBe('h1')
    expect(await users.findById(anna.id)).toEqual(anna)
    expect(await users.findById('not-an-object-id')).toBeNull()
    expect(await users.delete(anna.id)).toBe(true)
    expect(await users.findByEmail('anna@example.com')).toBeNull()
    expect(await users.delete(anna.id)).toBe(false)
  })
})

describe('my games (aggregation with $lookup)', () => {
  it('lists the games an account hosted, newest first, with numbers and the winner', async () => {
    let now = 5_000_000
    let n = 0
    let seed = 99
    const manager = new RoomManager({
      repo: () => Promise.resolve(createRoomsRepository(db)),
      drawings: () => Promise.resolve(createDrawingsRepository(db)),
      votes: () => Promise.resolve(createVotesRepository(db)),
      now: () => now,
      newId: () => `u${++n}`,
      rng: () => (seed = (seed * 9301 + 49297) % 233280) / 233280,
      schedule: () => () => undefined,
      earlyEndDelayMs: 0,
    })
    const settings = RoomSettingsSchema.parse({ rounds: 1 })
    const mine = await manager.createRoom({ settings, hostTokenHash: 'h-a', ownerId: 'owner-1' })
    for (const nick of ['Anna', 'Max']) {
      await manager.join(mine.code, {
        nickname: nick,
        role: 'player',
        avatar: { seed: nick },
        tokenHash: `t-${nick}`,
      })
      // Online: a (fake) WebSocket connection.
      const peer = { id: `peer-${nick}`, send: () => undefined } as unknown as Peer
      await manager.attach(mine.code, peer, 'participant', `t-${nick}`)
    }
    await manager.start(mine.code)
    const ids = (await manager.getState(mine.code))!.participants.map((p) => p.id)
    for (const id of ids)
      manager.draw(mine.code, id, 1, {
        op: 'add',
        id: `s${id}`,
        color: PALETTE[0],
        width: BRUSH_SIZES[0],
        points: [
          [0.1, 0.1, 0],
          [0.5, 0.5, 20],
        ],
      })
    await manager.flushDrawings(mine.code)
    await manager.end(mine.code)

    now += 60_000
    const second = await manager.createRoom({ settings, hostTokenHash: 'h-b', ownerId: 'owner-1' })
    await manager.createRoom({ settings, hostTokenHash: 'h-c', ownerId: null }) // anonymous
    await manager.createRoom({ settings, hostTokenHash: 'h-d', ownerId: 'owner-2' }) // somebody else

    const rooms = createRoomsRepository(db)
    const games = await rooms.findByOwner('owner-1')
    expect(games.map((g) => g.code)).toEqual([second.code, mine.code])
    expect(games[1]).toMatchObject({
      status: 'finished',
      rounds: 1,
      participants: 2,
      drawings: 2,
      votes: 0,
      winner: null, // nobody scored: no duels were judged
    })
    expect(games[0]).toMatchObject({ status: 'lobby', rounds: 0, participants: 0, drawings: 0, winner: null })

    // Winner: the participant with the most points.
    const state = (await rooms.findGame(mine.code, mine.createdAt))!
    await rooms.save({
      ...state,
      participants: state.participants.map((p, i) => ({ ...p, score: i === 1 ? 300 : 100 })),
    })
    expect((await rooms.findByOwner('owner-1'))[1]?.winner).toBe('Max')

    // Account deleted: its games stay but are nobody's any more.
    await rooms.forgetOwner('owner-1')
    expect(await rooms.findByOwner('owner-1')).toEqual([])
    expect(await rooms.findGame(mine.code, mine.createdAt)).toMatchObject({ ownerId: null })
  })
})
