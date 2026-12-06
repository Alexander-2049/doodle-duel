import sharp, { type Metadata } from 'sharp'
import { PHOTO_SIZE_PX } from '#shared/schemas/avatar'

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'gif'])

export class InvalidPhotoError extends Error {}

/**
 * Normalises an uploaded photo for use as an avatar face (ADR-0008):
 * - the format is detected from the bytes, not from the file name or Content-Type;
 * - the image is rotated by its EXIF orientation, then **all metadata (EXIF, GPS, ICC) is dropped**;
 * - it is cropped to a 256×256 square and re-encoded as WebP, so whatever was hidden in the original file is gone.
 */
export async function normalizeAvatarPhoto(
  input: Buffer,
): Promise<{ data: Buffer; width: number; height: number }> {
  let meta: Metadata
  try {
    meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata()
  } catch {
    throw new InvalidPhotoError('This file is not an image.')
  }
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) {
    throw new InvalidPhotoError('Only JPEG, PNG, WebP, HEIC, AVIF or GIF images are accepted.')
  }
  try {
    const data = await sharp(input, { limitInputPixels: 40_000_000, animated: false })
      .rotate()
      .resize(PHOTO_SIZE_PX, PHOTO_SIZE_PX, { fit: 'cover', position: 'attention' })
      .webp({ quality: 82, effort: 4 })
      .toBuffer()
    return { data, width: PHOTO_SIZE_PX, height: PHOTO_SIZE_PX }
  } catch {
    throw new InvalidPhotoError('The image could not be processed.')
  }
}
