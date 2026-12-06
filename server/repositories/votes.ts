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
    { key: { at: 1 }, name: 'at' },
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

    /** Votes per round, duels judged per voter and the closest duel of a game (one $facet aggregation). */
    async aggregateGame(game: GameKey, maxRound: number, hidden: string[] = []) {
      // "round:participantId" of hidden drawings: their duels cannot be the closest duel (nobody may see them).
      const hiddenSides = hidden.flatMap((key) => {
        const i = key.indexOf(':')
        const round = Number(key.slice(0, i))
        const id = key.slice(i + 1)
        return [
          { round, winnerId: id },
          { round, loserId: id },
        ]
      })
      const [r] = await votes
        .aggregate<{
          perRound: { round: number; votes: number }[]
          perVoter: { voterId: string; judged: number }[]
          closest: { round: number; pairKey: string; split: { winnerId: string; votes: number }[] }[]
        }>([
          { $match: { ...game, round: { $lte: maxRound } } },
          {
            $facet: {
              perRound: [
                { $group: { _id: '$round', votes: { $sum: 1 } } },
                { $project: { _id: 0, round: '$_id', votes: 1 } },
                { $sort: { round: 1 } },
              ],
              perVoter: [
                { $group: { _id: '$voterId', judged: { $sum: 1 } } },
                { $project: { _id: 0, voterId: '$_id', judged: 1 } },
              ],
              // votes per side of each duel → the duel with the smallest gap (then the most votes)
              closest: [
                ...(hiddenSides.length > 0 ? [{ $match: { $nor: hiddenSides } }] : []),
                {
                  $group: {
                    _id: { round: '$round', pairKey: '$pairKey', winnerId: '$winnerId' },
                    votes: { $sum: 1 },
                  },
                },
                {
                  $group: {
                    _id: { round: '$_id.round', pairKey: '$_id.pairKey' },
                    split: { $push: { winnerId: '$_id.winnerId', votes: '$votes' } },
                    total: { $sum: '$votes' },
                    most: { $max: '$votes' },
                  },
                },
                { $match: { total: { $gte: 2 } } },
                // gap = most − (total − most); with one side only, the gap is the total
                { $addFields: { gap: { $subtract: [{ $multiply: ['$most', 2] }, '$total'] } } },
                { $sort: { gap: 1, total: -1, '_id.round': 1 } },
                { $limit: 1 },
                { $project: { _id: 0, round: '$_id.round', pairKey: '$_id.pairKey', split: 1 } },
              ],
            },
          },
        ])
        .toArray()
      return { perRound: r?.perRound ?? [], perVoter: r?.perVoter ?? [], closest: r?.closest[0] ?? null }
    },

    async perDay(since: Date): Promise<{ day: string; votes: number }[]> {
      return votes
        .aggregate<{ day: string; votes: number }>([
          { $match: { at: { $gte: since } } },
          { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } }, votes: { $sum: 1 } } },
          { $project: { _id: 0, day: '$_id', votes: 1 } },
          { $sort: { day: 1 } },
        ])
        .toArray()
    },

    async count(): Promise<number> {
      return votes.estimatedDocumentCount()
    },

    async findRound(game: GameKey, round: number): Promise<VoteDoc[]> {
      return votes.find({ ...game, round }, { projection: { _id: 0 } }).toArray()
    },
  }
}

export type VotesRepository = ReturnType<typeof createVotesRepository>
