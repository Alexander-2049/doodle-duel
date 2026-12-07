#!/usr/bin/env node
/**
 * Doodle Duel bots: join a room through the public REST API and WebSocket, then draw and vote like people do.
 * A load test and a safety net for the live demo (spec J6). No dependencies: Node 22 fetch + WebSocket.
 *
 *   node scripts/bots.mjs --code ABCDE [--url http://localhost:3000] [--count 30] [--voters 0.25] [--spectators 0.1]
 *
 * From one machine all bots share one IP: start the server with NUXT_RATE_LIMIT_SCALE=8 (or NUXT_JOIN_RATE_LIMIT=200).
 * Stop with Ctrl+C; the bots close their sockets and the room marks them offline.
 */
import { parseArgs } from 'node:util'

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:3000' },
    code: { type: 'string' },
    count: { type: 'string', default: '30' },
    voters: { type: 'string', default: '0.25' },
    spectators: { type: 'string', default: '0.1' },
    'join-every': { type: 'string', default: '150' },
    quiet: { type: 'boolean', default: false },
  },
})
if (!args.code) {
  console.error('Usage: node scripts/bots.mjs --code ABCDE [--url http://localhost:3000] [--count 30]')
  process.exit(1)
}
const BASE = args.url.replace(/\/$/, '')
const CODE = args.code.toUpperCase()
const COUNT = Number(args.count)

// Same values as shared/schemas/drawing.ts (checked by tests/unit/bots-contract.test.ts).
const PALETTE = [
  '#22252b',
  '#e5484d',
  '#f2883a',
  '#f5c843',
  '#3fa66a',
  '#2aa7a1',
  '#3b6fd8',
  '#8a5cd6',
  '#e86fae',
  '#8b5e3c',
]
const BRUSH_SIZES = [0.008, 0.016, 0.03, 0.055]
const NAMES = [
  'Ada',
  'Alan',
  'Grace',
  'Linus',
  'Ken',
  'Barbara',
  'Edsger',
  'Margaret',
  'Tim',
  'Radia',
  'Donald',
  'Frances',
]

const rand = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const round4 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000

const stats = { joined: 0, open: 0, in: 0, out: 0, strokes: 0, votes: 0, errors: 0, lastError: '' }

class Bot {
  constructor(index, role) {
    this.index = index
    this.role = role
    this.nickname = `${pick(NAMES)} ${index}`.slice(0, 16)
    this.phase = null
    this.drawingRound = 0
    this.closed = false
  }

