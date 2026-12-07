import { expect, request as apiRequest, test } from '@playwright/test'
import { createRoomAsHost, joinFromPhone, hydrated } from './helpers'

test.describe.configure({ mode: 'serial' })
test.skip(({ isMobile }) => isMobile, 'multi-device scenario runs once')

test('J1+J2: host creates a game, phones join, everyone sees each other live, host starts', async ({
  browser,
}) => {
  const host = await createRoomAsHost(browser)
  await expect(host.page.getByText('scan to join').first()).toBeVisible()
  await expect(host.page.getByRole('button', { name: 'Start!' })).toHaveCount(1)
  await expect(host.page.getByRole('button', { name: 'Start!' })).toBeDisabled()

  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const lobby = host.page.getByTestId('lobby')
  await expect(lobby.getByText('Anna')).toBeVisible()
  await expect(host.page.getByRole('button', { name: 'Start!' })).toBeDisabled()

  const max = await joinFromPhone(browser, host.code, 'Max')
  const kate = await joinFromPhone(browser, host.code, 'Kate', 'Vote')
  await expect(lobby.getByRole('listitem')).toHaveCount(3)
  await expect(host.page.getByLabel('Online participants')).toContainText('2 ✏️ players')
  await expect(host.page.getByLabel('Online participants')).toContainText('1 🗳️ voters')

  // A role switch on a phone is visible on the projector.
  await kate.page.getByRole('button', { name: '✏️ play' }).click()
  await expect(host.page.getByLabel('Online participants')).toContainText('3 ✏️ players')

  // Start → every phone switches to round 1 with the same prompt.
  await expect(host.page.getByRole('button', { name: 'Start!' })).toBeEnabled()
  await host.page.getByRole('button', { name: 'Start!' }).click()
  await expect(host.page.getByText('round 1 / 5')).toBeVisible()
  const prompt = (await host.page.getByRole('heading', { level: 1 }).textContent())!.replace(/[«»]/g, '')
  for (const phone of [anna, max, kate]) {
    await expect(phone.page.getByRole('heading', { level: 1 })).toHaveText(prompt)
    await expect(phone.page.getByRole('timer')).toBeVisible()
  }

  // A phone that reloads keeps its seat (cookie) and gets the current phase back.
  await anna.page.reload()
  await expect(anna.page.getByRole('heading', { level: 1 })).toHaveText(prompt)

  for (const c of [host, anna, max, kate]) await c.context.close()
})

test('the host screen is protected and unknown rooms show a friendly page', async ({ browser }) => {
  const host = await createRoomAsHost(browser)
  const stranger = await browser.newContext()
  const page = await stranger.newPage()
  await page.goto(`/r/${host.code}/host`)
  await hydrated(page)
  await expect(page.getByRole('heading', { name: 'This screen belongs to the host' })).toBeVisible()
  await page.goto('/r/ZZZZZ')
  await hydrated(page)
  await expect(page.getByRole('heading', { name: /not found/ })).toBeVisible()
  await stranger.close()
  await host.context.close()
})

test('REST: validation, nickname filter and duplicate nicknames', async ({ request, baseURL }) => {
  const created = await request.post('/api/rooms', { data: {} })
  expect(created.status()).toBe(201)
  const { code } = (await created.json()) as { code: string }

  const short = await request.post(`/api/rooms/${code}/join`, {
    data: { nickname: 'A', avatar: { seed: 'x' } },
  })
  expect(short.status()).toBe(400)

  const rude = await request.post(`/api/rooms/${code}/join`, {
    data: { nickname: 'sh1t', avatar: { seed: 'x' } },
  })
  expect(rude.status()).toBe(422)

  const ok = await request.post(`/api/rooms/${code}/join`, {
    data: { nickname: 'Lena', avatar: { seed: 'x' } },
  })
  expect(ok.status()).toBe(201)
  expect(await ok.json()).toMatchObject({ nickname: 'Lena', role: 'player', connected: false })

  // The same browser joining again keeps its seat instead of creating a second one.
  const again = await request.post(`/api/rooms/${code}/join`, {
    data: { nickname: 'Other', avatar: { seed: 'y' } },
  })
  expect(await again.json()).toMatchObject({ nickname: 'Lena' })

  // A different client (no cookie) cannot take the same nickname, regardless of case.
  const stranger = await apiRequest.newContext({ baseURL })
  const dup = await stranger.post(`/api/rooms/${code}/join`, {
    data: { nickname: 'LENA', avatar: { seed: 'z' } },
  })
  expect(dup.status()).toBe(409)
  expect(await dup.json()).toMatchObject({ data: { code: 'nickname_taken' } })
  await stranger.dispose()

  const room = await request.get(`/api/rooms/${code}`)
  expect(await room.json()).toMatchObject({ code, status: 'lobby', participantCount: 1 })
})
