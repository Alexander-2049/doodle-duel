import { expect, test } from '@playwright/test'
import { hydrated, joinFromPhone } from './helpers'

test.skip(({ isMobile }) => isMobile, 'account journey runs once')
test.setTimeout(90_000)

test('J5 theme packs: create, reorder, edit; play a game with it; nobody else sees it; delete', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  // Sign up (packs belong to an account).
  await page.goto('/account')
  await hydrated(page)
  await page.getByRole('button', { name: 'create account', exact: true }).click()
  await page.getByLabel('Name').fill('Rita')
  await page.getByLabel('Email').fill(`rita.${Date.now()}@example.com`)
  await page.getByLabel('Password').fill('correct horse battery')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByText('No packs yet.', { exact: false })).toBeVisible()

  // A new pack: validation first (inline), then three prompts added with Enter.
  await page.getByTestId('new-pack').click()
  await hydrated(page)
  await expect(page.getByRole('heading', { name: 'New theme pack' })).toBeVisible()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('At least 2 characters')).toBeVisible()
  await expect(page.getByText('At least 3 prompts')).toBeVisible()
  await page.getByLabel('Pack name').fill('Office life')
  const draft = page.getByLabel('New prompt')
  for (const p of ['Monday meeting', 'Printer on fire', 'Coffee spill']) {
    await draft.fill(p)
    await draft.press('Enter')
  }
  await draft.fill('printer ON FIRE')
  await expect(page.getByText('Already in the pack')).toBeVisible() // case-insensitive duplicate
  await draft.fill('')
  // Reorder: the third prompt goes up to the top.
  await page.getByRole('button', { name: 'Move prompt 3 up' }).click()
  await page.getByRole('button', { name: 'Move prompt 2 up' }).click()
  const list = page.getByTestId('pack-prompts').getByRole('textbox')
  const values = () => list.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))
  await expect.poll(values).toEqual(['Coffee spill', 'Monday meeting', 'Printer on fire'])
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('saved')).toBeVisible()
  await expect(page).toHaveURL(/\/packs\/[0-9a-f]{24}$/)
  const packUrl = page.url()

  // The order survives a reload; edit: remove one, add one, save again.
  await page.reload()
  await hydrated(page)
  await expect.poll(values).toEqual(['Coffee spill', 'Monday meeting', 'Printer on fire'])
  await page.getByRole('button', { name: 'Remove prompt 2' }).click()
  await draft.fill('Reply-all storm')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('saved')).toBeVisible()
  await page.getByRole('link', { name: '← My account' }).click()
  await expect(page.getByTestId('my-packs').getByText('Office life')).toBeVisible()
  await expect(page.getByTestId('my-packs').getByText('3 prompts')).toBeVisible()

  // Somebody else (no account) cannot see it: the API says 404, the editor says it does not exist.
  const stranger = await browser.newContext()
  const res = await stranger.request.get(`/api/theme-packs/${packUrl.split('/').pop()}`)
  expect(res.status()).toBe(404)
  await stranger.close()

  // Play with it: create a game, pick the pack in the lobby, the prompt comes from it.
  await page.goto('/')
  await hydrated(page)
  await page.getByRole('button', { name: 'Create a game' }).click()
  await page.waitForURL(/\/host$/)
  await hydrated(page)
  const code = page.url().match(/\/r\/(\w{5})\//)![1]!
  await expect(page.getByTestId('pack')).toHaveValue('classic')
  await page.getByTestId('pack').selectOption({ label: 'Office life (3)' })
  await expect(page.getByTestId('pack')).not.toHaveValue('classic')
  const anna = await joinFromPhone(browser, code, 'Anna')
  const max = await joinFromPhone(browser, code, 'Max')
  await page.getByRole('button', { name: 'Start!' }).click()
  await expect(page.locator('.hs-draw__prompt')).toHaveText(/Coffee spill|Printer on fire|Reply-all storm/)
  await expect(anna.page.locator('.phone-room__prompt')).toHaveText(
    /Coffee spill|Printer on fire|Reply-all storm/,
  )
  await anna.context.close()
  await max.context.close()

  // Delete it (with a confirmation).
  await page.goto(packUrl)
  await hydrated(page)
  await page.getByRole('button', { name: 'Delete pack' }).click()
  await page.getByTestId('confirm-delete-pack').click()
  await expect(page).toHaveURL(/\/account$/)
  await expect(page.getByText('No packs yet.', { exact: false })).toBeVisible()

  expect(errors).toEqual([])
  await ctx.close()
})
