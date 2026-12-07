import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Peer } from 'crossws'
import { BRUSH_SIZES, PALETTE, type DrawOp } from '#shared/schemas/drawing'
import { POINTS_PER_WIN, type Duel, type RoundResults } from '#shared/schemas/game'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { RoomManager } from '../../server/realtime/room-manager'
import {
  createDrawingsRepository,
  drawingsCollection,
  ensureDrawingIndexes,
} from '../../server/repositories/drawings'
import { createRoomsRepository, ensureRoomIndexes } from '../../server/repositories/rooms'
import { createVotesRepository, ensureVoteIndexes, votesCollection } from '../../server/repositories/votes'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`game-loop-test-${Date.now()}`)
  await Promise.all([ensureRoomIndexes(db), ensureDrawingIndexes(db), ensureVoteIndexes(db)])
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

type Msg = { t: string; [k: string]: unknown }
function fakePeer(id: string) {
  const inbox: Msg[] = []
  return { peer: { id, send: (d: string) => inbox.push(JSON.parse(d)) } as unknown as Peer, inbox }
}
const last = (inbox: Msg[], t: string) => [...inbox].reverse().find((m) => m.t === t)

const line = (id: string): DrawOp => ({
  op: 'add',
  id,
  color: PALETTE[1],
  width: BRUSH_SIZES[2],
  points: [
    [0.2, 0.2, 0],
    [0.8, 0.8, 30],
  ],
})

/** A manual scheduler: phases end only when the test says so. */
function manualTimers() {
  const pending = new Set<{ fn: () => void; ms: number }>()
  return {
    schedule: (fn: () => void, ms: number) => {
      const t = { fn, ms }
      pending.add(t)
      return () => pending.delete(t)
    },
    get size() {
      return pending.size
    },
    get nextMs() {
      return [...pending][0]?.ms
    },
    fire() {
      const [t] = pending
      if (!t) throw new Error('no timer pending')
      pending.delete(t)
      t.fn()
    },
  }
}

const settle = () => new Promise((r) => setTimeout(r, 30))

async function game(rounds = 2) {
  const timers = manualTimers()
  const clock = { now: 1_000_000 }
  let n = 0
  const deps = {
    repo: () => Promise.resolve(createRoomsRepository(db)),
    drawings: () => Promise.resolve(createDrawingsRepository(db)),
    votes: () => Promise.resolve(createVotesRepository(db)),
    now: () => clock.now,
    newId: () => `p${++n}`,
    schedule: timers.schedule,
    earlyEndDelayMs: 0,
  }
  const manager = new RoomManager(deps)
  const room = await manager.createRoom({
    settings: RoomSettingsSchema.parse({ rounds, drawSec: 60, voteSec: 20, resultsSec: 10 }),
    hostTokenHash: `h${Date.now()}${Math.random()}`,
  })
  const host = fakePeer(`host-${room.code}`)
  await manager.attach(room.code, host.peer, 'host', room.hostTokenHash)
  const people: Record<string, { id: string; inbox: Msg[] }> = {}
  for (const [nick, role] of [
    ['Anna', 'player'],
    ['Max', 'player'],
    ['Kate', 'player'],
    ['Vera', 'voter'],
    ['Sam', 'spectator'],
  ] as const) {
    const p = await manager.join(room.code, {
      nickname: nick,
      role,
      avatar: { seed: nick },
      tokenHash: `t-${nick}-${room.code}`,
    })
    const peer = fakePeer(`${nick}-${room.code}`)
    await manager.attach(room.code, peer.peer, 'participant', `t-${nick}-${room.code}`)
    people[nick] = { id: p.id, inbox: peer.inbox }
  }
  await manager.start(room.code)
  return { manager, code: room.code, host, people, timers, clock, deps, hostHash: room.hostTokenHash }
}

/** Every voter answers duels (always picks the left drawing) until the server has nothing left for them. */
async function voteUntilDone(
  manager: RoomManager,
  code: string,
  people: Record<string, { id: string; inbox: Msg[] }>,
  who: string[],
) {
  for (let guard = 0; guard < 50; guard++) {
    let voted = false
    for (const nick of who) {
      const p = people[nick]!
      const msg = last(p.inbox, 'duel') as { duel: Duel | null } | undefined
      if (!msg?.duel) continue
      const before = p.inbox.length
      await manager.vote(code, p.id, msg.duel.pairKey, msg.duel.left.drawingId)
      expect(p.inbox.length).toBeGreaterThan(before) // the next duel (or "nothing left") arrives
      voted = true
    }
    if (!voted) return
    await settle()
  }
}

