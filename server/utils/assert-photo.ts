/** An avatar may only reference a photo that was really uploaded (and not expired). */
export async function assertPhotoExists(photoId: string | null | undefined): Promise<void> {
  if (!photoId) return
  if (!(await (await useAvatarPhotos()).exists(photoId))) {
    throw createError({
      statusCode: 422,
      message: 'The photo was not found, please upload it again.',
      data: { code: 'photo_not_found' },
    })
  }
}
