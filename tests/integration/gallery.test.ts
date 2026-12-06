import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Peer } from 'crossws'
import { BRUSH_SIZES, PALETTE, type DrawOp } from '#shared/schemas/drawing'
import type { Duel, RoundResults } from '#shared/schemas/game'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { RoomManager } from '../../server/realtime/room-manager'
import { createDrawingsRepository, ensureDrawingIndexes } from '../../server/repositories/drawings'
import { createRoomsRepository, ensureRoomIndexes } from '../../server/repositories/rooms'
import { createVotesRepository, ensureVoteIndexes } from '../../server/repositories/votes'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`gallery-test-${Date.now()}`)
  await Promise.all([ensureRoomIndexes(db), ensureDrawingIndexes(db), ensureVoteIndexes(db)])
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

type Msg = { t: string; [k: string]: unknown }
const last = (inbox: Msg[], t: string) => [...inbox].reverse().find((m) => m.t === t)
const settle = () => new Promise((r) => setTimeout(r, 30))
const line = (id: string, n = 2): DrawOp => ({
  op: 'add',
  id,
  color: PALETTE[0],
  width: BRUSH_SIZES[1],
  points: Array.from({ length: n }, (_, i) => [0.1 + i * 0.05, 0.2, i * 10] as [number, number, number]),
})

let seed = 7
async function liveGame() {
  const timers: (() => void)[] = []
  let n = 0
  // A small LCG: deterministic, but a different sequence (and room code) for every game.
  let x = (seed += 1013)
  const manager = new RoomManager({
    repo: () => Promise.resolve(createRoomsRepository(db)),
    drawings: () => Promise.resolve(createDrawingsRepository(db)),
    votes: () => Promise.resolve(createVotesRepository(db)),
    now: () => 1_000_000,
    newId: () => `p${++n}`,
    rng: () => (x = (x * 9301 + 49297) % 233280) / 233280,
    schedule: (fn) => {
      timers.push(fn)
      return () => timers.splice(timers.indexOf(fn), 1)
    },
    earlyEndDelayMs: 0,
  })
  const room = await manager.createRoom({
    settings: RoomSettingsSchema.parse({ rounds: 1, drawSec: 60, voteSec: 20, resultsSec: 10 }),
    hostTokenHash: `h${Math.random()}`,
  })
  const hostInbox: Msg[] = []
  const peer = (id: string, inbox: Msg[]) =>
    ({ id, send: (d: string) => inbox.push(JSON.parse(d)) }) as unknown as Peer
  await manager.attach(room.code, peer(`host-${room.code}`, hostInbox), 'host', room.hostTokenHash)
  const people: Record<string, { id: string; inbox: Msg[] }> = {}
  for (const nick of ['Anna', 'Max', 'Kate', 'Ivo']) {
    const p = await manager.join(room.code, {
      nickname: nick,
      role: 'player',
      avatar: { seed: nick },
      tokenHash: `t-${nick}-${room.code}`,
    })
    const inbox: Msg[] = []
    await manager.attach(
      room.code,
      peer(`${nick}-${room.code}`, inbox),
      'participant',
      `t-${nick}-${room.code}`,
    )
    people[nick] = { id: p.id, inbox }
  }
  await manager.start(room.code)
  return { manager, room, hostInbox, people, fireTimer: () => timers.shift()?.() }
}

describe('moderation during a live game', () => {
  it('a drawing hidden during voting leaves the duels at once and scores nothing', async () => {
    const { manager, room, hostInbox, people, fireTimer } = await liveGame()
    const { code, createdAt } = room
    for (const [nick, p] of Object.entries(people)) manager.draw(code, p.id, 1, line(nick.toLowerCase(), 3))
    fireTimer()
    await settle()
    expect((await manager.getState(code))?.status).toBe('voting')

    const anna = people.Anna!.id
    // Somebody is looking at a duel with Anna's drawing right now.
    const before = Object.entries(people)
      .filter(([nick]) => nick !== 'Anna')
      .map(([, p]) => (last(p.inbox, 'duel') as { duel: Duel }).duel)
    expect(await manager.hideDrawing(code, createdAt, 1, anna, true)).toBe(true)
    await settle()

    // Everyone's next duel is without Anna's drawing; the projector knows it is hidden.
    const annaDrawingIds = new Set(
      before
        .flatMap((d) => [d.left, d.right])
        .filter((side) => side.strokes[0]?.id === 'anna')
        .map((s) => s.drawingId),
    )
    expect(annaDrawingIds.size).toBe(1)
    for (const [, p] of Object.entries(people)) {
      const d = (last(p.inbox, 'duel') as { duel: Duel | null }).duel
      if (d) expect(annaDrawingIds.has(d.left.drawingId) || annaDrawingIds.has(d.right.drawingId)).toBe(false)
    }
    expect(last(hostInbox, 'phase')).toMatchObject({ phase: { hidden: [anna] } })

    // Vote everything that is left.
    for (let guard = 0; guard < 20; guard++) {
      let voted = false
      for (const p of Object.values(people)) {
        const d = (last(p.inbox, 'duel') as { duel: Duel | null }).duel
        if (!d) continue
        await manager.vote(code, p.id, d.pairKey, d.left.drawingId)
        voted = true
      }
      if (!voted) break
      await settle()
    }
    await settle()
    const results = (last(hostInbox, 'results') as { results: RoundResults }).results
    expect(results.leaderboard.find((r) => r.participantId === anna)?.score ?? 0).toBe(0)
    await manager.flushDrawings(code)

    // MongoDB: the flag is on the drawing; the gallery leaves it out unless the host asks.
    const drawings = createDrawingsRepository(db)
    const game = { roomCode: code, roomCreatedAt: createdAt }
    const all = await drawings.findGallery(game, { maxRound: 1, includeHidden: true })
    expect(all).toHaveLength(4)
    expect(all.find((d) => d.participantId === anna)?.hidden).toBe(true)
    const visible = await drawings.findGallery(game, { maxRound: 1, includeHidden: false })
    expect(visible.map((d) => d.participantId)).not.toContain(anna)
    expect(await drawings.findGallery(game, { maxRound: 0, includeHidden: true })).toHaveLength(0)
    expect(
      await drawings.findGallery(game, { maxRound: 1, participantId: people.Max!.id, includeHidden: false }),
    ).toHaveLength(1)

    // Aggregation: the hidden drawing does not count.
    const agg = await drawings.aggregateGame(game, 1)
    expect(agg).toMatchObject({ drawings: 3, strokes: 3, perRound: [{ round: 1, drawings: 3 }] })
    expect(agg.perPlayer.map((p) => p.participantId)).not.toContain(anna)
    expect(agg.perPlayer.reduce((s, p) => s + p.wins, 0)).toBe(results.totalVotes)

    // Rounds that are not played cannot be moderated.
    await expect(manager.hideDrawing(code, createdAt, 2, anna, true)).rejects.toMatchObject({
      code: 'no_such_round',
    })
    // A different game with the same code is not this one.
    expect(await manager.hideDrawing(code, createdAt + 1, 1, anna, false)).toBe(false)
  })
})

