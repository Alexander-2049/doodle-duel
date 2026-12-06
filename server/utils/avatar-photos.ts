import {
  createAvatarPhotosRepository,
  ensureAvatarPhotoIndexes,
  type AvatarPhotosRepository,
} from '../repositories/avatar-photos'

let repoPromise: Promise<AvatarPhotosRepository> | null = null

export function useAvatarPhotos(): Promise<AvatarPhotosRepository> {
  repoPromise ??= (async () => {
    const db = await useDb()
    await ensureAvatarPhotoIndexes(db)
    return createAvatarPhotosRepository(db)
  })().catch((err: unknown) => {
    repoPromise = null
    throw err
  })
  return repoPromise
}
