import { expect, test, type Locator } from '@playwright/test'
import { HOST_VIEWPORTS } from '../../playwright.config'
import { createRoomAsHost, joinFromPhone, scribble, hydrated, wallIndexOf } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-device scenario runs once')
test.setTimeout(90_000) // four browser contexts + pixel checks

/** Number of non-paper pixels on a canvas. */
async function ink(canvas: Locator): Promise<number> {
  return canvas.evaluate((el: HTMLCanvasElement) => {
    const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height)
    let n = 0
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 200 || data[i + 2]! < 200) n++
    return n
  })
}

test('J2 drawing: strokes appear on the projector live, undo/clear sync, a reload restores the drawing', async ({
  browser,
}) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const max = await joinFromPhone(browser, host.code, 'Max')
  const vera = await joinFromPhone(browser, host.code, 'Vera', 'Vote')
  await host.page.getByRole('button', { name: 'Start!' }).click()

  // Players get a canvas, the voter gets a waiting note.
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()
  await expect(max.page.getByTestId('draw-canvas')).toBeVisible()
  await expect(vera.page.getByText('Players are drawing right now')).toBeVisible()
  await expect(vera.page.getByTestId('draw-canvas')).toHaveCount(0)

  const wall = host.page.getByTestId('live-wall')
  const tiles = wall.getByRole('listitem')
  await expect(tiles).toHaveCount(2)
  for (const tile of await tiles.all()) expect(await ink(tile.locator('canvas'))).toBe(0)
  // Anonymous wall (step 13): no names on the projector while drawing; who plays is shown apart from the tiles.
  await expect(wall).not.toContainText('Anna')
  await expect(wall).not.toContainText('Max')
  await expect(host.page.getByTestId('drawing-now').getByRole('listitem')).toHaveCount(2)

  await scribble(anna.page, [0.1, 0.2], [0.9, 0.3])
  await expect(wall.getByRole('listitem', { name: 'A drawing: 1 stroke' })).toBeVisible()
  // Anna's tile is the one that changed.
  const annaIndex = await wallIndexOf(wall, 'A drawing: 1 stroke')
  const annaTile = tiles.nth(annaIndex)
  const annaThumb = annaTile.locator('canvas')
  const maxThumb = tiles.nth(1 - annaIndex).locator('canvas')
  await expect.poll(() => ink(annaThumb)).toBeGreaterThan(200)
  expect(await ink(maxThumb)).toBe(0) // only Anna's tile changed

  // Second stroke with another colour and brush, then undo it.
  await anna.page.getByRole('radio', { name: 'blue' }).click()
  // Brush sizes pop up from one button (step 13).
  await anna.page.getByTestId('brush-size').click()
  await anna.page.getByRole('radio', { name: 'huge brush' }).click()
  await expect(anna.page.getByRole('radio', { name: 'huge brush' })).toBeHidden() // a pick closes the pop-up
  await expect(anna.page.getByTestId('brush-size')).toHaveAccessibleName('Brush size: huge brush')
  // Regression (step 06): the focus ring is drawn only for keyboard focus, never permanently.
  const outline = (name: string) =>
    anna.page.getByRole('radio', { name }).evaluate((el) => getComputedStyle(el).outlineStyle)
  await anna.page.getByRole('radio', { name: 'Fill' }).click()
  expect(await outline('Fill')).toBe('none')
  await anna.page.getByRole('radio', { name: 'Fill' }).focus()
  await anna.page.keyboard.press('Shift+Tab')
  await anna.page.keyboard.press('Tab')
  expect(await outline('Fill')).toBe('dashed')
  await anna.page.getByRole('radio', { name: 'Pencil' }).click()
  await scribble(anna.page, [0.2, 0.7], [0.8, 0.8])
  await expect(annaTile).toHaveAttribute('aria-label', 'A drawing: 2 strokes')
  const withTwo = await ink(annaThumb)
  await anna.page.getByRole('button', { name: 'Undo' }).click()
  await expect(annaTile).toHaveAttribute('aria-label', 'A drawing: 1 stroke')
  await expect.poll(() => ink(annaThumb)).toBeLessThan(withTwo)

  // Max draws and clears (two taps).
  await scribble(max.page, [0.5, 0.1], [0.5, 0.9])
  await expect.poll(() => ink(maxThumb)).toBeGreaterThan(100)
  await max.page.getByRole('button', { name: 'Clear' }).click()
  await max.page.getByRole('button', { name: 'Tap again to clear' }).click()
  await expect.poll(() => ink(maxThumb)).toBe(0)

  // AC2.5: Anna reloads (screen lock / network switch) and gets her drawing back from the server.
  await anna.page.reload()
  await expect(anna.page.getByTestId('draw-canvas')).toBeVisible()
  await expect.poll(() => ink(anna.page.getByTestId('draw-canvas'))).toBeGreaterThan(200)
  await expect(anna.page.getByTestId('draw-canvas')).toHaveAttribute('aria-label', 'Your drawing, 1 stroke')

  // A host screen opened later also gets the full wall in its snapshot.
  const second = await host.context.newPage()
  await second.goto(`/r/${host.code}/host`)
  await hydrated(second)
  // The shuffled order is the same on every screen within a round: Anna's tile is at the same place.
  await expect
    .poll(() => ink(second.getByTestId('live-wall').getByRole('listitem').nth(annaIndex).locator('canvas')))
    .toBeGreaterThan(100)

  // The wall fits every host screen format: no tile leaves the viewport.
  const layout = async () =>
    JSON.stringify(await Promise.all((await wall.getByRole('listitem').all()).map((t) => t.boundingBox())))
  for (const [name, viewport] of Object.entries(HOST_VIEWPORTS)) {
    const current = host.page.viewportSize()
    const resized = current?.width !== viewport.width || current?.height !== viewport.height
    const previous = resized ? await layout() : null
    await host.page.setViewportSize(viewport)
    // Right after the resize the old format's layout is still there; then the grid re-fits (ResizeObserver) and the
    // tiles slide into place (FLIP move animation, ~300 ms). Wait (up to the usual 5 s) until the layout has changed
    // for the new format and two samples 150 ms apart are identical, then check every tile exactly as before.
    const settled = async () => {
      const first = await layout()
      await host.page.waitForTimeout(150)
      return first !== previous && first === (await layout())
    }
    await expect.poll(settled, { message: `${name}: the wall layout settles` }).toBe(true)
    for (const tile of await wall.getByRole('listitem').all()) {
      const box = (await tile.boundingBox())!
      expect(box.x + box.width, `${name}: tile inside the screen width`).toBeLessThanOrEqual(
        viewport.width + 1,
      )
      expect(box.y + box.height, `${name}: tile inside the screen height`).toBeLessThanOrEqual(
        viewport.height + 1,
      )
    }
  }

  for (const c of [anna, max, vera, host]) await c.context.close()
})
