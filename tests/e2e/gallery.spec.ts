import { expect, test } from '@playwright/test'
import { createRoomAsHost, joinFromPhone, scribble, hydrated, wallIndexOf } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-device scenario runs once')
test.setTimeout(120_000)

test('J4 gallery: the host hides a drawing live, everyone gets the gallery with replay, filters and numbers', async ({
  browser,
  request,
}) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const max = await joinFromPhone(browser, host.code, 'Max')
  const kate = await joinFromPhone(browser, host.code, 'Kate')
  const vera = await joinFromPhone(browser, host.code, 'Vera', 'Vote')
  const errors: string[] = []
  for (const p of [host.page, anna.page, vera.page]) p.on('pageerror', (e) => errors.push(e.message))

  await host.page.getByRole('button', { name: 'Start!' }).click()
  await scribble(anna.page, [0.1, 0.2], [0.9, 0.4])
  await scribble(max.page, [0.2, 0.8], [0.8, 0.2])
  const wall = host.page.getByTestId('live-wall')
  await expect(wall.getByRole('listitem', { name: 'A drawing: 1 stroke' })).toHaveCount(2)
  // The wall is anonymous: Kate's tile is the one still empty before she draws.
  const kateTile = wall.getByRole('listitem').nth(await wallIndexOf(wall, 'A drawing: 0 strokes'))
  await scribble(kate.page, [0.5, 0.1], [0.5, 0.9])
  await expect(kateTile).toHaveAttribute('aria-label', 'A drawing: 1 stroke')

  // Moderation on the projector: hide Kate's drawing (the button appears on hover, works by keyboard too).
  await kateTile.hover()
  await kateTile.getByRole('button', { name: 'Hide this drawing' }).click()
  await expect(kateTile.getByText('hidden by the host')).toBeVisible()
  await expect(kateTile.getByRole('button', { name: 'Show this drawing' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // Voting without the hidden drawing: only Anna vs Max is left. Vera judges it, and so does Kate: her own
  // drawing is out, but she is still a judge.
  await host.page.getByLabel('Game controls').getByRole('button', { name: /next/ }).click()
  await expect(host.page.getByTestId('voting')).toBeVisible()
  await expect(anna.page.getByText('Nothing to judge here')).toBeVisible()
  await vera.page.getByRole('button', { name: 'Drawing A' }).click()
  await expect(vera.page.getByText('All judged! 🎉')).toBeVisible()
  // The last vote ends the voting early (the results follow a moment later).
  await kate.page.getByRole('button', { name: 'Drawing A' }).click()
  await expect(host.page.getByTestId('results')).toBeVisible()

  await host.page.getByLabel('Game controls').getByRole('button', { name: 'end game' }).click()
  await host.page.getByTestId('confirm-end').click()
  await expect(host.page.getByTestId('final')).toBeVisible()
  await expect(host.page.getByRole('img', { name: /QR code for .*\/g\// })).toBeVisible()

  // A phone opens the gallery from its final screen: two drawings, Kate's is not there.
  await anna.page.getByTestId('gallery-link').click()
  await anna.page.waitForURL(/\/g\/[A-Z2-9]{5}-[0-9a-z]+$/)
  const gameId = anna.page.url().split('/g/')[1]!
  const grid = anna.page.getByTestId('gallery-grid')
  await expect(grid.getByRole('listitem')).toHaveCount(2)
  await expect(grid.getByText('Kate')).toHaveCount(0)
  await expect(anna.page.getByTestId('players-table')).toContainText('Vera')
  // Numbers come from the aggregation pipelines: 2 visible drawings, 2 votes.
  await expect(anna.page.getByLabel('Numbers')).toContainText('2drawings')
  await expect(anna.page.getByLabel('Numbers')).toContainText('2votes')

  // Filters live in the URL; a replay opens in a sheet.
  await anna.page.getByRole('group', { name: 'Round' }).getByRole('button', { name: 'round 1' }).click()
  await expect(anna.page).toHaveURL(/\?round=1$/)
  await anna.page.getByTestId('players-table').getByRole('button', { name: 'Max' }).click()
  await expect(anna.page).toHaveURL(/author=/)
  await expect(grid.getByRole('listitem')).toHaveCount(1)
  await grid.getByRole('button', { name: /Replay Max's drawing from round 1/ }).click()
  const replay = anna.page.getByTestId('replay')
  await expect(replay).toBeVisible()
  await expect(replay.getByRole('button', { name: '↻ replay' })).toBeVisible()
  await expect(replay.getByTestId('gallery-moderate')).toHaveCount(0) // not the host
  await anna.page.keyboard.press('Escape')
  await expect(replay).toBeHidden()

  // REST: the hidden drawing is never sent to others, and only the host may moderate.
  const anonymous = await request.get(`/api/games/${gameId}/drawings`)
  expect((await anonymous.json()).map((d: { hidden: boolean }) => d.hidden)).toEqual([false, false])
  const kateId = (await (await request.get(`/api/games/${gameId}`)).json()).players.find(
    (p: { nickname: string }) => p.nickname === 'Kate',
  ).id
  const forbidden = await request.patch(`/api/games/${gameId}/drawings/1/${kateId}`, {
    data: { hidden: false },
  })
  expect(forbidden.status()).toBe(403)
  expect((await request.get(`/api/games/${host.code}-zzzzzz`)).status()).toBe(404)

  // The host sees Kate's drawing blurred in the gallery and shows it again.
  await host.page.getByTestId('gallery-link').click()
  await host.page.waitForURL(/\/g\//)
  const hostGrid = host.page.getByTestId('gallery-grid')
  await expect(hostGrid.getByRole('listitem')).toHaveCount(3)
  await hostGrid.getByRole('button', { name: /Replay Kate's drawing/ }).click()
  await expect(host.page.getByTestId('replay')).toContainText('only you can see it')
  await host.page.getByTestId('gallery-moderate').click()
  await expect(host.page.getByTestId('gallery-moderate')).toHaveText(/hide from everyone/)

  await anna.page.goto(`/g/${gameId}`)

  await hydrated(anna.page)
  await expect(anna.page.getByTestId('gallery-grid').getByRole('listitem')).toHaveCount(3)

  // Site statistics.
  await anna.page.getByRole('link', { name: 'all games in numbers' }).click()
  await expect(anna.page.getByRole('heading', { name: 'Doodle Duel in numbers' })).toBeVisible()
  await expect(anna.page.getByTestId('site-numbers')).toContainText(/\d+games? finished/)
  const stats = await (await request.get('/api/stats')).json()
  expect(stats.finishedGames).toBeGreaterThanOrEqual(1)
  expect(stats.drawings).toBeGreaterThanOrEqual(3)
  expect(stats.perDay).toHaveLength(7)

  expect(errors).toEqual([])
  for (const c of [host, anna, max, kate, vera]) await c.context.close()
})