  async join() {
    const res = await fetch(`${BASE}/api/rooms/${CODE}/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        nickname: this.nickname,
        role: this.role,
        avatar: { seed: `bot-${this.nickname}` },
      }),
    })
    if (!res.ok) throw new Error(`join ${res.status}: ${(await res.text()).slice(0, 120)}`)
    this.id = (await res.json()).id
    // The participant cookie authenticates the WebSocket, exactly as in a browser.
    this.cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ')
    stats.joined++
  }

  connect() {
    const wsUrl = `${BASE.replace(/^http/, 'ws')}/_ws`
    this.ws = new WebSocket(wsUrl, { headers: { cookie: this.cookie } })
    this.ws.addEventListener('open', () => {
      stats.open++
      this.send({ t: 'hello', code: CODE, as: 'participant' })
      this.pingTimer = setInterval(
        () => this.send({ t: 'ping', at: Date.now(), rtt: this.rtt ?? null }),
        3000,
      )
    })
    this.ws.addEventListener('message', (e) => {
      stats.in++
      this.onMessage(JSON.parse(String(e.data)))
    })
    this.ws.addEventListener('close', () => {
      stats.open--
      clearInterval(this.pingTimer)
      if (!this.closed) setTimeout(() => this.connect(), 1000 + Math.random() * 2000) // reconnect like a phone
    })
    this.ws.addEventListener('error', () => undefined)
  }

  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg))
      stats.out++
    }
  }

  onMessage(msg) {
    switch (msg.t) {
      case 'snapshot':
        this.onPhase(msg.snapshot.phase)
        if (msg.snapshot.duel) this.onDuel(msg.snapshot.duel)
        break
      case 'phase':
        this.onPhase(msg.phase)
        break
      case 'duel':
        if (msg.duel) this.onDuel(msg.duel)
        break
      case 'pong':
        this.rtt = Date.now() - msg.at
        break
      case 'error':
        if (
          !['time_is_up', 'not_drawing_now', 'not_voting_now', 'not_current', 'no_duel'].includes(msg.code)
        ) {
          stats.errors++
          stats.lastError = `${msg.code}: ${msg.message}`
        }
        break
    }
  }

  onPhase(phase) {
    this.phase = phase
    if (phase.status === 'drawing' && this.role === 'player' && this.drawingRound !== phase.round) {
      this.drawingRound = phase.round
      void this.draw(phase.round, phase.endsAt)
    }
  }

  /** Doodles a few smooth random strokes, sending batches every 50 ms like the phone canvas. */
  async draw(round, endsAt) {
    await sleep(rand(800, 5000)) // reading the prompt
    const strokes = Math.floor(rand(3, 9))
    for (let s = 0; s < strokes; s++) {
      if (this.phase?.round !== round || this.phase.status !== 'drawing' || this.closed) return
      if (endsAt && Date.now() > endsAt - 500) return
      const id = `${s}${Math.random().toString(36).slice(2, 8)}`
      const color = pick(PALETTE)
      const width = pick(BRUSH_SIZES)
      let x = rand(0.15, 0.85)
      let y = rand(0.15, 0.85)
      let angle = rand(0, Math.PI * 2)
      const length = Math.floor(rand(20, 90))
      const started = Date.now()
      let batch = []
      for (let i = 0; i < length; i++) {
        angle += rand(-0.35, 0.35)
        x += Math.cos(angle) * 0.012
        y += Math.sin(angle) * 0.012
        if (x < 0.05 || x > 0.95 || y < 0.05 || y > 0.95) angle += Math.PI / 2
        batch.push([round4(x), round4(y), Date.now() - started])
        if (batch.length >= 4 || i === length - 1) {
          this.send({ t: 'draw', round, op: { op: 'add', id, color, width, points: batch } })
          batch = []
          await sleep(50)
        } else await sleep(12)
      }
      stats.strokes++
      if (Math.random() < 0.08) this.send({ t: 'draw', round, op: { op: 'undo' } })
      await sleep(rand(300, 1500))
    }
  }

  async onDuel(duel) {
    if (this.pendingDuel === duel.pairKey) return
    this.pendingDuel = duel.pairKey
    await sleep(rand(1200, 4000)) // looking at both drawings
    // A bot prefers the drawing with more ink, with some randomness.
    const ink = (side) => side.strokes.reduce((n, s) => n + s.points.length, 0)
    const left = ink(duel.left) * rand(0.6, 1.4) >= ink(duel.right) * rand(0.6, 1.4)
    this.send({ t: 'vote', pairKey: duel.pairKey, pick: (left ? duel.left : duel.right).drawingId })
    stats.votes++
  }

  close() {
    this.closed = true
    clearInterval(this.pingTimer)
    this.ws?.close()
  }
}

const bots = []
const voters = Math.round(COUNT * Number(args.voters))
const spectators = Math.round(COUNT * Number(args.spectators))
console.log(
  `🤖 ${COUNT} bots → ${BASE}/r/${CODE}  (${COUNT - voters - spectators} players, ${voters} voters, ${spectators} spectators)`,
)

process.on('SIGINT', () => {
  console.log('\nbye 👋')
  for (const b of bots) b.close()
  setTimeout(() => process.exit(0), 300)
})

const report = setInterval(() => {
  if (args.quiet) return
  console.log(
    `joined ${stats.joined}/${COUNT} · open ${stats.open} · msgs in ${stats.in} out ${stats.out} · strokes ${stats.strokes} · votes ${stats.votes} · errors ${stats.errors}${stats.lastError ? ` (${stats.lastError})` : ''}`,
  )
}, 5000)
report.unref()

for (let i = 0; i < COUNT; i++) {
  const role = i < voters ? 'voter' : i < voters + spectators ? 'spectator' : 'player'
  const bot = new Bot(i + 1, role)
  try {
    await bot.join()
    bot.connect()
    bots.push(bot)
  } catch (err) {
    stats.errors++
    stats.lastError = err.message
    console.error(`bot ${i + 1}: ${err.message}`)
    if (/40[34]|410/.test(err.message)) break // room missing, finished or forbidden: no point in going on
  }
  await sleep(Number(args['join-every']))
}
// Keep running until Ctrl+C.
setInterval(() => undefined, 1 << 30)
