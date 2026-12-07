import { ObjectId, type Collection, type Db } from 'mongodb'

/** Own theme packs of account users (spec AC5.2). Every query is scoped to the owner: nobody sees another's packs. */
export interface ThemePackDoc {
  _id: ObjectId
  ownerId: string
  name: string
  prompts: string[]
  createdAt: Date
  updatedAt: Date
}

export interface OwnPack {
  id: string
  name: string
  prompts: string[]
  updatedAt: number
}

export function themePacksCollection(db: Db): Collection<ThemePackDoc> {
  return db.collection<ThemePackDoc>('theme_packs')
}

export async function ensureThemePackIndexes(db: Db): Promise<void> {
  await themePacksCollection(db).createIndexes([{ key: { ownerId: 1, updatedAt: -1 }, name: 'owner_recent' }])
}

const toOwn = (d: ThemePackDoc): OwnPack => ({
  id: d._id.toHexString(),
  name: d.name,
  prompts: d.prompts,
  updatedAt: d.updatedAt.getTime(),
})
const oid = (id: string) => (ObjectId.isValid(id) && /^[0-9a-f]{24}$/.test(id) ? new ObjectId(id) : null)

export function createThemePacksRepository(db: Db) {
  const packs = themePacksCollection(db)
  return {
    /** Newest first, without the prompts' text (only how many). */
    async listByOwner(ownerId: string): Promise<(Omit<OwnPack, 'prompts'> & { count: number })[]> {
      const docs = await packs
        .aggregate<{ _id: ObjectId; name: string; updatedAt: Date; count: number }>([
          { $match: { ownerId } },
          { $sort: { updatedAt: -1 } },
          { $project: { name: 1, updatedAt: 1, count: { $size: '$prompts' } } },
        ])
        .toArray()
      return docs.map((d) => ({
        id: d._id.toHexString(),
        name: d.name,
        updatedAt: d.updatedAt.getTime(),
        count: d.count,
      }))
    },

    async countByOwner(ownerId: string): Promise<number> {
      return packs.countDocuments({ ownerId })
    },

    /** One pack of this owner, or null (also for someone else's pack: it does not exist for them). */
    async find(id: string, ownerId: string): Promise<OwnPack | null> {
      const _id = oid(id)
      const doc = _id ? await packs.findOne({ _id, ownerId }) : null
      return doc ? toOwn(doc) : null
    },

    async create(
      ownerId: string,
      input: { name: string; prompts: string[] },
      now = new Date(),
    ): Promise<OwnPack> {
      const doc: ThemePackDoc = { _id: new ObjectId(), ownerId, ...input, createdAt: now, updatedAt: now }
      await packs.insertOne(doc)
      return toOwn(doc)
    },

    /** Replaces name and prompts (add, remove, reorder in one go); null when it is not this owner's pack. */
    async update(
      id: string,
      ownerId: string,
      input: { name: string; prompts: string[] },
      now = new Date(),
    ): Promise<OwnPack | null> {
      const _id = oid(id)
      if (!_id) return null
      const doc = await packs.findOneAndUpdate(
        { _id, ownerId },
        { $set: { name: input.name, prompts: input.prompts, updatedAt: now } },
        { returnDocument: 'after' },
      )
      return doc ? toOwn(doc) : null
    },

    async delete(id: string, ownerId: string): Promise<boolean> {
      const _id = oid(id)
      return !!_id && (await packs.deleteOne({ _id, ownerId })).deletedCount === 1
    },

    /** Account deleted: its packs go with it (they are personal, unlike played games). */
    async deleteByOwner(ownerId: string): Promise<void> {
      await packs.deleteMany({ ownerId })
    },
  }
}

export type ThemePacksRepository = ReturnType<typeof createThemePacksRepository>
