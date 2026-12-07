import { CreateRoomRequestSchema, RoomSettingsSchema, type CreateRoomResponse } from '#shared/schemas/room'

/**
 * POST /api/rooms — create a game. No account needed: the creator becomes the host
 * and receives the host token in an httpOnly cookie. A signed-in creator also becomes the owner.
 */
export default defineEventHandler(async (event): Promise<CreateRoomResponse> => {
  rateLimit(event, 'rooms:create', Number(useRuntimeConfig(event).createRateLimit) || 10, 60_000)
  const body = await readBody$(event, CreateRoomRequestSchema)
  const settings = RoomSettingsSchema.parse(body.settings ?? {})

  const hostToken = createToken()
  // Signed in? The game appears in "my games" (accounts are optional: no session, no owner).
  const { user } = await getUserSession(event)
  // The pack's prompts are copied into the game: built-in packs for everyone, own packs for their owner.
  const pack = (await resolvePack(settings.packId, user?.id)) ?? packNotFound()
  const room = await useRoomManager()
    .createRoom({
      settings,
      hostTokenHash: hashToken(hostToken),
      ownerId: user?.id ?? null,
      prompts: pack.prompts,
    })
    .catch(toHttpError)

  setSessionCookie(event, hostCookieName(room.code), hostToken)
  setResponseStatus(event, 201)
  setResponseHeader(event, 'Location', `/api/rooms/${room.code}`)
  return { code: room.code }
})
