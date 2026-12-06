import type { AvatarConfig } from '#shared/schemas/avatar'
import type { ParticipantRole, PublicParticipant, RoomSettings, RoomStatus } from '#shared/schemas/room'
import type { Phase } from '#shared/schemas/ws'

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
}

export type DomainResult<T, E extends string> = { ok: true; value: T } | { ok: false; error: E }
const ok = <T>(value: T) => ({ ok: true as const, value })
const fail = <E extends string>(error: E) => ({ ok: false as const, error })

export function createRoom(input: {
  code: string
  hostTokenHash: string
  settings: RoomSettings
  now: number
}): RoomState {
  return {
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

export function endGame(state: RoomState): RoomState {
  return { ...state, status: 'finished', phaseEndsAt: null, phaseDurationMs: null, paused: false }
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
    totalRounds: state.settings.rounds,
    prompt: state.prompt,
    endsAt: state.phaseEndsAt,
    durationMs: state.phaseDurationMs,
    paused: state.paused,
  }
}