describe('game loop (real MongoDB, manual timers)', () => {
  it('runs drawing → voting → results → next round → finished', async () => {
    const { manager, code, host, people, timers } = await game(2)
    expect(timers.size).toBe(1)
    expect(timers.nextMs).toBe(60_000)

    for (const nick of ['Anna', 'Max', 'Kate'])
      manager.draw(code, people[nick]!.id, 1, line(`s${nick.toLowerCase()}`))
    timers.fire() // drawing time is up
    await settle()
    expect((await manager.getState(code))?.status).toBe('voting')

    // Players and voters get a duel; spectators do not. Nobody gets their own drawing (checked in the saved votes).
    for (const nick of ['Anna', 'Max', 'Kate', 'Vera'])
      expect(last(people[nick]!.inbox, 'duel')).toMatchObject({ duel: { pairKey: expect.any(String) } })
    expect(last(people.Sam!.inbox, 'duel')).toBeUndefined()

    await voteUntilDone(manager, code, people, ['Anna', 'Max', 'Kate', 'Vera'])
    // Anonymous voting (step 13): a vote never tells the voter who drew what.
    for (const nick of ['Anna', 'Max', 'Kate', 'Vera']) {
      expect(people[nick]!.inbox.some((m) => (m as { t: string }).t === 'reveal')).toBe(false)
      for (const m of people[nick]!.inbox.filter((x) => x.t === 'duel') as { duel: Duel | null }[]) {
        if (!m.duel) continue
        const text = JSON.stringify(m.duel)
        // Whole-token match: ids here are short ("p4"), and a random pairKey may contain those letters by chance.
        for (const other of Object.values(people))
          expect(text).not.toMatch(new RegExp(`(?<![A-Za-z0-9_-])${other.id}(?![A-Za-z0-9_-])`))
      }
    }
    // Everybody judged everything → voting ended early, no need to wait 20 s.
    await settle()
    const state = await manager.getState(code)
    expect(state?.status).toBe('results')
    const results = (last(host.inbox, 'results') as { results: RoundResults }).results
    expect(results.totalVotes).toBe(6)
    expect(results.leaderboard.reduce((sum, r) => sum + r.score, 0)).toBe(6 * POINTS_PER_WIN)
    expect(results.leaderboard).toHaveLength(3)
    expect(results.top.length).toBeGreaterThan(0)
    expect(results.top[0]!.strokes).toHaveLength(1)
    expect(last(host.inbox, 'votes')).toMatchObject({ progress: { votes: expect.any(Number), voters: 4 } })

    // Votes and wins reach MongoDB.
    await manager.flushDrawings(code)
    expect(await votesCollection(db).countDocuments({ roomCode: code })).toBe(6)
    // 3 drawings, own excluded → each author judged exactly 1 pair, Vera (voter only) all 3; never their own drawing.
    const saved = await votesCollection(db).find({ roomCode: code }).toArray()
    for (const nick of ['Anna', 'Max', 'Kate']) {
      const mine = saved.filter((v) => v.voterId === people[nick]!.id)
      expect(mine).toHaveLength(1)
      expect([mine[0]!.winnerId, mine[0]!.loserId]).not.toContain(people[nick]!.id)
    }
    expect(saved.filter((v) => v.voterId === people.Vera!.id)).toHaveLength(3)
    await settle()
    const wins = await drawingsCollection(db).find({ roomCode: code, round: 1 }).toArray()
    expect(wins.reduce((s, d) => s + d.wins, 0)).toBe(6)

    // A participant's snapshot during results carries the results.
    expect(timers.nextMs).toBe(10_000)
    timers.fire() // results → round 2
    await settle()
    const r2 = await manager.getState(code)
    expect(r2).toMatchObject({ status: 'drawing', round: 2 })
    expect(r2?.prompt).not.toBe(state?.prompt)

    // Round 2: only Anna draws → no voting ("no contest").
    manager.draw(code, people.Anna!.id, 2, line('a2'))
    await manager.pause(code)
    expect(timers.size).toBe(0) // the timer stops while paused
    await manager.resume(code)
    expect(timers.size).toBe(1)
    await manager.skip(code)
    await settle()
    const r2results = (last(host.inbox, 'results') as { results: RoundResults }).results
    expect(r2results).toMatchObject({ round: 2, isFinal: true, totalVotes: 0 })
    expect(r2results.events).toContainEqual({ type: 'no_contest' })

    timers.fire() // last results → finished
    await settle()
    expect((await manager.getState(code))?.status).toBe('finished')
    expect(last(host.inbox, 'phase')).toMatchObject({ phase: { status: 'finished' } })
  })

  it('rejects votes from spectators, outside voting and for a foreign duel', async () => {
    const { manager, code, people, timers } = await game()
    await expect(manager.vote(code, people.Vera!.id, 'a~b', 'a')).rejects.toMatchObject({
      code: 'not_voting_now',
    })
    for (const nick of ['Anna', 'Max']) manager.draw(code, people[nick]!.id, 1, line('x'))
    timers.fire()
    await settle()
    await expect(manager.vote(code, people.Sam!.id, 'a~b', 'a')).rejects.toMatchObject({
      code: 'not_a_voter',
    })
    await expect(manager.vote(code, people.Vera!.id, 'a~b', 'a')).rejects.toMatchObject({
      code: 'not_current',
    })
    // Kate did not draw, so she can judge Anna vs Max; Anna and Max have nothing to judge.
    expect(last(people.Kate!.inbox, 'duel')).toMatchObject({ duel: { pairKey: expect.any(String) } })
    expect(last(people.Anna!.inbox, 'duel')).toEqual({ t: 'duel', round: 1, duel: null })
    // Switching a spectator to "vote" hands out a duel at once.
    await manager.changeRole(code, people.Sam!.id, 'voter')
    expect(last(people.Sam!.inbox, 'duel')).toMatchObject({ duel: { pairKey: expect.any(String) } })
  })

  it('restores an ongoing vote after a server restart', async () => {
    const { manager, code, people, timers, deps, hostHash } = await game()
    for (const nick of ['Anna', 'Max', 'Kate']) manager.draw(code, people[nick]!.id, 1, line('y'))
    timers.fire()
    await settle()
    const duel = (last(people.Vera!.inbox, 'duel') as { duel: Duel }).duel
    await manager.vote(code, people.Vera!.id, duel.pairKey, duel.right.drawingId)
    await manager.flushDrawings(code)

    const timers2 = manualTimers()
    const restarted = new RoomManager({ ...deps, schedule: timers2.schedule })
    const host = fakePeer('host-restarted')
    await restarted.attach(code, host.peer, 'host', hostHash)
    expect(timers2.size).toBe(1) // the voting timer is armed again
    const vera = fakePeer('vera-restarted')
    await restarted.attach(code, vera.peer, 'participant', `t-Vera-${code}`)
    const snap = vera.inbox[0] as { snapshot: { duel: Duel | null } }
    expect(snap.snapshot.duel?.pairKey).toBeDefined()
    expect(snap.snapshot.duel?.pairKey).not.toBe(duel.pairKey) // the judged pair is not offered again
    expect((host.inbox[0] as { snapshot: { votes: { votes: number } } }).snapshot.votes.votes).toBe(1)
  })

  it('sends the tech HUD to host screens once per second (spec J6)', async () => {
    const { manager, code, host, people } = await game()
    manager.draw(code, people.Anna!.id, 1, line('h'))
    manager.countIn(host.peer)
    manager.reportRtt(host.peer, 42)
    await new Promise((r) => setTimeout(r, 1300))
    await manager.flushDrawings(code)
    const hud = (last(host.inbox, 'hud') as { hud: Record<string, unknown> } | undefined)?.hud
    expect(hud).toMatchObject({
      online: 5,
      connections: 6,
      phase: 'drawing',
      avgRttMs: 42,
      rooms: expect.any(Number),
      memoryMb: expect.any(Number),
    })
    expect(hud!.wsInPerSec).toBeGreaterThanOrEqual(1)
    expect(hud!.wsOutPerSec).toBeGreaterThan(0)
    // Participants never get the HUD.
    expect(people.Anna!.inbox.some((m) => m.t === 'hud')).toBe(false)
  })
})
