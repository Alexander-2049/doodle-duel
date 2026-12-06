import { ObjectId, type Collection, type Db } from 'mongodb'

/** Optional accounts. Only what is needed: email (to sign in), a display name and the password hash. */
export interface UserDoc {
  _id: ObjectId
  email: string
  name: string
  passwordHash: string
  createdAt: Date
}

export class DuplicateEmailError extends Error {}

export function usersCollection(db: Db): Collection<UserDoc> {
  return db.collection<UserDoc>('users')
}

export async function ensureUserIndexes(db: Db): Promise<void> {
  await usersCollection(db).createIndexes([{ key: { email: 1 }, name: 'email_unique', unique: true }])
}

const toPublic = (u: UserDoc) => ({ id: u._id.toHexString(), name: u.name, email: u.email })

export function createUsersRepository(db: Db) {
  const users = usersCollection(db)
  return {
    /** Emails arrive normalised (trimmed, lower case) from the schema; the unique index does the rest. */
    async create(input: { email: string; name: string; passwordHash: string }, now = new Date()) {
      const doc: UserDoc = { _id: new ObjectId(), ...input, createdAt: now }
      try {
        await users.insertOne(doc)
      } catch (err) {
        if ((err as { code?: number }).code === 11000) throw new DuplicateEmailError(input.email)
        throw err
      }
      return toPublic(doc)
    },

    async findByEmail(email: string): Promise<UserDoc | null> {
      return users.findOne({ email })
    },

    async findById(id: string) {
      if (!ObjectId.isValid(id)) return null
      const doc = await users.findOne({ _id: new ObjectId(id) })
      return doc ? toPublic(doc) : null
    },

    async delete(id: string): Promise<boolean> {
      if (!ObjectId.isValid(id)) return false
      return (await users.deleteOne({ _id: new ObjectId(id) })).deletedCount === 1
    },
  }
}

export type UsersRepository = ReturnType<typeof createUsersRepository>
