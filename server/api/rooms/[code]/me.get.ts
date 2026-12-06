import { RoomCodeSchema, type PublicParticipant } from '#shared/schemas/room'
import { toPublicParticipant } from '../../../domain/room'

/** GET /api/rooms/{code}/me — the participant behind this browser's cookie (404 if not joined). */
export default defineEventHandler(async (event): Promise<PublicParticipant> => {
  const code = parseParam(getRouterParam(event, 'code'), RoomCodeSchema, 'room code')
  const token = getCookie(event, participantCookieName(code))
  const state = await useRoomManager().getState(code)
  const me = token && state ? state.participants.find((p) => p.tokenHash === hashToken(token)) : undefined
  if (!me) throw createError({ statusCode: 404, message: 'Not joined yet.', data: { code: 'not_joined' } })
  return toPublicParticipant(me)
})
