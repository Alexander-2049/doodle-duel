import type { Collection, Db } from 'mongodb'
import type { GameKey } from './drawings'

export const VOTE_TTL_MS = 30 * 24 * 60 * 60 * 1000

/** One vote in one duel. Duel sides are participant ids here (the opaque drawing ids exist only on the wire). */
export interface VoteDoc extends GameKey {
  round: number
  voterId: string
  /** Sorted "a~b" of the two authors' participant ids. */
  pairKey: string
  winnerId: string
  loserId: string
  at: Date
  expiresAt: Date
}

export function votesCollection(db: Db): Collection<VoteDoc> {
  return db.collection<VoteDoc>('votes')
}

export async function ensureVoteIndexes(db: Db): Promise<void> {
  await votesCollection(db).createIndexes([
    {
      key: { roomCode: 1, roomCreatedAt: 1, round: 1, voterId: 1, pairKey: 1 },
      name: 'one_vote_per_voter_per_duel',
      unique: true,
    },
    { key: { expiresAt: 1 }, name: 'ttl_expiresAt', expireAfterSeconds: 0 },
  ])
}

export type NewVote = Pick<VoteDoc, 'round' | 'voterId' | 'pairKey' | 'winnerId' | 'loserId'>

export function createVotesRepository(db: Db) {
  const votes = votesCollection(db)
  return {
    /** Inserts votes; a duplicate (same voter, same duel) is ignored instead of failing the batch. */
    async insertMany(game: GameKey, items: NewVote[], now = new Date()): Promise<void> {
      if (items.length === 0) return
      try {
        await votes.insertMany(
          items.map((v) => ({
            ...game,
            ...v,
            at: now,
            expiresAt: new Date(game.roomCreatedAt + VOTE_TTL_MS),
          })),
          { ordered: false },
        )
      } catch (err) {
        const writeErrors = (err as { writeErrors?: { code: number }[] }).writeErrors
        if (!writeErrors || writeErrors.some((e) => e.code !== 11000)) throw err
      }
    },

    async findRound(game: GameKey, round: number): Promise<VoteDoc[]> {
      return votes.find({ ...game, round }, { projection: { _id: 0 } }).toArray()
    },
  }
}

export type VotesRepository = ReturnType<typeof createVotesRepository>
