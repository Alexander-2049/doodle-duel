import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  addParticipant,
  canStart,
  createRoom,
  endGame,
  MAX_PARTICIPANTS,
  setAvatar,
  setConnected,
  setPhotoHidden,
  setRole,
  toPublicParticipant,
  startGame,
  afterDrawing,
  enterNextRound,
  enterResults,
  enterVoting,
  isLastRound,
  pauseGame,
  resumeGame,
  toPhase,
  type RoomState,
} from '../../server/domain/room'

const settings = { drawSec: 60, voteSec: 20, resultsSec: 10, rounds: 5 }
const base = () => createRoom({ code: 'ABCDE', hostTokenHash: 'h', settings, now: 1000 })
const join = (
  state: RoomState,
  nickname: string,
  id = nickname,
  role: 'player' | 'voter' | 'spectator' = 'player',
) => {
  const r = addParticipant(state, {
    id,
    nickname,
    role,
    avatar: { seed: id },
    tokenHash: `t-${id}`,
    joinedAt: 1,
  })
  if (!r.ok) throw new Error(r.error)
  return r.value.state
}

describe('room domain', () => {
  it('starts in the lobby with no participants', () => {
    const s = base()
    expect(s.status).toBe('lobby')
    expect(s.participants).toEqual([])
  })

  it('rejects duplicate nicknames case-insensitively', () => {
    const s = join(base(), 'Anna')
    const r = addParticipant(s, {
      id: 'x',
      nickname: 'anna',
      role: 'player',
      avatar: { seed: 'x' },
      tokenHash: 't',
      joinedAt: 1,
    })
    expect(r).toEqual({ ok: false, error: 'nickname_taken' })
  })

  it('caps the number of participants', () => {
    let s = base()
    for (let i = 0; i < MAX_PARTICIPANTS; i++) s = join(s, `P${i}`)
    const r = addParticipant(s, {
      id: 'x',
      nickname: 'late',
      role: 'player',
      avatar: { seed: 'x' },
      tokenHash: 't',
      joinedAt: 1,
    })
    expect(r).toEqual({ ok: false, error: 'room_full' })
  })

  it('needs two connected players to start; voters and spectators do not count', () => {
    let s = join(join(base(), 'A'), 'B')
    expect(canStart(s)).toEqual({ ok: false, error: 'not_enough_players' }) // not connected yet
    s = setConnected(setConnected(s, 'A', true), 'B', true)
    s = setRole(s, 'B', 'voter')
    expect(canStart(s).ok).toBe(false)
    s = setRole(s, 'B', 'player')
    expect(canStart(s).ok).toBe(true)
  })

  it('startGame opens round 1 with the prompt and a deadline', () => {
    let s = join(join(base(), 'A'), 'B')
    s = setConnected(setConnected(s, 'A', true), 'B', true)
    const r = startGame(s, { now: 5000, prompt: 'Cat astronaut' })
    expect(r.ok && r.value).toMatchObject({
      status: 'drawing',
      round: 1,
      prompt: 'Cat astronaut',
      phaseEndsAt: 65_000,
    })
  })

  it('never mutates its input (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ minLength: 2, maxLength: 16 }), { maxLength: 20 }), (names) => {
        let s = base()
        for (const [i, n] of names.entries()) {
          const before = JSON.stringify(s)
          const r = addParticipant(s, {
            id: `id${i}`,
            nickname: n,
            role: 'player',
            avatar: { seed: n },
            tokenHash: `t${i}`,
            joinedAt: i,
          })
          expect(JSON.stringify(s)).toBe(before)
          if (r.ok) s = r.value.state
        }
        const ids = s.participants.map((p) => p.id)
        expect(new Set(ids).size).toBe(ids.length)
      }),
    )
  })

  it('endGame finishes the room', () => {
    expect(endGame(base()).status).toBe('finished')
    const r = addParticipant(endGame(base()), {
      id: 'x',
      nickname: 'late',
      role: 'player',
      avatar: { seed: 'x' },
      tokenHash: 't',
      joinedAt: 1,
    })
    expect(r).toEqual({ ok: false, error: 'room_finished' })
  })

  describe('photo faces', () => {
    const photoA = 'a'.repeat(24)
    const photoB = 'b'.repeat(24)

    it('a hidden photo never reaches the public view, but the host still knows there is one', () => {
      let s = join(base(), 'Anna')
      s = setAvatar(s, 'Anna', { seed: 'Anna', photoId: photoA })
      expect(toPublicParticipant(s.participants[0]!)).toMatchObject({
        avatar: { photoId: photoA },
        hasPhoto: true,
        photoHidden: false,
      })

      s = setPhotoHidden(s, 'Anna', true)
      expect(toPublicParticipant(s.participants[0]!)).toMatchObject({
        avatar: { photoId: null },
        hasPhoto: true,
        photoHidden: true,
      })
    })

    it('uploading a new photo lifts the hide flag, other avatar edits keep it', () => {
      let s = setPhotoHidden(
        setAvatar(join(base(), 'Anna'), 'Anna', { seed: 'Anna', photoId: photoA }),
        'Anna',
        true,
      )
      s = setAvatar(s, 'Anna', { seed: 'Anna', photoId: photoA, head: 'afro' })
      expect(s.participants[0]!.photoHidden).toBe(true)
      s = setAvatar(s, 'Anna', { seed: 'Anna', photoId: photoB })
      expect(s.participants[0]!.photoHidden).toBe(false)
    })

    it('changing the avatar of an unknown participant changes nothing', () => {
      const s = join(base(), 'Anna')
      expect(setAvatar(s, 'ghost', { seed: 'x' })).toBe(s)
    })
  })
})

