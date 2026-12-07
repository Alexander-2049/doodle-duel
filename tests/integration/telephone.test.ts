import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import type { Peer } from 'crossws'
import { BRUSH_SIZES, PALETTE, type DrawOp } from '#shared/schemas/drawing'
import type { ChainView, RoundResults, Task } from '#shared/schemas/game'
import { RoomSettingsSchema } from '#shared/schemas/room'
import { RoomManager } from '../../server/realtime/room-manager'
import { createDrawingsRepository, ensureDrawingIndexes } from '../../server/repositories/drawings'
import { createRoomsRepository, ensureRoomIndexes } from '../../server/repositories/rooms'
import { createVotesRepository, ensureVoteIndexes } from '../../server/repositories/votes'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`telephone-test-${Date.now()}`)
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

async function telephone() {
  const timers = manualTimers()
  let n = 0
  const deps = {
    repo: () => Promise.resolve(createRoomsRepository(db)),
    drawings: () => Promise.resolve(createDrawingsRepository(db)),
    votes: () => Promise.resolve(createVotesRepository(db)),
    now: () => 1_000_000,
    newId: () => `p${++n}`,
    schedule: timers.schedule,
    earlyEndDelayMs: 0,
  }
  const manager = new RoomManager(deps)
  const room = await manager.createRoom({
    settings: RoomSettingsSchema.parse({}),
    hostTokenHash: `h${Date.now()}${Math.random()}`,
  })
  const host = fakePeer(`host-${room.code}`)
  await manager.attach(room.code, host.peer, 'host', room.hostTokenHash)
  const people: Record<string, { id: string; inbox: Msg[]; token: string }> = {}
  for (const [nick, role] of [
    ['Anna', 'player'],
    ['Max', 'player'],
    ['Kate', 'player'],
    ['Vera', 'voter'],
  ] as const) {
    const token = `t-${nick}-${room.code}`
    const p = await manager.join(room.code, {
      nickname: nick,
      role,
      avatar: { seed: nick },
      tokenHash: token,
    })
    const peer = fakePeer(`${nick}-${room.code}`)
    await manager.attach(room.code, peer.peer, 'participant', token)
    people[nick] = { id: p.id, inbox: peer.inbox, token }
  }
  return { manager, code: room.code, host, people, timers, deps, hostHash: room.hostTokenHash }
}

const task = (inbox: Msg[]) => (last(inbox, 'task') as { task: Task | null } | undefined)?.task ?? null
const chainMsg = (inbox: Msg[]) =>
  (last(inbox, 'chain') as { chain: ChainView | null } | undefined)?.chain ?? null

