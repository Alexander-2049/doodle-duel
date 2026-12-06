import { UpdateMeRequestSchema } from '#shared/schemas/avatar'
import { RoomCodeSchema, type PublicParticipant } from '#shared/schemas/room'
import { toPublicParticipant } from '../../../domain/room'

/** PATCH /api/rooms/{code}/me — change this participant's avatar; everyone sees it live. */
export default defineEventHandler(async (event): Promise<PublicParticipant> => {
  rateLimit(event, 'rooms:me', 30, 60_000)
  const code = parseParam(getRouterParam(event, 'code'), RoomCodeSchema, 'room code')
  const body = await readBody$(event, UpdateMeRequestSchema)
  await assertPhotoExists(body.avatar.photoId)

  const manager = useRoomManager()
  const token = getCookie(event, participantCookieName(code))
  const state = await manager.getState(code)
  const me = token && state ? state.participants.find((p) => p.tokenHash === hashToken(token)) : undefined
  if (!me)
    throw createError({ statusCode: 401, message: 'Join the room first.', data: { code: 'not_joined' } })

  await manager.changeAvatar(code, me.id, body.avatar).catch(toHttpError)
  const updated = (await manager.getState(code))?.participants.find((p) => p.id === me.id)
  return toPublicParticipant(updated ?? me)
})
