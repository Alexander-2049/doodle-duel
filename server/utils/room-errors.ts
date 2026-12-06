import { RoomError } from '../realtime/room-manager'

/** Maps domain/room errors to HTTP errors with a stable machine-readable code. */
export function toHttpError(err: unknown): never {
  if (err instanceof RoomError) {
    throw createError({ statusCode: err.status, message: err.message, data: { code: err.code } })
  }
  throw err
}
