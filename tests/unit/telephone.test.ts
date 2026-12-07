import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  allGuessed,
  chainOf,
  cleanGuess,
  closeStep,
  drawingBefore,
  like,
  likesByAuthor,
  nextReveal,
  playerOn,
  startTelephone,
  stepCount,
  stepKind,
  submitGuess,
  textBefore,
  type TelephoneState,
} from '../../server/domain/telephone'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)
const start = (n: number) =>
  startTelephone(
    ids(n),
    ids(n).map((_, i) => `prompt ${i}`),
  )

/** Plays all steps: every guesser writes "guess by <id>" except those in `silent`; `blank` drew nothing. */
function play(t: TelephoneState, silent: string[] = [], blank: string[] = []): TelephoneState {
  for (let step = 1; step <= t.steps; step++) {
    if (stepKind(step) === 'guess')
      for (const id of t.players) {
        if (silent.includes(id)) continue
        const r = submitGuess(t, id, step, `guess by ${id}`)
        if (!r.ok) throw new Error(r.error)
        t = r.value
      }
    t = closeStep(t, step, (id) => blank.includes(id))
  }
  return t
}

describe('telephone rules', () => {
  it('steps alternate draw/guess; the number of steps is the number of players (2…10)', () => {
    expect([1, 2, 3, 4].map(stepKind)).toEqual(['draw', 'guess', 'draw', 'guess'])
    expect(stepCount(2)).toBe(2)
    expect(stepCount(5)).toBe(5)
    expect(stepCount(40)).toBe(10)
  })

  it('property: each step is a permutation; nobody works on the same chain twice', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 40 }), (n) => {
        const t = start(n)
        for (let step = 1; step <= t.steps; step++) {
          const chains = t.players.map((id) => chainOf(t, id, step))
          if (new Set(chains).size !== n) return false
          for (const id of t.players) {
            const c = chainOf(t, id, step)!
            if (playerOn(t, c, step) !== id) return false
          }
        }
        for (const id of t.players) {
          const seen = Array.from({ length: t.steps }, (_, k) => chainOf(t, id, k + 1))
          if (new Set(seen).size !== seen.length) return false
        }
        return true
      }),
    )
  })

  it('property: after the game every chain has exactly one entry per step, by the right author', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 12 }), fc.array(fc.nat(11)), (n, silentIdx) => {
        const silent = silentIdx.map((i) => `p${i % n}`)
        const t = play(start(n), silent)
        return t.chains.every(
          (c) =>
            c.entries.length === t.steps &&
            c.entries.every((e, k) => e.step === k + 1 && e.authorId === playerOn(t, c.id, e.step)),
        )
      }),
    )
  })

  it('a drawer draws the last written guess, else the prompt; a guesser sees the previous drawing', () => {
    let t = play(start(4), ['p2'])
    const chain = t.chains[0]!
    expect(textBefore(chain, 1)).toBe('prompt 0')
    const guess2 = chain.entries.find((e) => e.step === 2)!
    expect(textBefore(chain, 3)).toBe(guess2.text ?? 'prompt 0')
    expect(drawingBefore(chain, 2)?.authorId).toBe(playerOn(t, 0, 1))
    // A silent guesser leaves null, and the next drawer gets the text before it.
    t = play(start(4), ['p0', 'p1', 'p2', 'p3'])
    expect(
      t.chains.every((c) => c.entries.filter((e) => e.kind === 'guess').every((e) => e.text === null)),
    ).toBe(true)
    expect(textBefore(t.chains[1]!, 3)).toBe('prompt 1')
  })

  it('guesses: only in guess steps, by players, cleaned; can be rewritten; allGuessed ignores the offline', () => {
    let t = closeStep(start(3), 1, () => false)
    expect(submitGuess(t, 'p0', 1, 'x')).toEqual({ ok: false, error: 'not_guessing' })
    expect(submitGuess(t, 'late', 2, 'x')).toEqual({ ok: false, error: 'not_a_player' })
    expect(submitGuess(t, 'p0', 2, '  \n ')).toEqual({ ok: false, error: 'empty_guess' })
    t = (submitGuess(t, 'p0', 2, 'a  cat\u0007') as { value: TelephoneState }).value
    t = (submitGuess(t, 'p0', 2, 'a dog') as { value: TelephoneState }).value
    expect(t.pending).toEqual({ p0: 'a dog' })
    expect(allGuessed(t, () => true)).toBe(false)
    expect(allGuessed(t, (id) => id === 'p0')).toBe(true)
    expect(cleanGuess('x'.repeat(100))).toHaveLength(60)
  })

  it('blank drawings are marked', () => {
    const t = closeStep(start(2), 1, (id) => id === 'p1')
    expect(t.chains.map((c) => c.entries[0]!.blank ?? false)).toEqual([false, true])
  })

  it('reveal goes chain by chain, prompt first; likes only for shown entries, never own, once', () => {
    let t = play(start(2))
    const order: string[] = []
    for (let r = nextReveal(t); r; r = nextReveal(t)) {
      t = { ...t, reveal: r }
      order.push(`${r.chain}:${r.step}`)
    }
    expect(order).toEqual(['0:0', '0:1', '0:2', '1:0', '1:1', '1:2'])

    t = { ...play(start(3)), reveal: { chain: 0, step: 1 } }
    const author = t.chains[0]!.entries[0]!.authorId // p0 drew chain 0 at step 1
    expect(like(t, 'p1', 0, 2)).toEqual({ ok: false, error: 'not_revealed' })
    expect(like(t, author, 0, 1)).toEqual({ ok: false, error: 'own_entry' })
    const liked = like(t, 'p1', 0, 1)
    expect(liked.ok).toBe(true)
    t = (liked as { value: TelephoneState }).value
    expect(like(t, 'p1', 0, 1)).toEqual({ ok: false, error: 'already_liked' })
    t = (like(t, 'watcher', 0, 1) as { value: TelephoneState }).value // late joiners may like too
    expect(likesByAuthor(t).get(author)).toBe(2)
    expect(likesByAuthor(t).get('p1')).toBe(0)
  })
})
