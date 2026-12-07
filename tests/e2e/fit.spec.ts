import { devices, expect, test, type Page } from '@playwright/test'
import { createRoomAsHost, hydrated } from './helpers'

/**
 * No unwanted scrollbars (author's feedback): phone screens fit the *visible* viewport, also the small one
 * while the Android/iOS address bar is shown; only lists meant to scroll (the avatar option grid) may scroll.
 */
const PHONES = {
  'small, bars shown (iPhone SE)': { width: 375, height: 553 },
  'Android 360×640': { width: 360, height: 640 },
  'iPhone 13, bars shown': { width: 390, height: 664 },
  'Pixel, bar shown': { width: 412, height: 780 },
}
/** The projector formats (4:3 is the presentation default). */
const HOSTS = {
  '4:3': { width: 1024, height: 768 },
  '16:9': { width: 1920, height: 1080 },
  '21:9': { width: 2560, height: 1080 },
  portrait: { width: 1080, height: 1920 },
}
const DESKTOPS = { '1280×720': { width: 1280, height: 720 }, '1440×900': { width: 1440, height: 900 } }

/** Everything that scrolls (document, or any overflow:auto box with more content than room), except allowed lists. */
async function scrollers(page: Page) {
  await page.waitForTimeout(400) // entrance animations
  return page.evaluate(() => {
    const out: string[] = []
    const d = document.scrollingElement!
    if (d.scrollHeight > innerHeight + 1) out.push(`document ↕ +${d.scrollHeight - innerHeight}px`)
    if (d.scrollWidth > innerWidth + 1) out.push(`document ↔ +${d.scrollWidth - innerWidth}px`)
    // The phone shell clips sideways overflow, which would silently cut off buttons: count it too.
    const main = document.querySelector<HTMLElement>('.app-shell__main')
    if (main && main.scrollWidth > main.clientWidth + 1)
      out.push(`shell clips ↔ +${main.scrollWidth - main.clientWidth}px`)
    // Header controls cut off at the screen edge (a flag that cannot be tapped) count as overflow too.
    for (const el of document.querySelectorAll<HTMLElement>('header *')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.right > innerWidth + 1 || r.left < -1))
        out.push(`header ↔ ${String(el.className).split(' ')[0] || el.tagName}`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (el.closest('.editor__panel')) continue // the avatar option grid is meant to scroll
      const cs = getComputedStyle(el)
      const name = String(el.className).split(' ')[0] || el.tagName
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1)
        out.push(`${name} ↕ +${el.scrollHeight - el.clientHeight}px`)
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1)
        out.push(`${name} ↔ +${el.scrollWidth - el.clientWidth}px`)
    }
    return out
  })
}

