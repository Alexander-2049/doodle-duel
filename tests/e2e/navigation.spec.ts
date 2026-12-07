import { expect, test } from '@playwright/test'
import { createRoomAsHost, hydrated, joinFromPhone } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-browser journeys run once')
test.setTimeout(90_000)

test('the host cancels a game in the lobby; phones are told', async ({ browser }) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')

  // The E key asks first; "keep playing" changes nothing.
  await host.page.keyboard.press('e')
  const sheet = host.page.getByRole('dialog', { name: 'Cancel this game?' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: 'keep playing' }).click()
  await expect(sheet).toBeHidden()
  await expect(host.page.getByTestId('lobby')).toBeVisible()

  // The button, then the confirmation.
  await host.page.getByRole('button', { name: 'cancel game' }).click()
  await host.page.getByTestId('confirm-end').click()
  await expect(host.page.getByTestId('cancelled')).toContainText('Game cancelled')
  await expect(host.page.getByRole('img', { name: /QR code for .*\/g\// })).toHaveCount(0) // nothing to look back at
  await expect(anna.page.getByTestId('cancelled')).toContainText('The host cancelled the game')

  for (const c of [anna, host]) await c.context.close()
})

test('back and forward: the header button, the browser buttons, and a link from outside', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  await page.goto('/')
  await hydrated(page)
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0) // nowhere to go back to from home
  await page.getByTestId('header-account').click()
  await expect(page).toHaveURL(/\/account$/)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goForward()
  await expect(page).toHaveURL(/\/account$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)

  // Opened directly (a QR code, a shared link): "Back" leads home instead of leaving the site.
  const direct = await ctx.newPage()
  await direct.goto('/stats')
  await hydrated(direct)
  await direct.getByRole('button', { name: 'Back' }).click()
  await expect(direct).toHaveURL(/\/$/)
  await ctx.close()
})

test('leaving during a round asks first; the seat stays', async ({ browser }) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const max = await joinFromPhone(browser, host.code, 'Max')
  await host.page.getByRole('button', { name: 'Start!' }).click()
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()

  await anna.page.getByRole('button', { name: 'Back' }).click()
  const sheet = anna.page.getByRole('dialog', { name: 'Leave the game?' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: 'stay' }).click()
  await expect(sheet).toBeHidden()
  await expect(anna.page).toHaveURL(new RegExp(`/r/${host.code}$`))
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()

  await anna.page.getByRole('button', { name: 'Back' }).click()
  await anna.page.getByTestId('confirm-leave').click()
  await expect(anna.page).toHaveURL(/\/$/)
  // Coming back: still in the game, no new join.
  await anna.page.goto(`/r/${host.code}`)
  await hydrated(anna.page)
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()

  // The host ends the running game, also only after a confirmation.
  await host.page.getByLabel('Game controls').getByRole('button', { name: 'end game' }).click()
  await expect(host.page.getByRole('dialog', { name: 'End the game now?' })).toBeVisible()
  await host.page.getByTestId('confirm-end').click()
  await expect(host.page.getByTestId('final')).toBeVisible()

  for (const c of [anna, max, host]) await c.context.close()
})
