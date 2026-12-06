// Starts a real MongoDB (single-node replica set) for local development without Docker.
// The official mongod binary is downloaded once by mongodb-memory-server and cached.
// Data persists in .data/mongo between runs.
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { MongoMemoryReplSet } from 'mongodb-memory-server'

const dbPath = resolve('.data/mongo')
mkdirSync(dbPath, { recursive: true })

const replSet = await MongoMemoryReplSet.create({
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
  instanceOpts: [{ port: 27017, dbPath }],
})

console.log(`MongoDB is running: ${replSet.getUri()}`)
console.log(`Data directory:     ${dbPath}`)
console.log('Press Ctrl+C to stop.')

const stop = async () => {
  await replSet.stop({ doCleanup: false })
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
