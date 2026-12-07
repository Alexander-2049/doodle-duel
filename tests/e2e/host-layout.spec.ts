import { expect, test } from '@playwright/test'
import { hydrated } from './helpers'
import { HOST_VIEWPORTS } from '../../playwright.config'

// AC7.2: the host screen has no overflow at any supported format, and the side panel
// moves to a column on wide screens and to a bottom strip otherwise.
for (const [name, viewport] of Object.entries(HOST_VIEWPORTS)) {
  test(`host layout fits ${name} (${viewport.width}×${viewport.height})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    await page.goto('/styleguide/host')
    await hydrated(page)

    const stage = page.getByRole('region', { name: 'Stage' })
    const side = page.getByRole('complementary', { name: 'Scores and stats' })
    await expect(stage).toBeVisible()
    await expect(side).toBeVisible()

    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    }))
    expect(overflow.x).toBeLessThanOrEqual(0)
    expect(overflow.y).toBeLessThanOrEqual(0)

    const s = (await stage.boundingBox())!
    const a = (await side.boundingBox())!
    const wide = viewport.width / viewport.height >= 16 / 10
    if (wide)
      expect(a.x).toBeGreaterThanOrEqual(s.x + s.width - 1) // side column on the right
    else expect(a.y).toBeGreaterThanOrEqual(s.y + s.height - 1) // strip below the stage
    await context.close()
  })
}

test('styleguide renders all component groups', async ({ page }) => {
  await page.goto('/styleguide')
  await hydrated(page)
  for (const heading of ['Marker colours', 'Buttons', 'Inputs', 'Pencil timer', 'Cards, stickers & stamps']) {
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
  }
  await expect(page.getByRole('timer')).toBeVisible()
})

test('theme toggle switches paper ⇄ chalkboard and survives reload', async ({ page }) => {
  await page.goto('/')
  await hydrated(page)
  await page.getByRole('button', { name: /switch to chalkboard theme/i }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'chalkboard')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'chalkboard')
})
