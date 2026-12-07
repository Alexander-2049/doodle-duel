import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { RoomManager } from '../../server/realtime/room-manager'
import { createDrawingsRepository, ensureDrawingIndexes } from '../../server/repositories/drawings'
import { createRoomsRepository, ensureRoomIndexes } from '../../server/repositories/rooms'
import {
  createThemePacksRepository,
  ensureThemePackIndexes,
  themePacksCollection,
} from '../../server/repositories/theme-packs'
import { createVotesRepository, ensureVoteIndexes } from '../../server/repositories/votes'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`theme-packs-test-${Date.now()}`)
  await Promise.all([
    ensureThemePackIndexes(db),
    ensureRoomIndexes(db),
    ensureDrawingIndexes(db),
    ensureVoteIndexes(db),
  ])
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

describe('theme packs repository', () => {
  it('CRUD scoped to the owner: nobody reads, changes or deletes another account’s pack', async () => {
    const repo = createThemePacksRepository(db)
    const t0 = new Date(Date.now() - 120_000)
    const a = await repo.create('alice', { name: 'Space', prompts: ['Moon', 'Mars', 'Comet'] }, t0)
    await repo.create(
      'alice',
      { name: 'Food', prompts: ['Soup', 'Cake', 'Tea'] },
      new Date(Date.now() - 60_000),
    )
    await repo.create('bob', { name: 'Bob’s', prompts: ['x1', 'x2', 'x3'] })

    expect((await repo.listByOwner('alice')).map((p) => [p.name, p.count])).toEqual([
      ['Food', 3],
      ['Space', 3],
    ]) // newest first, without the texts
    expect(await repo.find(a.id, 'alice')).toMatchObject({
      name: 'Space',
      prompts: ['Moon', 'Mars', 'Comet'],
    })
    expect(await repo.find(a.id, 'bob')).toBeNull()
    expect(await repo.find('not-an-id', 'alice')).toBeNull()

    // Reorder + add + remove in one update; someone else cannot.
    expect(await repo.update(a.id, 'bob', { name: 'Hacked', prompts: ['a', 'b', 'c'] })).toBeNull()
    const updated = await repo.update(a.id, 'alice', { name: 'Space!', prompts: ['Comet', 'Moon', 'Sun'] })
    expect(updated).toMatchObject({ name: 'Space!', prompts: ['Comet', 'Moon', 'Sun'] })
    expect(updated!.updatedAt).toBeGreaterThan(t0.getTime())

    expect(await repo.delete(a.id, 'bob')).toBe(false)
    expect(await repo.delete(a.id, 'alice')).toBe(true)
    expect(await repo.countByOwner('alice')).toBe(1)
    await repo.deleteByOwner('alice')
    expect(await repo.countByOwner('alice')).toBe(0)
    expect(await themePacksCollection(db).countDocuments({ ownerId: 'bob' })).toBe(1)
  })

  it('a game keeps its copy of the prompts: its rounds use them, a later edit of the pack does not matter', async () => {
    const manager = new RoomManager({
      repo: () => Promise.resolve(createRoomsRepository(db)),
      drawings: () => Promise.resolve(createDrawingsRepository(db)),
      votes: () => Promise.resolve(createVotesRepository(db)),
    })
    const pool = ['Kitten ninja', 'Tiny king', 'Sad lamp']
    const room = await manager.createRoom({
      settings: RoomSettingsSchema.parse({ packId: '0123456789abcdef01234567' }),
      hostTokenHash: `h${Math.random()}`,
      prompts: pool,
    })
    for (const nick of ['Anna', 'Max']) {
      await manager.join(room.code, {
        nickname: nick,
        role: 'player',
        avatar: { seed: nick },
        tokenHash: `t-${nick}`,
      })
      await manager.attach(
        room.code,
        { id: `${nick}-${room.code}`, send: () => undefined } as never,
        'participant',
        `t-${nick}`,
      )
    }
    // The lobby may switch to another pack (the caller resolved it); after the start it may not.
    await manager.setPack(room.code, 'animals', async () => ['Panda chef', 'Frog king', 'Whale in a bathtub'])
    await expect(manager.setPack(room.code, 'nope', async () => null)).rejects.toMatchObject({
      code: 'pack_not_found',
    })
    // A slow pack lookup followed at once by "start": the start waits, the game uses the new pack.
    const slow = manager.setPack(room.code, '0123456789abcdef01234567', async (ownerId) => {
      expect(ownerId).toBeNull() // an anonymous host: only built-in packs would resolve in the real resolver
      await new Promise((r) => setTimeout(r, 50))
      return pool
    })
    await manager.start(room.code)
    await slow
    const state = (await manager.getState(room.code))!
    expect(pool).toContain(state.prompt)
    await expect(manager.setPack(room.code, 'classic', async () => ['a', 'b', 'c'])).rejects.toMatchObject({
      code: 'not_in_lobby',
    })
    // Saved with the room (a restart keeps the pool).
    const saved = await createRoomsRepository(db).findActive(room.code)
    expect(saved?.prompts).toEqual(pool)
    await manager.end(room.code)
  })
})
