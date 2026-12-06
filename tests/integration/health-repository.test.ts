import { MongoClient } from 'mongodb'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { pingDatabase } from '../../server/repositories/health'

describe('pingDatabase (real MongoDB)', () => {
  let client: MongoClient

  beforeAll(async () => {
    client = await new MongoClient(inject('mongoUri')).connect()
  })
  afterAll(async () => {
    await client.close()
  })

  it('reports ok and a latency when the database answers', async () => {
    const result = await pingDatabase(client.db('health-test'))
    expect(result.ok).toBe(true)
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
  })

  it('reports an error instead of throwing when the database is unreachable', async () => {
    const dead = new MongoClient('mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=300&directConnection=true')
    const result = await pingDatabase(dead.db('x'))
    expect(result).toMatchObject({ ok: false, latencyMs: null })
    expect(result.error).toBeTruthy()
    await dead.close()
  })
})
