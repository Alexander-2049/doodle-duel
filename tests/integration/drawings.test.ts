import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Peer } from 'crossws'
import { BRUSH_SIZES, PALETTE, type DrawOp } from '#shared/schemas/drawing'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { RoomManager } from '../../server/realtime/room-manager'
import {
  createDrawingsRepository,
  drawingsCollection,
  ensureDrawingIndexes,
} from '../../server/repositories/drawings'
import { createRoomsRepository, ensureRoomIndexes } from '../../server/repositories/rooms'
import { createVotesRepository } from '../../server/repositories/votes'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`drawings-test-${Date.now()}`)
  await ensureRoomIndexes(db)
  await ensureDrawingIndexes(db)
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

function fakePeer(id: string) {
  const inbox: { t: string; [k: string]: unknown }[] = []
  return { peer: { id, send: (d: string) => inbox.push(JSON.parse(d)) } as unknown as Peer, inbox }
}
const line = (id: string, from: number): DrawOp => ({
  op: 'add',
  id,
  color: PALETTE[6],
  width: BRUSH_SIZES[1],
  points: [
    [from, 0.2, 0],
    [from + 0.1, 0.3, 16],
  ],
})

async function startedRoom(clock: { now: number }) {
  let n = 0
  const deps = {
    repo: () => Promise.resolve(createRoomsRepository(db)),
    drawings: () => Promise.resolve(createDrawingsRepository(db)),
    votes: () => Promise.resolve(createVotesRepository(db)),
    now: () => clock.now,
    newId: () => `p${++n}`,
  }
  const manager = new RoomManager(deps)
  const room = await manager.createRoom({
    settings: RoomSettingsSchema.parse({ drawSec: 60 }),
    hostTokenHash: 'h',
  })
  const host = fakePeer('host')
  await manager.attach(room.code, host.peer, 'host', 'h')
  for (const [nick, role] of [
    ['Anna', 'player'],
    ['Max', 'player'],
    ['Vera', 'voter'],
  ] as const) {
    await manager.join(room.code, { nickname: nick, role, avatar: { seed: nick }, tokenHash: `t-${nick}` })
    await manager.attach(room.code, fakePeer(nick).peer, 'participant', `t-${nick}`)
  }
  await manager.start(room.code)
  return { manager, code: room.code, host, deps }
}

describe('drawing through the RoomManager (real MongoDB)', () => {
  it('relays edits to host screens in batches and persists them', async () => {
    const clock = { now: 1_000_000 }
    const { manager, code, host } = await startedRoom(clock)

    manager.draw(code, 'p1', 1, line('a', 0.1))
    manager.draw(code, 'p1', 1, line('a', 0.3)) // same stroke continues
    manager.draw(code, 'p2', 1, line('x', 0.5))
    await new Promise((r) => setTimeout(r, 80))

    const relayed = host.inbox.filter((m) => m.t === 'draw')
    expect(relayed).toHaveLength(1) // three edits, one message
    expect((relayed[0] as { ops: unknown[] }).ops).toHaveLength(3)

    await manager.flushDrawings(code)
    const docs = await drawingsCollection(db).find({ roomCode: code }).sort({ participantId: 1 }).toArray()
    expect(docs.map((d) => [d.participantId, d.round, d.strokes[0]?.points.length, d.blank])).toEqual([
      ['p1', 1, 4, false],
      ['p2', 1, 2, false],
    ])
  })

  it('checks who may draw and when', async () => {
    const clock = { now: 2_000_000 }
    const { manager, code } = await startedRoom(clock)
    expect(() => manager.draw(code, 'p3', 1, line('a', 0))).toThrow(
      expect.objectContaining({ code: 'not_a_player' }),
    )
    expect(() => manager.draw(code, 'p1', 2, line('a', 0))).toThrow(
      expect.objectContaining({ code: 'not_drawing_now' }),
    )
    clock.now += 60_000 + 1000 // within the late grace period
    expect(() => manager.draw(code, 'p1', 1, line('a', 0))).not.toThrow()
    clock.now += 1000
    expect(() => manager.draw(code, 'p1', 1, line('b', 0))).toThrow(
      expect.objectContaining({ code: 'time_is_up' }),
    )
  })

  it('after a restart the drawings come back from MongoDB (host gets all, a player only their own)', async () => {
    const clock = { now: 3_000_000 }
    const { manager, code, deps } = await startedRoom(clock)
    manager.draw(code, 'p1', 1, line('a', 0.1))
    manager.draw(code, 'p2', 1, line('b', 0.2))
    await manager.flushDrawings(code)

    const restarted = new RoomManager(deps)
    const host = fakePeer('host2')
    await restarted.attach(code, host.peer, 'host', 'h')
    const snap = host.inbox[0] as { snapshot: { drawings: { participantId: string }[] } }
    expect(snap.snapshot.drawings.map((d) => d.participantId).sort()).toEqual(['p1', 'p2'])

    const anna = fakePeer('anna2')
    await restarted.attach(code, anna.peer, 'participant', 't-Anna')
    const mine = anna.inbox[0] as { snapshot: { drawings: { participantId: string }[] } }
    expect(mine.snapshot.drawings.map((d) => d.participantId)).toEqual(['p1'])
  })
})
