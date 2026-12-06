import { MongoClient, type Db } from 'mongodb'

let client: MongoClient | null = null
let connecting: Promise<MongoClient> | null = null

/** Lazily creates one shared MongoClient for the whole Nitro process. */
export async function useMongoClient(): Promise<MongoClient> {
  if (client) return client
  if (!connecting) {
    const { mongoUri } = useRuntimeConfig()
    const c = new MongoClient(mongoUri, {
      serverSelectionTimeoutMS: 3000,
      appName: 'doodle-duel',
    })
    connecting = c
      .connect()
      .then((connected) => {
        client = connected
        return connected
      })
      .catch((err: unknown) => {
        connecting = null
        throw err
      })
  }
  return connecting
}

export async function useDb(): Promise<Db> {
  const { mongoDbName } = useRuntimeConfig()
  return (await useMongoClient()).db(mongoDbName)
}

export async function closeMongo(): Promise<void> {
  await client?.close()
  client = null
  connecting = null
}
