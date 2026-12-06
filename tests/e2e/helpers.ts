import { devices, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'

export async function createRoomAsHost(browser: Browser, viewport = { width: 1024, height: 768 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'Create a game' }).click()
  await page.waitForURL(/\/r\/[A-Z2-9]{5}\/host$/)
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
  await page.getByLabel('Your nickname').fill(nickname)
  await page.getByText(role, { exact: true }).click()
  await expect(page.getByRole('radio', { name: new RegExp(role) })).toBeChecked()
  await page.getByRole('button', { name: 'Jump in!' }).click()
  await expect(page.getByRole('heading', { name: /You're in/ })).toBeVisible()
  return { context, page }
}