describe('gallery and statistics repositories', () => {
  const game = { roomCode: 'STATS', roomCreatedAt: 42 }

  it('finds the closest duel and leaves hidden drawings out of it', async () => {
    const votes = createVotesRepository(db)
    const v = (voterId: string, round: number, winnerId: string, loserId: string) => ({
      voterId,
      round,
      winnerId,
      loserId,
      pairKey: [winnerId, loserId].sort().join('~'),
    })
    await votes.insertMany(game, [
      // round 1: a~b 2:1 (gap 1, 3 votes), a~c 3:0 (gap 3)
      v('v1', 1, 'a', 'b'),
      v('v2', 1, 'a', 'b'),
      v('v3', 1, 'b', 'a'),
      v('v1', 1, 'a', 'c'),
      v('v2', 1, 'a', 'c'),
      v('v3', 1, 'a', 'c'),
      // round 2: d~e 2:2 (gap 0) — the closest
      v('v1', 2, 'd', 'e'),
      v('v2', 2, 'd', 'e'),
      v('v3', 2, 'e', 'd'),
      v('v4', 2, 'e', 'd'),
    ])
    const r = await votes.aggregateGame(game, 2)
    expect(r.perRound).toEqual([
      { round: 1, votes: 6 },
      { round: 2, votes: 4 },
    ])
    expect(r.perVoter.find((x) => x.voterId === 'v1')?.judged).toBe(3)
    expect(r.closest).toMatchObject({ round: 2, pairKey: 'd~e' })
    expect(r.closest?.split.map((s) => s.votes)).toEqual([2, 2])

    // Hide e's drawing of round 2 → the closest duel is a~b of round 1.
    expect((await votes.aggregateGame(game, 2, ['2:e'])).closest).toMatchObject({ round: 1, pairKey: 'a~b' })
    // Only finished rounds count.
    expect((await votes.aggregateGame(game, 1)).perRound).toHaveLength(1)
  })

  it('hides a drawing of a finished game in the room document and counts site statistics', async () => {
    const rooms = createRoomsRepository(db)
    const { manager, room } = await liveGame()
    await manager.end(room.code)
    expect(await rooms.findGame(room.code, room.createdAt)).toMatchObject({ status: 'finished' })
    expect(await rooms.findGame(room.code, room.createdAt + 1)).toBeNull()

    await rooms.setDrawingHidden(room.code, room.createdAt, '1:p1', true)
    await rooms.setDrawingHidden(room.code, room.createdAt, '1:p1', true)
    expect((await rooms.findGame(room.code, room.createdAt))?.hiddenDrawings).toEqual(['1:p1'])
    await rooms.setDrawingHidden(room.code, room.createdAt, '1:p1', false)
    expect((await rooms.findGame(room.code, room.createdAt))?.hiddenDrawings).toEqual([])

    const site = await rooms.siteStats(new Date(0))
    expect(site.games).toBeGreaterThanOrEqual(2)
    expect(site.finished).toBeGreaterThanOrEqual(1)
    expect(site.players).toBeGreaterThanOrEqual(8)
    expect(site.topPrompts.length).toBeGreaterThan(0)
    expect(site.topPrompts[0]).toMatchObject({ prompt: expect.any(String), games: expect.any(Number) })

    const perDay = await createDrawingsRepository(db).perDay(new Date(0))
    expect(perDay.reduce((s, d) => s + d.drawings, 0)).toBeGreaterThanOrEqual(4)
    expect((await createVotesRepository(db).perDay(new Date(0))).length).toBeGreaterThan(0)
  })
})
