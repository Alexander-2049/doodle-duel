import { devices, expect, test } from '@playwright/test'
import { createRoomAsHost, hydrated } from './helpers'
import { BUILT_IN_PROMPTS } from '../../shared/i18n/prompts'

test.describe('languages (EN / LV / RU)', () => {
  test('a Russian browser gets Russian from the first paint (server-rendered)', async ({ request }) => {
    const html = await (
      await request.get('/', { headers: { 'accept-language': 'ru-RU,ru;q=0.9,en;q=0.5' } })
    ).text()
    expect(html).toContain('lang="ru"')
    expect(html).toContain('Создать игру')
    const lv = await (await request.get('/', { headers: { 'accept-language': 'lv' } })).text()
    expect(lv).toContain('Izveidot spēli')
  })

  test('flags switch the language and it is remembered', async ({ page }) => {
    await page.goto('/')
    await hydrated(page)
    await expect(page.getByRole('button', { name: 'Create a game' })).toBeVisible()
    await page.getByTestId('lang-lv').click()
    await expect(page.getByRole('button', { name: 'Izveidot spēli' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'lv')
    await expect(page.getByTestId('lang-lv')).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(page.getByRole('button', { name: 'Izveidot spēli' })).toBeVisible()
    await page.getByTestId('lang-ru').click()
    await expect(page.getByRole('heading', { name: /Нарисуй/ })).toBeVisible()
    await page.getByTestId('lang-en').click()
    await expect(page.getByRole('button', { name: 'Create a game' })).toBeVisible()
  })

  test('every phone sees the prompt in its own language', async ({ browser, isMobile }) => {
    test.skip(isMobile, 'multi-device scenario runs once')
    const host = await createRoomAsHost(browser)
    const phones = []
    for (const [locale, name] of [
      ['ru-RU', 'Аня'],
      ['lv-LV', 'Līga'],
    ] as const) {
      const context = await browser.newContext({ ...devices['Pixel 7'], locale })
      const page = await context.newPage()
      await page.goto(`/r/${host.code}`)
      await hydrated(page)
      await page.getByLabel(locale === 'ru-RU' ? 'Твой ник' : 'Tavs segvārds').fill(name)
      await page.getByRole('button', { name: locale === 'ru-RU' ? 'Поехали!' : 'Aiziet!' }).click()
      await expect(
        page.getByRole('heading', { name: locale === 'ru-RU' ? /Ты в игре/ : /Tu esi iekšā/ }),
      ).toBeVisible()
      phones.push({ page, locale })
    }
    await host.page.getByRole('button', { name: 'Start!' }).click()
    const english = (await host.page.locator('.hs-draw__prompt').innerText()).trim()
    const prompt = BUILT_IN_PROMPTS.find((p) => p.en === english)
    expect(prompt, `"${english}" is a built-in prompt`).toBeDefined()
    await expect(phones[0]!.page.getByRole('heading', { name: prompt!.ru })).toBeVisible()
    await expect(phones[1]!.page.getByRole('heading', { name: prompt!.lv })).toBeVisible()
  })
})
