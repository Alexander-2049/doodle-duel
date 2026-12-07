import type { AvatarConfig } from '#shared/schemas/avatar'
import type { RoundResults } from '#shared/schemas/game'
import type { ParticipantRole, PublicParticipant, RoomSettings, RoomStatus } from '#shared/schemas/room'
import type { Phase } from '#shared/schemas/ws'
import type { TelephoneState } from './telephone'

/** Pure room model. All functions return new objects and never mutate their input. */

export const MAX_PARTICIPANTS = 60
export const MIN_PLAYERS_TO_START = 2

export interface Participant {
  id: string
  nickname: string
  role: ParticipantRole
  avatar: AvatarConfig
  tokenHash: string
  score: number
  joinedAt: number
  connected: boolean
  /** Set by the host: the uploaded photo is not shown to anyone (the drawn face is used). */
  photoHidden?: boolean
}

export interface RoomState {
  code: string
  hostTokenHash: string
  settings: RoomSettings
  status: RoomStatus
  round: number
  prompt: string | null
  usedPrompts: string[]
  phaseEndsAt: number | null
  phaseDurationMs: number | null
  paused: boolean
  pausedRemainingMs: number | null
  participants: Participant[]
  createdAt: number
  /** Results of the last finished round (shown in the results phase and on the final podium). */
  lastResults?: RoundResults | null
  /** The account that created the game (optional accounts, ADR-0005); null for anonymous hosts. */
  ownerId?: string | null
  /** Drawings the host hid (moderation), as "round:participantId". Optional: older rooms have none. */
  hiddenDrawings?: string[]
  /** The game's copy of its theme pack's prompts (editing the pack later does not change a game). Absent = Classic. */
  prompts?: string[]
  /** Telephone mode: the chains (ADR-0011). Absent in duel games. */
  telephone?: TelephoneState
}

export type DomainResult<T, E extends string> = { ok: true; value: T } | { ok: false; error: E }
const ok = <T>(value: T) => ({ ok: true as const, value })
const fail = <E extends string>(error: E) => ({ ok: false as const, error })

export function createRoom(input: {
  code: string
  hostTokenHash: string
  settings: RoomSettings
  now: number
  ownerId?: string | null
  prompts?: string[]
}): RoomState {
  return {
    ...(input.prompts ? { prompts: input.prompts } : {}),
    ownerId: input.ownerId ?? null,
    code: input.code,
    hostTokenHash: input.hostTokenHash,
    settings: input.settings,
    status: 'lobby',
    round: 0,
    prompt: null,
    usedPrompts: [],
    phaseEndsAt: null,
    phaseDurationMs: null,
    paused: false,
    pausedRemainingMs: null,
    participants: [],
    createdAt: input.now,
  }
}

const sameNickname = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0

export function addParticipant(
  state: RoomState,
  p: Omit<Participant, 'score' | 'connected'>,
): DomainResult<
  { state: RoomState; participant: Participant },
  'room_finished' | 'room_full' | 'nickname_taken'
> {
  if (state.status === 'finished') return fail('room_finished')
  if (state.participants.length >= MAX_PARTICIPANTS) return fail('room_full')
  if (state.participants.some((x) => sameNickname(x.nickname, p.nickname))) return fail('nickname_taken')
  const participant: Participant = { ...p, score: 0, connected: false }
  return ok({ state: { ...state, participants: [...state.participants, participant] }, participant })
}

function updateParticipant(state: RoomState, id: string, patch: Partial<Participant>): RoomState {
  return { ...state, participants: state.participants.map((p) => (p.id === id ? { ...p, ...patch } : p)) }
}

export function setRole(state: RoomState, id: string, role: ParticipantRole): RoomState {
  return updateParticipant(state, id, { role })
}

/** Replaces the avatar. A new photo is shown again even if the host hid the previous one. */
export function setAvatar(state: RoomState, id: string, avatar: AvatarConfig): RoomState {
  const current = state.participants.find((p) => p.id === id)
  if (!current) return state
  const newPhoto = !!avatar.photoId && avatar.photoId !== current.avatar.photoId
  return updateParticipant(state, id, { avatar, photoHidden: newPhoto ? false : current.photoHidden })
}

/** Host moderation: hide or show a participant's photo face. */
export function setPhotoHidden(state: RoomState, id: string, hidden: boolean): RoomState {
  return updateParticipant(state, id, { photoHidden: hidden })
}

const drawingKey = (round: number, participantId: string) => `${round}:${participantId}`

export function isDrawingHidden(state: RoomState, round: number, participantId: string): boolean {
  return state.hiddenDrawings?.includes(drawingKey(round, participantId)) ?? false
}

/** Hides or shows one drawing (host moderation). Rounds that have not started yet cannot be moderated. */
export function setDrawingHidden(
  state: RoomState,
  round: number,
  participantId: string,
  hidden: boolean,
): DomainResult<RoomState, 'no_such_round'> {
  if (round < 1 || round > state.round) return fail('no_such_round')
  const key = drawingKey(round, participantId)
  const rest = (state.hiddenDrawings ?? []).filter((k) => k !== key)
  return ok({ ...state, hiddenDrawings: hidden ? [...rest, key] : rest })
}

/** Participant ids whose drawing of `round` is hidden. */
export function hiddenInRound(state: RoomState, round: number): string[] {
  const prefix = `${round}:`
  return (state.hiddenDrawings ?? []).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))
}

