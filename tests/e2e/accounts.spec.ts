import { expect, test } from '@playwright/test'
import { hydrated } from './helpers'

test.skip(({ isMobile }) => isMobile, 'account journey runs once')
test.setTimeout(60_000)

test('J5 account: inline validation, register, my games, sign out and in, delete', async ({
  browser,
  request,
}) => {
  const email = `anna.${Date.now()}@example.com`
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')

  await hydrated(page)
  await page.getByTestId('account-link').click()
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()

  // Inline validation (AC5.1): errors appear under the fields, nothing is sent.
  await page.getByRole('button', { name: 'create account', exact: true }).click()
  await page.getByLabel('Name').fill('A')
  await page.getByLabel('Email').fill('anna@')
  await page.getByLabel('Password').fill('short')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByText('2 to 32 characters')).toBeVisible()
  await expect(page.getByText('Enter an email like name@example.com')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'At least 8 characters' })).toBeVisible()
  await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')

  await page.getByLabel('Name').fill('Anna')
  await page.getByLabel('Email').fill(`  ${email.toUpperCase()} `)
  await page.getByLabel('Password').fill('correct horse battery')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Hi, Anna!' })).toBeVisible()
  await expect(page.getByText(email, { exact: true })).toBeVisible() // stored in lower case
  await expect(page.getByText('No games yet.')).toBeVisible()

  // A game created while signed in shows up in "my games" (AC4.2).
  await page.goto('/')
  await hydrated(page)
  await expect(page.getByTestId('account-link')).toHaveText('my games (Anna) →')
  await page.getByRole('button', { name: 'Create a game' }).click()
  await page.waitForURL(/\/r\/[A-Z2-9]{5}\/host$/)
  const code = page.url().match(/\/r\/([A-Z2-9]{5})\/host/)![1]!
  await page.goto('/account')
  await hydrated(page)
  const games = page.getByTestId('my-games')
  await expect(games.getByRole('listitem')).toHaveCount(1)
  await expect(games).toContainText(code)
  await expect(games).toContainText('lobby')

  // The same email again (another browser): a clear error, no second account.
  const other = await (await browser.newContext()).newPage()
  await other.goto('/account')
  await hydrated(other)
  await other.getByRole('button', { name: 'create account', exact: true }).click()
  await other.getByLabel('Name').fill('Impostor')
  await other.getByLabel('Email').fill(email)
  await other.getByLabel('Password').fill('another password')
  await other.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(
    other.getByRole('alert').filter({ hasText: 'An account with this email already exists.' }),
  ).toBeVisible()
  await other.context().close()

  // Sign out, a wrong password, then the right one.
  await page.getByRole('button', { name: 'sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('wrong password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Wrong email or password.' })).toBeVisible()
  await page.getByLabel('Password').fill('correct horse battery')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Hi, Anna!' })).toBeVisible()
  await expect(page.getByTestId('my-games')).toContainText(code)

  // The session cookie is httpOnly and sealed: scripts cannot read it.
  const session = (await ctx.cookies()).find((c) => c.name === 'dd-session')
  expect(session).toMatchObject({ httpOnly: true, sameSite: 'Lax' })
  expect(await page.evaluate(() => document.cookie)).not.toContain('dd-session')

  // Delete the account (confirmation in a sheet, no browser dialog); signing in no longer works.
  await page.getByRole('button', { name: 'delete account' }).click()
  await page.getByTestId('confirm-delete').click()
  await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
  const login = await request.post('/api/auth/login', { data: { email, password: 'correct horse battery' } })
  expect(login.status()).toBe(401)
  expect((await request.get('/api/me/games')).status()).toBe(401)

  expect(errors).toEqual([])
  await ctx.close()
})
