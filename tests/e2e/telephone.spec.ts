import { expect, test } from '@playwright/test'
import { createRoomAsHost, hydrated, joinFromPhone, scribble } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-browser journey runs once')
test.setTimeout(120_000)

test('telephone: secret prompts → guesses passed on → reveal with likes → podium → gallery chains', async ({
  browser,
}) => {
  const host = await createRoomAsHost(browser)
  const phones = [
    await joinFromPhone(browser, host.code, 'Anna'),
    await joinFromPhone(browser, host.code, 'Max'),
    await joinFromPhone(browser, host.code, 'Kate'),
  ]
  const errors: string[] = []
  for (const p of [host.page, ...phones.map((x) => x.page)]) p.on('pageerror', (e) => errors.push(e.message))

  // The host picks the mode in the lobby; the description follows the choice.
  await host.page.getByTestId('mode-telephone').click()
  await expect(host.page.getByTestId('mode-telephone')).toHaveAttribute('aria-pressed', 'true')
  await expect(host.page.getByText(/Draw → guess → draw/)).toBeVisible()
  await host.page.getByRole('button', { name: 'Start!' }).click()

  // Step 1: everyone draws their own secret prompt; the projector does not show any of them.
  const prompts: string[] = []
  for (const { page } of phones) {
    await expect(page.getByText('step 1 / 3 · draw')).toBeVisible()
    prompts.push((await page.locator('.phone-room__prompt').innerText()).trim())
  }
  expect(new Set(prompts).size).toBe(3)
  await expect(host.page.getByRole('heading', { name: 'Everyone draws their own secret' })).toBeVisible()
  const hostText = await host.page.locator('body').innerText()
  for (const p of prompts) expect(hostText).not.toContain(p)
  for (const [i, { page }] of phones.entries()) {
    await page.waitForTimeout(300) // the canvas settles after its entry animation
    await scribble(page, [0.2, 0.2 + i * 0.2], [0.8, 0.3 + i * 0.2])
  }
  await expect(host.page.getByTestId('live-wall').getByRole('listitem', { name: /1 stroke/ })).toHaveCount(3)
  await host.page.keyboard.press('n')

  // Step 2: guess the drawing that was handed over. The projector ticks off who has answered.
  const guesses = ['a sleepy cat', 'a rocket', 'grandma dancing']
  for (const [i, { page }] of phones.entries()) {
    await expect(page.getByTestId('guess')).toBeVisible()
    await expect(page.getByRole('img', { name: 'The drawing to guess' })).toBeVisible()
    await page.getByLabel('What is it?').fill(guesses[i]!)
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('sent, you can still change it')).toBeVisible()
    if (i === 0) {
      await expect(host.page.getByTestId('guess-progress').getByLabel('guess sent')).toHaveCount(1)
    }
  }

  // Everyone answered: step 3 starts at once, and each drawer gets one of the guesses to draw.
  const drawn: string[] = []
  for (const { page } of phones) {
    await expect(page.getByText('step 3 / 3 · draw')).toBeVisible()
    drawn.push((await page.locator('.phone-room__prompt').innerText()).trim())
  }
  expect(drawn.sort()).toEqual([...guesses].sort())
  await phones[0]!.page.waitForTimeout(300)
  await scribble(phones[0]!.page, [0.3, 0.3], [0.7, 0.7])
  await host.page.keyboard.press('n')

  // Reveal: chain 1 from its secret prompt (now shown), then the entries with their authors.
  const chain = host.page.getByTestId('chain')
  await expect(chain.getByText('chain 1 / 3 · started by Anna')).toBeVisible()
  await expect(chain.getByText(prompts[0]!)).toBeVisible()
  await host.page.keyboard.press('n') // Anna's drawing
  await expect(chain.getByRole('img', { name: 'Drawing by Anna' })).toBeVisible()
  // Anna cannot like her own drawing; Max can, once.
  await expect(phones[0]!.page.getByText('that one is yours ✏️')).toBeVisible()
  await phones[1]!.page.getByTestId('like').click()
  await expect(phones[1]!.page.getByText('❤️ liked')).toBeVisible()
  await expect(chain.getByTestId('entry-1').getByLabel('1 like')).toBeVisible()

  // Through the rest of the reveal to the podium: Anna has the only like.
  for (let i = 0; i < 12 && !(await host.page.getByTestId('final').isVisible()); i++) {
    await host.page.keyboard.press('n')
    await host.page.waitForTimeout(250)
  }
  await expect(host.page.getByTestId('final')).toBeVisible()
  await expect(host.page.getByRole('listitem', { name: '1. Anna: 1 like' })).toBeVisible()
  await expect(phones[0]!.page.getByTestId('my-final')).toContainText('1 like')

  // The gallery shows the three chains with every guess.
  const gallery = await browser.newPage()
  await gallery.goto(
    await phones[2]!.page
      .getByTestId('gallery-link')
      .getAttribute('href')
      .then((h) => h!),
  )
  await hydrated(gallery)
  const chains = gallery.getByTestId('gallery-chains')
  await expect(chains.getByText(/chain \d \/ 3/)).toHaveCount(3)
  for (const g of guesses) await expect(chains.getByText(`“${g}”`)).toBeVisible()
  await expect(chains.getByRole('button', { name: 'Drawing by Anna' }).first()).toBeVisible()

  expect(errors).toEqual([])
  for (const c of [...phones, host]) await c.context.close()
  await gallery.close()
})
