import { expect, test, type Locator, type Page } from '@playwright/test'
import { createRoomAsHost, joinFromPhone, wallIndexOf } from './helpers'

test.skip(({ isMobile }) => isMobile, 'multi-browser journey runs once')
test.setTimeout(60_000)

/** The canvas box once its entry animation has finished (two equal samples), so mouse positions map exactly. */
async function settledBox(page: Page) {
  const canvas = page.getByTestId('draw-canvas')
  let last = ''
  await expect
    .poll(
      async () => {
        const box = await canvas.boundingBox()
        const now = JSON.stringify(box && [box.x, box.y, box.width, box.height].map(Math.round))
        const same = now === last
        last = now
        return same
      },
      { timeout: 10_000 },
    )
    .toBe(true)
  return (await canvas.boundingBox())!
}

/** Draws a closed polygon through normalised points. */
async function polygon(page: Page, pts: [number, number][]) {
  const box = await settledBox(page)
  const at = (p: [number, number]) => [box.x + p[0] * box.width, box.y + p[1] * box.height] as const
  await page.mouse.move(...at(pts[0]!))
  await page.mouse.down()
  for (const p of [...pts.slice(1), pts[0]!]) await page.mouse.move(...at(p), { steps: 12 })
  await page.mouse.up()
}

/** The colour of a canvas pixel at normalised (x, y). */
const pixel = (canvas: Locator, x: number, y: number) =>
  canvas.evaluate(
    (el: HTMLCanvasElement, [px, py]) => {
      const d = el
        .getContext('2d')!
        .getImageData(Math.floor(px! * el.width), Math.floor(py! * el.height), 1, 1).data
      return `rgb(${d[0]}, ${d[1]}, ${d[2]})`
    },
    [x, y],
  )

const PAPER = 'rgb(255, 253, 248)'
const RED = 'rgb(229, 72, 77)'

test('fill tool, redo and keyboard shortcuts; the projector shows the same fill', async ({ browser }) => {
  const host = await createRoomAsHost(browser)
  const anna = await joinFromPhone(browser, host.code, 'Anna')
  const max = await joinFromPhone(browser, host.code, 'Max')
  const vera = await joinFromPhone(browser, host.code, 'Vera', 'Vote')
  const errors: string[] = []
  for (const p of [host.page, anna.page]) p.on('pageerror', (e) => errors.push(e.message))
  await host.page.getByRole('button', { name: 'Start!' }).click()
  const canvas = anna.page.getByTestId('draw-canvas')
  await expect(canvas).toBeVisible()

  // A closed square, then the bucket in red inside it.
  await polygon(anna.page, [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.75, 0.75],
    [0.25, 0.75],
  ])
  await anna.page.getByRole('radio', { name: 'red' }).click()
  await anna.page.getByRole('radio', { name: 'Fill' }).click()
  const box = await settledBox(anna.page)
  await anna.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(canvas).toHaveAttribute('aria-label', 'Your drawing, 2 strokes')
  expect(await pixel(canvas, 0.5, 0.5)).toBe(RED)
  expect(await pixel(canvas, 0.1, 0.1)).toBe(PAPER) // outside the square: untouched

  // The projector renders the same fill from the operations (its own resolution).
  const wall = host.page.getByTestId('live-wall')
  await expect(wall.getByRole('listitem', { name: 'A drawing: 2 strokes' })).toBeVisible()
  const tile = wall
    .getByRole('listitem')
    .nth(await wallIndexOf(wall, 'A drawing: 2 strokes'))
    .locator('canvas')
  await expect.poll(() => pixel(tile, 0.5, 0.5), { timeout: 10_000 }).toBe(RED)
  expect(await pixel(tile, 0.1, 0.1)).toBe(PAPER)

  // Ctrl+Z takes the fill back, Ctrl+Shift+Z brings it again; on the phone and on the projector.
  await anna.page.keyboard.press('Control+z')
  await expect(canvas).toHaveAttribute('aria-label', 'Your drawing, 1 stroke')
  expect(await pixel(canvas, 0.5, 0.5)).toBe(PAPER)
  await expect.poll(() => pixel(tile, 0.5, 0.5), { timeout: 10_000 }).toBe(PAPER)
  await anna.page.keyboard.press('Control+Shift+z')
  await expect(canvas).toHaveAttribute('aria-label', 'Your drawing, 2 strokes')
  expect(await pixel(canvas, 0.5, 0.5)).toBe(RED)
  await expect.poll(() => pixel(tile, 0.5, 0.5), { timeout: 10_000 }).toBe(RED)
  // Redo is a button too, and disabled when there is nothing to redo.
  await expect(anna.page.getByRole('button', { name: 'Redo' })).toBeDisabled()
  await anna.page.getByRole('button', { name: 'Undo' }).click()
  await anna.page.getByRole('button', { name: 'Redo' }).click()
  await expect(canvas).toHaveAttribute('aria-label', 'Your drawing, 2 strokes')

  // Tool keys by physical key (a Russian layout gives other letters): E eraser, B pencil, F fill, ] bigger brush.
  const radio = (name: string) => anna.page.getByRole('radio', { name })
  await anna.page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'у', code: 'KeyE' })),
  )
  await expect(radio('Eraser')).toHaveAttribute('aria-checked', 'true')
  await anna.page.keyboard.press('b')
  await expect(radio('Pencil')).toHaveAttribute('aria-checked', 'true')
  await anna.page.keyboard.press('f')
  await expect(radio('Fill')).toHaveAttribute('aria-checked', 'true')
  await expect(anna.page.getByTestId('brush-size')).toHaveAccessibleName('Brush size: medium brush')
  await anna.page.keyboard.press(']')
  await expect(anna.page.getByTestId('brush-size')).toHaveAccessibleName('Brush size: thick brush')

  // A new stroke forgets what could be redone.
  await anna.page.keyboard.press('Control+z')
  await expect(anna.page.getByRole('button', { name: 'Redo' })).toBeEnabled()
  await anna.page.keyboard.press('b')
  await polygon(anna.page, [
    [0.1, 0.9],
    [0.2, 0.9],
  ])
  await expect(anna.page.getByRole('button', { name: 'Redo' })).toBeDisabled()

  // Fill again (the line above did not close anything new).
  await anna.page.getByRole('radio', { name: 'Fill' }).click()
  await anna.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(canvas).toHaveAttribute('aria-label', 'Your drawing, 3 strokes')
  await expect.poll(() => pixel(tile, 0.5, 0.5), { timeout: 10_000 }).toBe(RED)
  // The duel on a voter's phone replays the drawings stroke by stroke (the gallery's renderer): the fill is there.
  await polygon(max.page, [
    [0.1, 0.1],
    [0.3, 0.1],
  ])
  await host.page.keyboard.press('n')
  const sides = [
    vera.page.getByRole('button', { name: 'Drawing A' }),
    vera.page.getByRole('button', { name: 'Drawing B' }),
  ]
  await expect(sides[0]!).toBeVisible()
  await expect
    .poll(async () => (await Promise.all(sides.map((b) => pixel(b.locator('canvas'), 0.5, 0.5)))).sort(), {
      timeout: 10_000,
    })
    .toEqual([PAPER, RED].sort())

  expect(errors).toEqual([])
  for (const c of [anna, max, vera, host]) await c.context.close()
})
