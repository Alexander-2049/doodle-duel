import { RoomCodeSchema, type PublicParticipant, type PublicRoom } from '#shared/schemas/room'
import { toPublicParticipant } from '../../../domain/room'

/**
 * GET /api/rooms/{code} — public information about an active room, plus who this browser is
 * in it (`isHost`, `me`), based on the httpOnly cookies.
 */
export default defineEventHandler(
  async (event): Promise<PublicRoom & { isHost: boolean; me: PublicParticipant | null }> => {
    rateLimit(event, 'rooms:get', 120, 60_000)
    const code = parseParam(getRouterParam(event, 'code'), RoomCodeSchema, 'room code')
    const state = await useRoomManager().getState(code)
    if (!state)
      throw createError({
        statusCode: 404,
        message: 'This room does not exist or has finished.',
        data: { code: 'room_not_found' },
      })

    const hostToken = getCookie(event, hostCookieName(code))
    const participantToken = getCookie(event, participantCookieName(code))
    const me = participantToken
      ? state.participants.find((p) => p.tokenHash === hashToken(participantToken))
      : undefined
    return {
      code: state.code,
      status: state.status,
      settings: state.settings,
      participantCount: state.participants.length,
      createdAt: state.createdAt,
      isHost: !!hostToken && hashToken(hostToken) === state.hostTokenHash,
      me: me ? toPublicParticipant(me) : null,
    }
  },
)
