import type { SiteStats } from '#shared/schemas/gallery'

const DAY = 24 * 60 * 60 * 1000

/** GET /api/stats — site-wide numbers for the last 30 days (aggregation pipelines over rooms, drawings, votes). */
export default defineEventHandler(async (event): Promise<SiteStats> => {
  rateLimit(event, 'stats', 30, 60_000)
  const repos = useRepositories()
  const since = new Date(Date.now() - 30 * DAY)
  const week = new Date(Date.now() - 6 * DAY)
  week.setUTCHours(0, 0, 0, 0)
  const [rooms, drawings, votes, drawingsPerDay, votesPerDay] = await Promise.all([
    repos.rooms().then((r) => r.siteStats(since)),
    repos.drawings().then((r) => r.countVisible()),
    repos.votes().then((r) => r.count()),
    repos.drawings().then((r) => r.perDay(week)),
    repos.votes().then((r) => r.perDay(week)),
  ])
  // Seven days, also the empty ones (a chart needs them).
  const perDay = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(week.getTime() + i * DAY).toISOString().slice(0, 10)
    return {
      day,
      drawings: drawingsPerDay.find((d) => d.day === day)?.drawings ?? 0,
      votes: votesPerDay.find((v) => v.day === day)?.votes ?? 0,
    }
  })
  setHeader(event, 'cache-control', 'public, max-age=30')
  return {
    games: rooms.games,
    finishedGames: rooms.finished,
    players: rooms.players,
    drawings,
    votes,
    perDay,
    topPrompts: rooms.topPrompts,
  }
})
