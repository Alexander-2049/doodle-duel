import { expect, test } from '@playwright/test'
import { createRoomAsHost, joinFromPhone, scribble } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-device scenario runs once')
test.setTimeout(120_000)

test('J3–J5 game loop: duels on phones, results and leaderboard on the projector, host controls, final podium', async ({
  browser,
}) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const max = await joinFromPhone(browser, host.code, 'Max')
  const vera = await joinFromPhone(browser, host.code, 'Vera', 'Vote')
  const errors: string[] = []
  for (const p of [host.page, anna.page, max.page, vera.page])
    p.on('pageerror', (e) => errors.push(e.message))

  // Tech HUD (J6): live numbers; toggled by the button (mouse) and by H on any keyboard layout.
  const hud = host.page.getByTestId('tech-hud')
  await expect(hud).toBeVisible()
  await expect(hud.getByText(/^\d+$/).first()).toBeVisible({ timeout: 5000 })
  await host.page.getByRole('button', { name: /HUD/ }).click()
  await expect(hud).toHaveCount(0)
  // Russian layout: the physical H key produces "р"; the shortcut still works.
  await host.page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'р', code: 'KeyH' })),
  )
  await expect(hud).toBeVisible()

  await host.page.getByRole('button', { name: 'Start!' }).click()
  await scribble(anna.page, [0.1, 0.2], [0.9, 0.4])
  await scribble(max.page, [0.2, 0.8], [0.8, 0.2])
  await expect(
    host.page.getByTestId('live-wall').getByRole('listitem', { name: 'A drawing: 1 stroke' }),
  ).toHaveCount(2)

  // Pause freezes the round, resume continues; "next" ends the drawing phase.
  const controls = host.page.getByLabel('Game controls')
  await controls.getByRole('button', { name: /pause/ }).click()
  await expect(host.page.getByRole('status').filter({ hasText: 'paused' })).toBeVisible()
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()
  await controls.getByRole('button', { name: /resume/ }).click()
  await expect(host.page.getByRole('status').filter({ hasText: 'paused' })).toHaveCount(0)
  await host.page.keyboard.press('n') // keyboard shortcut for "next"

  // Voting: the voter judges Anna vs Max; the two players have nothing to judge (their own drawing is in it).
  await expect(host.page.getByTestId('voting')).toBeVisible()
  await expect(anna.page.getByText('Nothing to judge here')).toBeVisible()
  const pick = vera.page.getByRole('button', { name: 'Drawing A' })
  await expect(pick).toBeVisible()
  await expect(vera.page.getByRole('button', { name: 'Drawing B' })).toBeVisible()
  await pick.click()
  await expect(vera.page.getByRole('status').filter({ hasText: 'my pick' })).toBeVisible()
  // Anonymous voting: after the vote no author is shown on the phone (names come with the results).
  await vera.page.waitForTimeout(500)
  for (const name of ['Anna', 'Max']) await expect(vera.page.getByText(name, { exact: true })).toHaveCount(0)

  // Everybody has voted → the results come without waiting for the timer.
  const results = host.page.getByTestId('results')
  await expect(results).toBeVisible()
  const board = host.page.getByTestId('leaderboard')
  await expect(board.getByRole('listitem')).toHaveCount(2)
  await expect(board.getByRole('listitem', { name: /^1\. .*: 100 points$/ })).toBeVisible({ timeout: 10_000 })
  await expect(results.getByText('1 vote cast')).toBeVisible()
  await expect(results.getByRole('img', { name: /'s drawing$/ })).toHaveCount(1)

  // Exactly one of the players won the duel; their phone celebrates.
  const deltas = await Promise.all(
    [anna, max].map(async (p) => {
      await expect(p.page.getByTestId('my-delta')).toBeVisible()
      return p.page.getByTestId('my-delta').innerText()
    }),
  )
  expect([...deltas].sort()).toEqual(['+100', 'no points'])

  // Next round starts with a fresh canvas on the phones.
  await controls.getByRole('button', { name: /next/ }).click()
  await expect(host.page.getByText(/round 2 \/ 5/)).toBeVisible()
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()

  // End the game: the final podium on the projector, the final place on the phones.
  await controls.getByRole('button', { name: 'end game' }).click()
  await host.page.getByTestId('confirm-end').click()
  await expect(host.page.getByTestId('final')).toBeVisible()
  await expect(host.page.getByRole('list', { name: 'Podium' }).getByRole('listitem')).toHaveCount(1)
  await expect(host.page.getByRole('link', { name: /New game/ })).toBeVisible()
  const winner = deltas[0] === '+100' ? anna : max
  await expect(winner.page.getByTestId('my-final')).toContainText('1st')

  expect(errors).toEqual([])
  for (const c of [anna, max, vera, host]) await c.context.close()
})