describe('telephone mode (draw ↔ guess chains)', () => {
  it('runs a whole game: secret prompts, guesses passed on, reveal with likes, podium of likes', async () => {
    const { manager, code, host, people } = await telephone()
    const [anna, max, kate, vera] = (['Anna', 'Max', 'Kate', 'Vera'] as const).map((k) => people[k]!)

    // The mode is chosen in the lobby; everybody hears about it.
    await manager.setMode(code, 'telephone')
    expect(last(vera.inbox, 'settings')).toMatchObject({ settings: { mode: 'telephone' } })
    await manager.start(code)
    await expect(manager.setMode(code, 'duel')).rejects.toMatchObject({ code: 'not_in_lobby' })

    // Step 1: every player draws a different secret prompt; the voter has no task; the host sees no prompt.
    const tasks = [anna, max, kate].map((p) => task(p.inbox))
    expect(tasks.every((t) => t?.kind === 'draw')).toBe(true)
    expect(new Set(tasks.map((t) => t?.kind === 'draw' && t.prompt)).size).toBe(3)
    expect(task(vera.inbox)).toBeNull()
    expect(
      (last(host.inbox, 'phase') as { phase: { prompt: string | null; totalRounds: number } }).phase,
    ).toMatchObject({
      prompt: null,
      totalRounds: 3,
    })
    manager.draw(code, anna.id, 1, line('a1'))
    manager.draw(code, max.id, 1, line('m1'))
    // Kate draws nothing.
    await manager.skip(code)

    // Step 2: guess. Each player sees the drawing of the chain they now hold (Anna holds the chain Max drew).
    const g = task(anna.inbox)
    expect(g).toMatchObject({ kind: 'guess', step: 2, guess: null })
    const guessTasks = Object.fromEntries([anna, max, kate].map((p) => [p.id, task(p.inbox)!]))
    const blankOnes = Object.values(guessTasks).filter((t) => t.kind === 'guess' && t.strokes.length === 0)
    expect(blankOnes).toHaveLength(1) // Kate's drawing was blank
    await expect(manager.guess(code, vera.id, 2, 'x')).rejects.toMatchObject({ code: 'not_a_player' })
    await expect(manager.guess(code, anna.id, 2, '   ')).rejects.toMatchObject({ code: 'empty_guess' })
    await manager.guess(code, anna.id, 2, 'a cat')
    await manager.guess(code, anna.id, 2, 'a sloth') // may change it
    expect(last(host.inbox, 'submitted')).toMatchObject({ step: 2, ids: [anna.id] })

    // A server restart during the step: tasks (with the drawing to guess) come back from MongoDB.
    await manager.flushDrawings(code)
    const { deps } = await telephone()
    const restarted = new RoomManager(deps)
    const again = fakePeer('anna-again')
    await restarted.attach(code, again.peer, 'participant', anna.token)
    const snap = (last(again.inbox, 'snapshot') as { snapshot: { task: Task } }).snapshot
    expect(snap.task).toEqual({ ...g, guess: 'a sloth' })
    await restarted.flushDrawings(code)

    // Back on the first manager: the last guesses end the step early.
    await manager.guess(code, max.id, 2, 'a sloth too')
    await manager.guess(code, kate.id, 2, 'nothing?')
    await settle()
    expect((last(host.inbox, 'phase') as { phase: { status: string; round: number } }).phase).toMatchObject({
      status: 'drawing',
      round: 3,
    })
    // Step 3: the drawer draws the guess of the previous player in the chain.
    const t3 = task(anna.inbox)
    expect(t3?.kind).toBe('draw')
    const chainOf3 = t3!.chain
    const guesser = Object.entries(guessTasks).find(([, t]) => t.chain === chainOf3)![0]
    expect(t3).toMatchObject({
      prompt: { [anna.id]: 'a sloth', [max.id]: 'a sloth too', [kate.id]: 'nothing?' }[guesser],
    })
    manager.draw(code, anna.id, 3, line('a3'))
    await manager.skip(code)

    // Reveal: chain 0 from its prompt; a card per entry with the authors; likes only for shown, never own.
    let view = chainMsg(vera.inbox)!
    expect(view).toMatchObject({ chain: 0, chains: 3, steps: 3, shown: 0, entries: [] })
    await expect(manager.like(code, vera.id, 0, 1)).rejects.toMatchObject({ code: 'not_revealed' })
    await manager.skip(code)
    view = chainMsg(vera.inbox)!
    expect(view.shown).toBe(1)
    const author = view.entries[0]!.authorId
    expect(author).toBe(anna.id) // chain 0 starts with player 0
    await expect(manager.like(code, anna.id, 0, 1)).rejects.toMatchObject({ code: 'own_entry' })
    await manager.like(code, vera.id, 0, 1)
    await manager.like(code, max.id, 0, 1)
    await expect(manager.like(code, vera.id, 0, 1)).rejects.toMatchObject({ code: 'already_liked' })
    expect(chainMsg(vera.inbox)!.entries[0]).toMatchObject({ likes: 2, youLiked: true })
    expect(chainMsg(kate.inbox)!.entries[0]).toMatchObject({ likes: 2, youLiked: false })

    // The rest of the reveal (3 chains × (prompt + 3 entries) cards), then the podium.
    for (let i = 0; i < 20 && (await manager.getState(code))!.status === 'reveal'; i++)
      await manager.skip(code)
    const state = (await manager.getState(code))!
    expect(state.status).toBe('finished')
    const results = state.lastResults as RoundResults
    expect(results.leaderboard[0]).toMatchObject({ participantId: anna.id, score: 2, rank: 1 })
    expect(results.totalVotes).toBe(2)
    expect(state.telephone!.chains.every((c) => c.entries.length === 3)).toBe(true)
  })
})
