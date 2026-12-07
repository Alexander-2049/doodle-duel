/**
 * "Telephone" mode rules (ADR-0011), pure. Every player gets a chain seeded with a secret prompt. Steps alternate:
 * odd steps draw (what the previous text says), even steps guess (what the previous drawing shows). At step k
 * player i works on chain (i + k − 1) mod n, so with at most n steps nobody sees the same chain twice. After the last
 * step the chains are revealed one entry at a time; anyone may like an entry that is not their own.
 */

export const MAX_TELEPHONE_STEPS = 10
export const GUESS_MAX_LENGTH = 60

export type StepKind = 'draw' | 'guess'

export interface TelephoneEntry {
  step: number
  kind: StepKind
  authorId: string
  /** The guess (guess steps); null when the player wrote nothing. Drawings are stored in `drawings` (round = step). */
  text: string | null
  /** Draw steps: nothing was drawn (or the host hid it). */
  blank?: boolean
}

export interface TelephoneChain {
  /** Index in `chains`; chain i starts with player i. */
  id: number
  prompt: string
  entries: TelephoneEntry[]
}

export interface TelephoneState {
  /** Players at the start, in chain order (late joiners only watch and like). */
  players: string[]
  steps: number
  chains: TelephoneChain[]
  /** Guesses of the running guess step, by player id (become entries when the step closes). */
  pending: Record<string, string>
  /** The entry on screen during the reveal: step 0 is the chain's prompt. */
  reveal: { chain: number; step: number } | null
  /** Likes by entry key `chain:step` → voter ids. */
  likes: Record<string, string[]>
}

export type Result<T, E extends string> = { ok: true; value: T } | { ok: false; error: E }

export const stepKind = (step: number): StepKind => (step % 2 === 1 ? 'draw' : 'guess')
export const likeKey = (chain: number, step: number) => `${chain}:${step}`

/** How many steps a game of `players` players has: every player at most once per chain. */
export function stepCount(players: number): number {
  return Math.max(2, Math.min(players, MAX_TELEPHONE_STEPS))
}

export function startTelephone(players: readonly string[], prompts: readonly string[]): TelephoneState {
  if (players.length < 2) throw new Error('Telephone needs at least 2 players')
  if (prompts.length < players.length) throw new Error('One prompt per player is needed')
  return {
    players: [...players],
    steps: stepCount(players.length),
    chains: players.map((_, i) => ({ id: i, prompt: prompts[i]!, entries: [] })),
    pending: {},
    reveal: null,
    likes: {},
  }
}

/** The chain a player works on at `step`, or null when they are not in the game. */
export function chainOf(t: TelephoneState, playerId: string, step: number): number | null {
  const i = t.players.indexOf(playerId)
  if (i < 0 || step < 1 || step > t.steps) return null
  return (i + step - 1) % t.players.length
}

/** Who works on `chain` at `step`. */
export function playerOn(t: TelephoneState, chain: number, step: number): string {
  const n = t.players.length
  return t.players[(((chain - step + 1) % n) + n) % n]!
}

/** The text a drawer at `step` draws: the last guess written before it, else the prompt. */
export function textBefore(chain: TelephoneChain, step: number): string {
  for (let s = step - 1; s >= 1; s--) {
    const e = chain.entries.find((x) => x.step === s)
    if (e?.kind === 'guess' && e.text) return e.text
  }
  return chain.prompt
}

/** The drawing a guesser at `step` sees: the entry of step − 1 (its author; strokes are loaded by the caller). */
export function drawingBefore(chain: TelephoneChain, step: number): TelephoneEntry | null {
  return chain.entries.find((x) => x.step === step - 1 && x.kind === 'draw') ?? null
}

/** Normalises a guess: one line, no control characters, at most GUESS_MAX_LENGTH characters; empty → null. */
export function cleanGuess(text: string): string | null {
  const clean = text
    .normalize('NFC')
    .replace(/\p{C}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, GUESS_MAX_LENGTH)
  return clean.length > 0 ? clean : null
}

/** A player writes (or rewrites) their guess for the running guess step. */
export function submitGuess(
  t: TelephoneState,
  playerId: string,
  step: number,
  text: string,
): Result<TelephoneState, 'not_guessing' | 'not_a_player' | 'empty_guess'> {
  if (stepKind(step) !== 'guess') return { ok: false, error: 'not_guessing' }
  if (chainOf(t, playerId, step) === null) return { ok: false, error: 'not_a_player' }
  const clean = cleanGuess(text)
  if (!clean) return { ok: false, error: 'empty_guess' }
  return { ok: true, value: { ...t, pending: { ...t.pending, [playerId]: clean } } }
}

/** Everybody in the game has written a guess for the running step. */
export function allGuessed(t: TelephoneState, connected: (id: string) => boolean): boolean {
  return t.players.every((id) => !connected(id) || id in t.pending)
}

/**
 * Closes `step`: every chain gets exactly one entry for it. Draw steps record who drew and whether it is blank;
 * guess steps take the pending guesses (a player who wrote nothing leaves an empty guess).
 */
export function closeStep(
  t: TelephoneState,
  step: number,
  isBlank: (playerId: string) => boolean,
): TelephoneState {
  const kind = stepKind(step)
  const chains = t.chains.map((chain) => {
    if (chain.entries.some((e) => e.step === step)) return chain
    const authorId = playerOn(t, chain.id, step)
    const entry: TelephoneEntry =
      kind === 'draw'
        ? { step, kind, authorId, text: null, ...(isBlank(authorId) ? { blank: true } : {}) }
        : { step, kind, authorId, text: t.pending[authorId] ?? null }
    return { ...chain, entries: [...chain.entries, entry] }
  })
  return { ...t, chains, pending: {} }
}

/** The reveal order: each chain from its prompt (step 0) to its last step, chain after chain. */
export function nextReveal(t: TelephoneState): { chain: number; step: number } | null {
  if (!t.reveal) return t.chains.length > 0 ? { chain: 0, step: 0 } : null
  const { chain, step } = t.reveal
  if (step < t.steps) return { chain, step: step + 1 }
  if (chain + 1 < t.chains.length) return { chain: chain + 1, step: 0 }
  return null
}

/** Has the entry been shown already (or is it on screen now)? */
export function isRevealed(t: TelephoneState, chain: number, step: number): boolean {
  if (!t.reveal) return false
  return chain < t.reveal.chain || (chain === t.reveal.chain && step <= t.reveal.step)
}

export function like(
  t: TelephoneState,
  voterId: string,
  chain: number,
  step: number,
): Result<TelephoneState, 'not_revealed' | 'own_entry' | 'already_liked'> {
  const entry = t.chains[chain]?.entries.find((e) => e.step === step)
  if (!entry || !isRevealed(t, chain, step)) return { ok: false, error: 'not_revealed' }
  if (entry.authorId === voterId) return { ok: false, error: 'own_entry' }
  const key = likeKey(chain, step)
  const voters = t.likes[key] ?? []
  if (voters.includes(voterId)) return { ok: false, error: 'already_liked' }
  return { ok: true, value: { ...t, likes: { ...t.likes, [key]: [...voters, voterId] } } }
}

/** Likes received per author (for the podium). */
export function likesByAuthor(t: TelephoneState): Map<string, number> {
  const totals = new Map<string, number>(t.players.map((id) => [id, 0]))
  for (const chain of t.chains) {
    for (const e of chain.entries) {
      const n = t.likes[likeKey(chain.id, e.step)]?.length ?? 0
      totals.set(e.authorId, (totals.get(e.authorId) ?? 0) + n)
    }
  }
  return totals
}