test.describe('screens fit without scrolling', () => {
  test.skip(({ isMobile }) => !isMobile, 'runs once (phone project); the sizes are set inside')
  test.setTimeout(120_000)

  test('home and join on phones and desktops, in every language', async ({ browser }) => {
    const host = await createRoomAsHost(browser)
    // Latvian and Russian texts are longer than English: they must fit as well.
    for (const locale of ['en-GB', 'lv-LV', 'ru-RU']) {
      for (const [name, viewport] of Object.entries({ ...PHONES, ...DESKTOPS })) {
        const ctx = await browser.newContext({
          ...devices['Pixel 7'],
          viewport,
          locale,
          isMobile: viewport.width < 600,
        })
        const page = await ctx.newPage()
        await page.goto('/')
        await hydrated(page)
        await expect(page.getByTestId(`lang-${locale.slice(0, 2)}`)).toHaveAttribute('aria-pressed', 'true')
        expect(await scrollers(page), `${locale} ${name}: home`).toEqual([])
        if (viewport.width < 600) {
          await page.goto(`/r/${host.code}`)
          await hydrated(page)
          await expect(page.locator('input').first()).toBeVisible()
          expect(await scrollers(page), `${locale} ${name}: join`).toEqual([])
        }
        await ctx.close()
      }
    }
  })

  test('join form, avatar sheet, lobby and drawing on phones', async ({ browser }) => {
    const host = await createRoomAsHost(browser)
    for (const [name, viewport] of Object.entries(PHONES)) {
      const ctx = await browser.newContext({ ...devices['Pixel 7'], viewport })
      const page = await ctx.newPage()
      await page.goto(`/r/${host.code}`)
      await hydrated(page)
      await expect(page.getByLabel('Your nickname')).toBeVisible()
      expect(await scrollers(page), `${name}: join`).toEqual([])

      // The avatar sheet: the sheet itself never scrolls and "Looks good!" is always on screen.
      await page.getByRole('button', { name: 'Customise your avatar' }).click()
      for (const tab of ['hair', 'extras', 'colours', 'photo']) {
        await page.getByRole('tab', { name: new RegExp(tab) }).click()
        expect(await scrollers(page), `${name}: sheet ${tab}`).toEqual([])
        await expect(page.getByRole('button', { name: 'Looks good!' })).toBeInViewport({ ratio: 1 })
      }
      await page.getByRole('button', { name: 'Looks good!' }).click()

      await page.getByLabel('Your nickname').fill(`P${viewport.width}`)
      await page.getByRole('button', { name: 'Jump in!' }).click()
      await expect(page.getByRole('heading', { name: /You're in/ })).toBeVisible()
      expect(await scrollers(page), `${name}: lobby`).toEqual([])
    }
    // Drawing: every phone has joined as a player, so the game can start.
    await host.page.getByRole('button', { name: 'Start!' }).click()
    for (const ctx of browser.contexts().slice(1)) {
      const page = ctx.pages()[0]!
      await expect(page.getByTestId('draw-canvas')).toBeVisible()
      const size = page.viewportSize()!
      expect(await scrollers(page), `${size.width}×${size.height}: drawing`).toEqual([])
      // The whole toolbar is on screen too.
      await expect(page.getByRole('button', { name: 'Clear' })).toBeInViewport({ ratio: 1 })
    }
  })

  test('telephone: guess and reveal on phones, the reveal wall on every host format', async ({ browser }) => {
    const host = await createRoomAsHost(browser)
    await host.page.getByTestId('mode-telephone').click()
    await expect(host.page.getByTestId('mode-telephone')).toHaveAttribute('aria-pressed', 'true')
    const phones: Page[] = []
    for (const [i, viewport] of Object.values(PHONES).entries()) {
      const ctx = await browser.newContext({ ...devices['Pixel 7'], viewport })
      const page = await ctx.newPage()
      await page.goto(`/r/${host.code}`)
      await hydrated(page)
      await page.getByLabel('Your nickname').fill(`T${i}`)
      await page.getByRole('button', { name: 'Jump in!' }).click()
      await expect(page.getByRole('heading', { name: /You're in/ })).toBeVisible()
      phones.push(page)
    }
    // The lobby with the mode picker fits every host format, Start included.
    for (const [format, viewport] of Object.entries(HOSTS)) {
      await host.page.setViewportSize(viewport)
      expect(await scrollers(host.page), `host ${format}: lobby`).toEqual([])
      await expect(host.page.getByRole('button', { name: 'Start!' })).toBeInViewport({ ratio: 1 })
    }
    await host.page.setViewportSize(HOSTS['4:3'])
    await host.page.getByRole('button', { name: 'Start!' }).click()
    for (const page of phones) {
      await expect(page.getByTestId('draw-canvas')).toBeVisible()
      const box = (await page.getByTestId('draw-canvas').boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    }
    await host.page.keyboard.press('n')
    for (const page of phones) {
      await expect(page.getByTestId('guess')).toBeVisible()
      const size = page.viewportSize()!
      expect(await scrollers(page), `${size.width}×${size.height}: guess`).toEqual([])
      await expect(page.getByRole('button', { name: 'Send' })).toBeInViewport({ ratio: 1 })
    }
    // Step 2 of 4: end it and the next drawing step, then the reveal shows a drawing card.
    await host.page.keyboard.press('n')
    await expect(phones[0]!.getByTestId('draw-canvas')).toBeVisible()
    await host.page.keyboard.press('n')
    await expect(phones[0]!.getByTestId('guess')).toBeVisible()
    await host.page.keyboard.press('n')
    await expect(host.page.getByTestId('chain')).toBeVisible()
    for (let i = 0; i < 4; i++) {
      await host.page.keyboard.press('n')
      await host.page.waitForTimeout(150)
    }
    for (const page of phones) {
      await expect(page.getByTestId('chain')).toBeVisible()
      const size = page.viewportSize()!
      expect(await scrollers(page), `${size.width}×${size.height}: reveal`).toEqual([])
    }
    // The whole chain (prompt + 4 steps) is on the wall in every format.
    for (const [format, viewport] of Object.entries(HOSTS)) {
      await host.page.setViewportSize(viewport)
      expect(await scrollers(host.page), `host ${format}: reveal`).toEqual([])
      await expect(host.page.getByTestId('entry-4')).toBeInViewport({ ratio: 1 })
    }
  })
})
