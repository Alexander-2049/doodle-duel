import { MongoClient, type Db } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import {
  PHOTO_TTL_MS,
  avatarPhotosCollection,
  createAvatarPhotosRepository,
  ensureAvatarPhotoIndexes,
} from '../../server/repositories/avatar-photos'

let client: MongoClient
let db: Db
beforeAll(async () => {
  client = await new MongoClient(inject('mongoUri')).connect()
  db = client.db(`photos-test-${Date.now()}`)
  await ensureAvatarPhotoIndexes(db)
})
afterAll(async () => {
  await db.dropDatabase()
  await client.close()
})

describe('avatar photos repository (real MongoDB)', () => {
  it('stores binary photos with an expiry and a TTL index', async () => {
    const repo = createAvatarPhotosRepository(db)
    const data = Buffer.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3])
    const now = new Date('2026-12-06T10:00:00Z')
    const id = await repo.insert({ data, width: 256, height: 256 }, now)

    expect(id).toMatch(/^[a-f0-9]{24}$/)
    const found = await repo.find(id)
    expect(found?.data.equals(data)).toBe(true)
    expect(found?.contentType).toBe('image/webp')
    expect(await repo.exists(id)).toBe(true)

    const raw = await avatarPhotosCollection(db).findOne({})
    expect(raw?.expiresAt.getTime()).toBe(now.getTime() + PHOTO_TTL_MS)
    const ttl = (await avatarPhotosCollection(db).indexes()).find((i) => i.name === 'ttl_expiresAt')
    expect(ttl).toMatchObject({ expireAfterSeconds: 0 })
  })

  it('treats unknown and malformed ids as missing', async () => {
    const repo = createAvatarPhotosRepository(db)
    expect(await repo.find('000000000000000000000000')).toBeNull()
    expect(await repo.find('not-an-id')).toBeNull()
    expect(await repo.exists('zzz')).toBe(false)
  })
})
