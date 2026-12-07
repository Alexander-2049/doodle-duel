import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { createRoomAsHost, hydrated, joinFromPhone, scribble } from './helpers'

test.skip(({ isMobile }) => isMobile, 'runs its own phone context')
test.setTimeout(90_000)

/** Collects CSP violations reported by the page (they do not always surface as console errors). */
async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = []
  await page.exposeFunction('__cspViolation', (v: string) => violations.push(v))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __cspViolation: (v: string) => void }).__cspViolation(
        `${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber} @${location.pathname}`,
      ),
    )
  })
  return violations
}

/** WCAG 2.1 A/AA rules; returns "rule: target" lines so a failure says what to fix. */
async function axe(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`))
}

test('security headers on pages and the API', async ({ request }) => {
  const page = await request.get('/')
  const h = page.headers()
  expect(h['content-security-policy']).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]{20,}'/)
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(h['content-security-policy']).not.toContain('unsafe-eval')
  expect(h['x-content-type-options']).toBe('nosniff')
  expect(h['x-frame-options']).toBe('DENY')
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin')
  expect(h['x-powered-by']).toBeUndefined()
  // Every inline script carries this response's nonce; a second response gets a different one.
  const nonce = h['content-security-policy']!.match(/'nonce-([^']+)'/)![1]!
  const html = await page.text()
  const scripts = html.match(/<script\b[^>]*>/g) ?? []
  expect(scripts.length).toBeGreaterThan(0)
  for (const s of scripts) expect(s).toContain(`nonce="${nonce}"`)
  const again = (await request.get('/')).headers()['content-security-policy']
  expect(again).not.toContain(nonce)

  const api = (await request.get('/api/health')).headers()
  expect(api['x-content-type-options']).toBe('nosniff')
  expect(api['x-frame-options']).toBe('DENY')
})

test('no CSP violations and no axe WCAG A/AA violations on the main screens', async ({ browser }) => {
  // Static pages.
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  const page = await ctx.newPage()
  const csp = await watchCsp(page)
  for (const path of ['/', '/account', '/stats']) {
    await page.goto(path)
    await hydrated(page)
    expect(await axe(page), path).toEqual([])
  }
  await ctx.close()

  // Host lobby + a phone in the lobby, then the game running (canvas on the phone, wall on the host).
  const host = await createRoomAsHost(browser)
  const hostCsp = await watchCsp(host.page)
  await host.page.reload()
  await hydrated(host.page)
  expect(await axe(host.page), 'host lobby').toEqual([])
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const annaCsp = await watchCsp(anna.page)
  await anna.page.reload()
  await hydrated(anna.page)
  expect(await axe(anna.page), 'phone lobby').toEqual([])
  const max = await joinFromPhone(browser, host.code, 'Max')
  await host.page.getByRole('button', { name: 'Start!' }).click()
  await expect(
    anna.page
      .getByRole('img', { name: /canvas/i })
      .or(anna.page.locator('canvas'))
      .first(),
  ).toBeVisible()
  expect(await axe(anna.page), 'phone drawing').toEqual([])
  expect(await axe(host.page), 'host drawing').toEqual([])

  expect([...csp, ...hostCsp, ...annaCsp]).toEqual([])
  for (const c of [host.context, anna.context, max.context]) await c.close()
})

test('a phone that loses its connection reconnects by itself and catches up with the game', async ({
  browser,
}) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const max = await joinFromPhone(browser, host.code, 'Max')

  // Put Anna's WebSocket behind a switch: while `down`, the line is cut and new connections are refused.
  let down = false
  const open: { close: () => Promise<void> }[] = []
  await anna.page.routeWebSocket(/\/_ws/, (ws) => {
    if (down) return void ws.close({ code: 1006 })
    ws.connectToServer()
    open.push(ws)
  })
  await anna.page.reload()
  await hydrated(anna.page)
  const badge = anna.page.locator('.conn')
  await expect(badge).toHaveClass(/conn--open/)

  await host.page.getByRole('button', { name: 'Start!' }).click()
  await scribble(anna.page, [0.1, 0.2], [0.9, 0.4])
  await scribble(max.page, [0.2, 0.8], [0.8, 0.2]) // two drawings, so there is a duel to vote on
  await expect(
    host.page.getByTestId('live-wall').getByRole('listitem', { name: 'A drawing: 1 stroke' }),
  ).toHaveCount(2)

  // The line drops; meanwhile the host moves the game on to voting.
  down = true
  for (const ws of open.splice(0)) await ws.close()
  await expect(badge).toHaveClass(/conn--reconnecting/)
  await host.page.keyboard.press('n')
  await expect(host.page.getByTestId('voting')).toBeVisible()
  await anna.page.waitForTimeout(1500) // at least one refused retry
  await expect(badge).toHaveClass(/conn--reconnecting/)

  // The line is back: the phone reconnects on its own (backoff) and the snapshot puts it in the voting phase.
  down = false
  await expect(badge).toHaveClass(/conn--open/, { timeout: 15_000 })
  await expect(anna.page.getByText('Nothing to judge here')).toBeVisible()
  expect(open.length).toBeGreaterThanOrEqual(1)

  for (const c of [host.context, anna.context, max.context]) await c.close()
})
