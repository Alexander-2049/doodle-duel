import { CreateRoomRequestSchema, RoomSettingsSchema, type CreateRoomResponse } from '#shared/schemas/room'

/**
 * POST /api/rooms — create a game. No account needed: the creator becomes the host
 * and receives the host token in an httpOnly cookie.
 */
export default defineEventHandler(async (event): Promise<CreateRoomResponse> => {
  rateLimit(event, 'rooms:create', Number(useRuntimeConfig(event).createRateLimit) || 10, 60_000)
  const body = await readBody$(event, CreateRoomRequestSchema)
  const settings = RoomSettingsSchema.parse(body.settings ?? {})

  const hostToken = createToken()
  const room = await useRoomManager()
    .createRoom({ settings, hostTokenHash: hashToken(hostToken) })
    .catch(toHttpError)

  setSessionCookie(event, hostCookieName(room.code), hostToken)
  setResponseStatus(event, 201)
  setResponseHeader(event, 'Location', `/api/rooms/${room.code}`)
  return { code: room.code }
})
