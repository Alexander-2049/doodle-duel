import { Binary, ObjectId, type Collection, type Db } from 'mongodb'

/** Photos of anonymous players live as long as rooms do (spec §4, §8). */
export const PHOTO_TTL_MS = 30 * 24 * 60 * 60 * 1000

export interface AvatarPhotoDoc {
  _id: ObjectId
  data: Binary
  contentType: 'image/webp'
  bytes: number
  width: number
  height: number
  createdAt: Date
  expiresAt: Date
}

export function avatarPhotosCollection(db: Db): Collection<AvatarPhotoDoc> {
  return db.collection<AvatarPhotoDoc>('avatarPhotos')
}

export async function ensureAvatarPhotoIndexes(db: Db): Promise<void> {
  await avatarPhotosCollection(db).createIndex(
    { expiresAt: 1 },
    { name: 'ttl_expiresAt', expireAfterSeconds: 0 },
  )
}

export function createAvatarPhotosRepository(db: Db) {
  const photos = avatarPhotosCollection(db)
  return {
    async insert(photo: { data: Buffer; width: number; height: number }, now = new Date()): Promise<string> {
      const _id = new ObjectId()
      await photos.insertOne({
        _id,
        data: new Binary(photo.data),
        contentType: 'image/webp',
        bytes: photo.data.length,
        width: photo.width,
        height: photo.height,
        createdAt: now,
        expiresAt: new Date(now.getTime() + PHOTO_TTL_MS),
      })
      return _id.toHexString()
    },

    async find(id: string): Promise<{ data: Buffer; contentType: string; createdAt: Date } | null> {
      if (!ObjectId.isValid(id)) return null
      const doc = await photos.findOne({ _id: new ObjectId(id) })
      return doc
        ? { data: Buffer.from(doc.data.buffer), contentType: doc.contentType, createdAt: doc.createdAt }
        : null
    },

    async exists(id: string): Promise<boolean> {
      if (!ObjectId.isValid(id)) return false
      return (await photos.countDocuments({ _id: new ObjectId(id) }, { limit: 1 })) > 0
    },
  }
}

export type AvatarPhotosRepository = ReturnType<typeof createAvatarPhotosRepository>
