import { JoinRoomRequestSchema, RoomCodeSchema, type PublicParticipant } from '#shared/schemas/room'
import { isNicknameAllowed } from '../../../domain/nickname'
import { toPublicParticipant } from '../../../domain/room'

/** POST /api/rooms/{code}/join — join as player, voter or spectator. Returns 201 + participant cookie. */
export default defineEventHandler(async (event): Promise<PublicParticipant> => {
  rateLimit(event, 'rooms:join', Number(useRuntimeConfig(event).joinRateLimit) || 20, 60_000)
  const code = parseParam(getRouterParam(event, 'code'), RoomCodeSchema, 'room code')
  const body = await readBody$(event, JoinRoomRequestSchema)
  if (!isNicknameAllowed(body.nickname)) {
    throw createError({
      statusCode: 422,
      message: 'Please choose a friendlier nickname 🙂',
      data: { code: 'nickname_rejected' },
    })
  }

  await assertPhotoExists(body.avatar.photoId)

  const manager = useRoomManager()
  // Already joined from this browser? Return the existing seat instead of creating a second one.
  const existingToken = getCookie(event, participantCookieName(code))
  if (existingToken) {
    const state = await manager.getState(code)
    const existing = state?.participants.find((p) => p.tokenHash === hashToken(existingToken))
    if (existing) return toPublicParticipant(existing)
  }

  const token = createToken()
  const participant = await manager
    .join(code, {
      nickname: body.nickname,
      role: body.role,
      avatar: body.avatar,
      tokenHash: hashToken(token),
    })
    .catch(toHttpError)

  setSessionCookie(event, participantCookieName(code), token)
  setResponseStatus(event, 201)
  return toPublicParticipant(participant)
})