describe('phase machine', () => {
  const started = () => {
    const two = setConnected(setConnected(join(join(base(), 'Anna'), 'Max'), 'Anna', true), 'Max', true)
    const r = startGame(two, { now: 0, prompt: 'Cat' })
    if (!r.ok) throw new Error(r.error)
    return r.value
  }
  const noResults = {
    participants: [],
    results: { round: 1, isFinal: false, totalVotes: 0, leaderboard: [], top: [], events: [] },
  }

  it('voting needs two drawings', () => {
    expect(afterDrawing(0)).toBe('results')
    expect(afterDrawing(1)).toBe('results')
    expect(afterDrawing(2)).toBe('voting')
  })

  it('drawing → voting → results → next round with fresh timers', () => {
    const v = enterVoting(started(), 60_000)
    expect(v).toMatchObject({ status: 'voting', round: 1, phaseEndsAt: 80_000, phaseDurationMs: 20_000 })
    const r = enterResults(v, 80_000, { ...noResults, participants: v.participants })
    expect(r).toMatchObject({ status: 'results', phaseEndsAt: 90_000, lastResults: { round: 1 } })
    const n = enterNextRound(r, 90_000, 'Dog')
    expect(n).toMatchObject({ status: 'drawing', round: 2, prompt: 'Dog', phaseEndsAt: 150_000 })
    expect(n.usedPrompts).toEqual(['Cat', 'Dog'])
    expect(isLastRound(n)).toBe(false)
    expect(isLastRound({ ...n, round: 5 })).toBe(true)
  })

  it('pause keeps the remaining time and resume continues from it', () => {
    const p = pauseGame(started(), 45_000)
    expect(p).toMatchObject({ paused: true, phaseEndsAt: null, pausedRemainingMs: 15_000 })
    expect(toPhase(p)).toMatchObject({ paused: true, endsAt: null, pausedRemainingMs: 15_000 })
    expect(pauseGame(p, 50_000)).toBe(p)
    const r = resumeGame(p, 100_000)
    expect(r).toMatchObject({ paused: false, phaseEndsAt: 115_000, pausedRemainingMs: null })
    expect(resumeGame(r, 1)).toBe(r)
  })

  it('ending the game clears the timer and a pause', () => {
    expect(endGame(pauseGame(started(), 1))).toMatchObject({
      status: 'finished',
      paused: false,
      phaseEndsAt: null,
      pausedRemainingMs: null,
    })
  })
})
