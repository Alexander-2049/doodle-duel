import { RoomCodeSchema } from '#shared/schemas/room'

/** DELETE /api/rooms/{code} — host ends the game. */
export default defineEventHandler(async (event) => {
  const code = parseParam(getRouterParam(event, 'code'), RoomCodeSchema, 'room code')
  const manager = useRoomManager()
  const state = await manager.getState(code)
  if (!state) throw createError({ statusCode: 404, message: 'Room not found.' })
  const token = getCookie(event, hostCookieName(code))
  if (!token || hashToken(token) !== state.hostTokenHash)
    throw createError({ statusCode: 403, message: 'Only the host can end the game.' })
  await manager.end(code).catch(toHttpError)
  setResponseStatus(event, 204)
  return null
})
