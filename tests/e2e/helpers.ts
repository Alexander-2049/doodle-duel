import { devices, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'

/**
 * Pages are server-rendered: a button is visible before hydration attaches its handler, and a click in that moment
 * is lost (seen once on a loaded machine: "Create a game" clicked, the page never left). Wait for the app first.
 */
export async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' })
}

export async function createRoomAsHost(browser: Browser, viewport = { width: 1024, height: 768 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.goto('/')
  await hydrated(page)
  await page.getByRole('button', { name: 'Create a game' }).click()
  await page.waitForURL(/\/r\/[A-Z2-9]{5}\/host$/)
  // The host page is server-rendered too, and commands go over the WebSocket: a click right after the navigation
  // (e.g. on a game mode) is lost before hydration or while the socket is still connecting.
  await hydrated(page)
  await page.locator('.conn--open').waitFor()
  const code = page.url().match(/\/r\/([A-Z2-9]{5})\/host/)![1]!
  return { context, page, code }
}

export async function joinFromPhone(
  browser: Browser,
  code: string,
  nickname: string,
  role: 'Play' | 'Vote' | 'Watch' = 'Play',
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...devices['Pixel 7'] })
  const page = await context.newPage()
  await page.goto(`/r/${code}`)
  await hydrated(page)
  await page.getByLabel('Your nickname').fill(nickname)
  await page.getByText(role, { exact: true }).click()
  await expect(page.getByRole('radio', { name: new RegExp(role) })).toBeChecked()
  await page.getByRole('button', { name: 'Jump in!' }).click()
  await expect(page.getByRole('heading', { name: /You're in/ })).toBeVisible()
  return { context, page }
}

/** Draws a wavy line on the phone canvas (coordinates relative to the canvas, 0..1). */
export async function scribble(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.getByTestId('draw-canvas').boundingBox())!
  const at = (p: [number, number]) => [box.x + p[0] * box.width, box.y + p[1] * box.height] as const
  await page.mouse.move(...at(from))
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) {
    const t = i / 12
    await page.mouse.move(
      ...at([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + Math.sin(t * 6) * 0.05]),
    )
  }
  await page.mouse.up()
}

/**
 * The projector wall is anonymous (no names, order shuffled per round), so a test finds a player's tile by what
 * changed: the index of the tile whose accessible name is `label`. The order is stable within a round.
 */
export async function wallIndexOf(wall: Locator, label: string): Promise<number> {
  const labels = await wall
    .getByRole('listitem')
    .evaluateAll((items) => items.map((i) => i.getAttribute('aria-label')))
  const index = labels.indexOf(label)
  expect(index, `a wall tile labelled "${label}" in ${JSON.stringify(labels)}`).toBeGreaterThanOrEqual(0)
  return index
}
