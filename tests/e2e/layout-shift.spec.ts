import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createRoomAsHost, hydrated } from './helpers'

/**
 * The UI never jumps (user feedback, step 13): pages arrive as their final frame (server-rendered, fonts preloaded),
 * text that appears while typing has its place reserved, and a language switch does not wait for new fonts.
 */
test.skip(({ isMobile }) => isMobile, 'measured once, on a desktop and a phone size inside')
test.setTimeout(90_000)

/** Records every layout shift (also those right after input, which the CLS metric would forgive). */
async function recordShifts(context: BrowserContext) {
  await context.addInitScript(() => {
    const w = window as unknown as { __shifts: { at: number; value: number }[] }
    w.__shifts = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { startTime: number; value: number }[])
        w.__shifts.push({ at: e.startTime, value: e.value })
    }).observe({ type: 'layout-shift', buffered: true })
  })
}
const shifts = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __shifts: { value: number }[] }).__shifts.reduce((s, e) => s + e.value, 0),
  )

test('pages load as their final frame: no layout shift', async ({ browser }) => {
  const { context: hostCtx, page: host, code } = await createRoomAsHost(browser, { width: 1366, height: 657 })
  const hostUrl = host.url()
  await recordShifts(hostCtx)
  for (const [name, viewport] of [
    ['desktop', { width: 1366, height: 657 }],
    ['phone', { width: 390, height: 664 }],
  ] as const) {
    const ctx = await browser.newContext({ viewport })
    await recordShifts(ctx)
    const page = await ctx.newPage()
    for (const path of ['/', '/account', `/r/${code}`, '/stats']) {
      await page.goto(path)
      await hydrated(page)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(500)
      expect(await shifts(page), `${name} ${path}`).toBeLessThanOrEqual(0.01)
    }
    await ctx.close()
  }
  // The host screen (a projector): reloaded, it is the lobby from the first frame, not "Loading…" swapped later.
  await host.goto(hostUrl)
  await hydrated(host)
  await host.waitForTimeout(2500) // WebSocket snapshot, first pings, first HUD numbers
  expect(await shifts(host), 'host lobby').toBeLessThanOrEqual(0.01)
  expect(await host.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(657)
  await hostCtx.close()
})

test('a language switch needs no new fonts, and the flags stay where they were clicked', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 657 }, locale: 'en-GB' })
  const page = await ctx.newPage()
  const fonts: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('.woff2')) fonts.push(r.url())
  })
  await page.goto('/')
  await hydrated(page)
  // The other languages' subsets are fetched while the page is idle.
  await expect.poll(() => fonts.filter((f) => /cyrillic|latin-ext/.test(f)).length).toBeGreaterThanOrEqual(3)
  await page.waitForLoadState('networkidle')
  for (const lang of ['ru', 'lv', 'en']) {
    const flag = page.getByTestId(`lang-${lang}`).first()
    const before = await flag.boundingBox()
    const fetched = fonts.length
    await flag.click()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await page.waitForTimeout(400)
    expect(fonts.length, `${lang}: no font downloaded on the switch`).toBe(fetched)
    expect(await flag.boundingBox(), `${lang}: the flag did not move`).toEqual(before)
  }
  await ctx.close()
})

test('messages under inputs appear in reserved space: nothing below moves while typing', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 } })
  const page = await ctx.newPage()
  await page.goto('/account')
  await hydrated(page)
  await page.getByRole('button', { name: 'create account', exact: true }).click()
  await page.waitForTimeout(600) // the switched form settles (entrance animations) before the first measurement
  const submit = page.getByRole('button', { name: 'Create account', exact: true })
  const password = page.getByLabel('Password')
  const name = page.getByLabel('Name')
  // Positions relative to the first field: focusing a field may scroll the page, which is not a layout shift.
  const offsets = async () => {
    const top = (await name.boundingBox())!.y
    return {
      password: (await password.boundingBox())!.y - top,
      submit: (await submit.boundingBox())!.y - top,
    }
  }
  const before = await offsets()
  await page.getByLabel('Email').fill('anna@')
  await password.click() // leaving the email field shows its error
  await expect(page.getByText('Enter an email like name@example.com')).toBeVisible()
  await password.fill('short')
  await name.click()
  await expect(page.getByRole('alert').filter({ hasText: 'At least 8 characters' })).toBeVisible()
  await page.waitForTimeout(600) // the error's shake animation
  expect(await offsets()).toEqual(before)

  // The room code on the home page: an invalid code shows its message without pushing the button.
  await page.goto('/')
  await hydrated(page)
  const join = page.getByRole('button', { name: 'Join', exact: true })
  const joinBefore = await join.boundingBox()
  await page.getByLabel('Room code').fill('OOPS!')
  await page.waitForTimeout(600)
  expect(await join.boundingBox()).toEqual(joinBefore)
  await ctx.close()
})
