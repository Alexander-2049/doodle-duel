import { PHOTO_MAX_UPLOAD_BYTES, type PhotoUploadResponse } from '#shared/schemas/avatar'
import { InvalidPhotoError, normalizeAvatarPhoto } from '../../../media/avatar-photo'

/**
 * POST /api/avatars/photos (multipart/form-data: `photo` file + `consent=true`).
 * The photo is re-encoded on the server (metadata stripped) and stored in MongoDB.
 */
export default defineEventHandler(async (event): Promise<PhotoUploadResponse> => {
  rateLimit(event, 'avatars:photo', 10, 10 * 60_000)

  const length = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (length > PHOTO_MAX_UPLOAD_BYTES + 16 * 1024) {
    throw createError({
      statusCode: 413,
      message: 'The photo is too large (max 1 MB).',
      data: { code: 'too_large' },
    })
  }

  const parts = await readMultipartFormData(event)
  const photo = parts?.find((p) => p.name === 'photo' && p.data.length > 0)
  const consent = parts?.find((p) => p.name === 'consent')?.data.toString()
  if (consent !== 'true') {
    throw createError({
      statusCode: 400,
      message: 'Please confirm that you agree to show this photo.',
      data: { code: 'consent_required' },
    })
  }
  if (!photo)
    throw createError({ statusCode: 400, message: 'No photo attached.', data: { code: 'photo_missing' } })
  if (photo.data.length > PHOTO_MAX_UPLOAD_BYTES) {
    throw createError({
      statusCode: 413,
      message: 'The photo is too large (max 1 MB).',
      data: { code: 'too_large' },
    })
  }

  let normalized
  try {
    normalized = await normalizeAvatarPhoto(photo.data)
  } catch (err) {
    if (err instanceof InvalidPhotoError) {
      throw createError({ statusCode: 415, message: err.message, data: { code: 'unsupported_image' } })
    }
    throw err
  }

  const photoId = await (await useAvatarPhotos()).insert(normalized)
  const url = `/api/avatars/photos/${photoId}`
  setResponseStatus(event, 201)
  setResponseHeader(event, 'Location', url)
  return { photoId, url }
})