export function setConnected(state: RoomState, id: string, connected: boolean): RoomState {
  return updateParticipant(state, id, { connected })
}

export function findByTokenHash(state: RoomState, tokenHash: string): Participant | undefined {
  return state.participants.find((p) => p.tokenHash === tokenHash)
}

export function countPlayers(state: RoomState, onlyConnected = true): number {
  return state.participants.filter((p) => p.role === 'player' && (!onlyConnected || p.connected)).length
}

export function canStart(state: RoomState): DomainResult<true, 'not_in_lobby' | 'not_enough_players'> {
  if (state.status !== 'lobby') return fail('not_in_lobby')
  if (countPlayers(state) < MIN_PLAYERS_TO_START) return fail('not_enough_players')
  return ok(true)
}

export function startGame(
  state: RoomState,
  input: { now: number; prompt: string },
): DomainResult<RoomState, 'not_in_lobby' | 'not_enough_players'> {
  const check = canStart(state)
  if (!check.ok) return check
  const durationMs = state.settings.drawSec * 1000
  return ok({
    ...state,
    status: 'drawing',
    round: 1,
    prompt: input.prompt,
    usedPrompts: [...state.usedPrompts, input.prompt],
    phaseEndsAt: input.now + durationMs,
    phaseDurationMs: durationMs,
  })
}

/** Lobby only: switch the theme pack (its prompts are copied into the game). */
export function setPack(
  state: RoomState,
  packId: string,
  prompts: string[],
): DomainResult<RoomState, 'not_in_lobby'> {
  if (state.status !== 'lobby') return fail('not_in_lobby')
  return ok({ ...state, settings: { ...state.settings, packId }, prompts })
}

/** Lobby only: switch the game mode. */
export function setMode(
  state: RoomState,
  mode: RoomSettings['mode'],
): DomainResult<RoomState, 'not_in_lobby'> {
  if (state.status !== 'lobby') return fail('not_in_lobby')
  return ok({ ...state, settings: { ...state.settings, mode } })
}

export function endGame(state: RoomState): RoomState {
  return {
    ...state,
    status: 'finished',
    phaseEndsAt: null,
    phaseDurationMs: null,
    paused: false,
    pausedRemainingMs: null,
  }
}

// ---- Phase machine (spec §3) ------------------------------------------------
//
//   lobby ─start─▶ drawing ─▶ voting ─▶ results ─▶ drawing (next round) … ─▶ finished
//                     │                    ▲
//                     └─ < 2 drawings ─────┘   (voting is skipped: "no contest")

/** Enters `status` with a timer of `seconds`. */
export const enterPhase = (
  state: RoomState,
  status: RoomStatus,
  now: number,
  seconds: number,
): RoomState => ({
  ...state,
  status,
  phaseEndsAt: now + seconds * 1000,
  phaseDurationMs: seconds * 1000,
  paused: false,
  pausedRemainingMs: null,
})

/** Where the drawing phase leads: voting needs at least two non-blank drawings. */
export function afterDrawing(nonBlankDrawings: number): 'voting' | 'results' {
  return nonBlankDrawings >= 2 ? 'voting' : 'results'
}

export function enterVoting(state: RoomState, now: number): RoomState {
  return enterPhase(state, 'voting', now, state.settings.voteSec)
}

export function enterResults(
  state: RoomState,
  now: number,
  scored: { participants: Participant[]; results: RoundResults },
): RoomState {
  return {
    ...enterPhase(state, 'results', now, state.settings.resultsSec),
    participants: scored.participants,
    lastResults: scored.results,
  }
}

export function isLastRound(state: RoomState): boolean {
  return state.round >= state.settings.rounds
}

export function enterNextRound(state: RoomState, now: number, prompt: string): RoomState {
  return {
    ...enterPhase(state, 'drawing', now, state.settings.drawSec),
    round: state.round + 1,
    prompt,
    usedPrompts: [...state.usedPrompts, prompt],
  }
}

/** Host pause: the timer stops and keeps the remaining time. */
export function pauseGame(state: RoomState, now: number): RoomState {
  if (state.paused || state.phaseEndsAt === null) return state
  return {
    ...state,
    paused: true,
    pausedRemainingMs: Math.max(0, state.phaseEndsAt - now),
    phaseEndsAt: null,
  }
}

export function resumeGame(state: RoomState, now: number): RoomState {
  if (!state.paused) return state
  return {
    ...state,
    paused: false,
    phaseEndsAt: now + (state.pausedRemainingMs ?? 0),
    pausedRemainingMs: null,
  }
}

export function toPublicParticipant(p: Participant): PublicParticipant {
  return {
    id: p.id,
    nickname: p.nickname,
    role: p.role,
    // A hidden photo never leaves the server: everybody gets the drawn face instead.
    avatar: p.photoHidden ? { ...p.avatar, photoId: null } : p.avatar,
    hasPhoto: !!p.avatar.photoId,
    photoHidden: !!p.photoHidden,
    connected: p.connected,
    score: p.score,
    joinedAt: p.joinedAt,
  }
}

export function toPhase(state: RoomState): Phase {
  return {
    status: state.status,
    round: state.round,
    totalRounds: state.telephone?.steps ?? state.settings.rounds,
    prompt: state.prompt,
    endsAt: state.phaseEndsAt,
    durationMs: state.phaseDurationMs,
    paused: state.paused,
    pausedRemainingMs: state.pausedRemainingMs,
    hidden: hiddenInRound(state, state.round),
  }
}
