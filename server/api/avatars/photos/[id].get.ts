/** GET /api/avatars/photos/{id} — the normalised WebP photo (immutable, cached for a year). */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[a-f0-9]{24}$/.test(id)) throw createError({ statusCode: 400, message: 'Invalid photo id.' })
  const photo = await (await useAvatarPhotos()).find(id)
  if (!photo) throw createError({ statusCode: 404, message: 'Photo not found.' })

  setResponseHeaders(event, {
    'Content-Type': photo.contentType,
    'Content-Length': String(photo.data.length),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  })
  return photo.data
})
