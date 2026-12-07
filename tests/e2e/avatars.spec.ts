import { devices, expect, test } from '@playwright/test'
import sharp from 'sharp'
import { createRoomAsHost, joinFromPhone, hydrated } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-device scenario runs once')

/** A synthetic "selfie" with EXIF that must not survive the upload. */
async function selfie(): Promise<Buffer> {
  const face = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#7cc"/>
     <circle cx="300" cy="380" r="200" fill="#f1c27d"/><circle cx="230" cy="340" r="25"/><circle cx="370" cy="340" r="25"/>
     <path d="M210 460 Q300 540 390 460" stroke="#000" stroke-width="18" fill="none"/></svg>`,
  )
  return sharp(face)
    .jpeg()
    .withExif({ IFD0: { Make: 'SecretPhone' } })
    .toBuffer()
}

test('J2 avatar: customise, upload a photo face, host sees it live and can hide it', async ({ browser }) => {
  const host = await createRoomAsHost(browser)

  const context = await browser.newContext({ ...devices['Pixel 7'] })
  const phone = await context.newPage()
  await phone.goto(`/r/${host.code}`)
  await hydrated(phone)
  await phone.getByLabel('Your nickname').fill('Selfie')
  await phone.getByRole('button', { name: 'customise', exact: true }).click()

  const sheet = phone.getByRole('dialog', { name: 'Your avatar' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('tab', { name: /hair/ }).click()
  await sheet.getByRole('radio', { name: 'afro', exact: true }).click()
  await expect(sheet.getByRole('radio', { name: 'afro', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )

  await sheet.getByRole('tab', { name: /photo/ }).click()
  await sheet
    .locator('input[type=file]')
    .setInputFiles({ name: 'me.jpg', mimeType: 'image/jpeg', buffer: await selfie() })
  await expect(sheet.locator('.cropper__img')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Use this face' })).toBeDisabled() // consent first
  await sheet.getByRole('checkbox').check()
  const upload = phone.waitForResponse(
    (r) => r.url().endsWith('/api/avatars/photos') && r.request().method() === 'POST',
  )
  await sheet.getByRole('button', { name: 'Use this face' }).click()
  const uploaded = await upload
  expect(uploaded.status()).toBe(201)
  const { url } = (await uploaded.json()) as { url: string }
  await expect(sheet.getByText('Your photo is the face now')).toBeVisible()
  await sheet.getByRole('button', { name: 'Looks good!' }).click()

  // The stored photo is a 256×256 WebP without EXIF.
  const stored = await phone.request.get(url)
  expect(stored.headers()['content-type']).toBe('image/webp')
  const bytes = await stored.body()
  expect((await sharp(bytes).metadata()).exif).toBeUndefined()
  expect(bytes.includes(Buffer.from('SecretPhone'))).toBe(false)

  await phone.getByRole('button', { name: 'Jump in!' }).click()
  await expect(phone.getByRole('heading', { name: /You're in/ })).toBeVisible()

  // The projector shows the photo face.
  const card = host.page.getByTestId('lobby').getByRole('listitem').filter({ hasText: 'Selfie' })
  await expect(card.locator(`image[href="${url}"]`)).toHaveCount(1)

  // Host hides it: it disappears from the projector and the phone is told why.
  await card.getByRole('button', { name: "Hide Selfie's photo" }).click()
  await expect(card.locator('image')).toHaveCount(0)
  await expect(phone.getByText('The host hid your photo')).toBeVisible()
  await card.getByRole('button', { name: "Show Selfie's photo" }).click()
  await expect(card.locator(`image[href="${url}"]`)).toHaveCount(1)

  // Changing the avatar after joining (PATCH /me) updates the projector live.
  const other = await joinFromPhone(browser, host.code, 'Patcher')
  const patched = await other.page.request.patch(`/api/rooms/${host.code}/me`, {
    data: { avatar: { seed: 'p', head: 'mohawk', backgroundColor: 'fecaca' } },
  })
  expect(patched.status()).toBe(200)
  await expect(
    host.page
      .getByTestId('lobby')
      .getByRole('listitem')
      .filter({ hasText: 'Patcher' })
      .locator('svg rect[fill="#fecaca"]')
      .first(),
  ).toBeAttached()

  await other.context.close()
  await context.close()
  await host.context.close()
})

test('REST: photo upload rules', async ({ request }) => {
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#abc' } })
    .png()
    .toBuffer()

  const noConsent = await request.post('/api/avatars/photos', {
    multipart: { photo: { name: 'a.png', mimeType: 'image/png', buffer: png } },
  })
  expect(noConsent.status()).toBe(400)

  const notImage = await request.post('/api/avatars/photos', {
    multipart: {
      photo: { name: 'evil.png', mimeType: 'image/png', buffer: Buffer.from('<script>alert(1)</script>') },
      consent: 'true',
    },
  })
  expect(notImage.status()).toBe(415)

  const ok = await request.post('/api/avatars/photos', {
    multipart: { photo: { name: 'a.png', mimeType: 'image/png', buffer: png }, consent: 'true' },
  })
  expect(ok.status()).toBe(201)
  expect(ok.headers().location).toMatch(/^\/api\/avatars\/photos\/[a-f0-9]{24}$/)

  expect((await request.get('/api/avatars/photos/000000000000000000000000')).status()).toBe(404)
  expect((await request.get('/api/avatars/photos/nope')).status()).toBe(400)

  // An avatar cannot point at a photo that does not exist.
  const { code } = (await (await request.post('/api/rooms', { data: {} })).json()) as { code: string }
  const join = await request.post(`/api/rooms/${code}/join`, {
    data: { nickname: 'Ghost', avatar: { seed: 'g', photoId: '000000000000000000000000' } },
  })
  expect(join.status()).toBe(422)
})
