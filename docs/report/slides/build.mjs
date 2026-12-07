// Builds docs/report/presentation.pdf from index.html (4:3, the projector's format) with Playwright's Chromium.
// `--png <dir>` also saves one image per slide for checking. Run: node docs/report/slides/build.mjs
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pngDir = process.argv.includes('--png')
  ? resolve(process.argv[process.argv.indexOf('--png') + 1])
  : null
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1024, height: 768 } })
await page.goto(pathToFileURL(join(here, 'index.html')).href)
await page.evaluate(() => document.fonts.ready)
await page.waitForLoadState('networkidle')
const broken = await page.evaluate(() =>
  [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src),
)
if (broken.length) throw new Error(`Missing images: ${broken.join(', ')}`)
await page.pdf({
  path: join(here, '..', 'presentation.pdf'),
  width: '1024px',
  height: '768px',
  printBackground: true,
})
if (pngDir) {
  mkdirSync(pngDir, { recursive: true })
  const slides = page.locator('.slide')
  for (let i = 0; i < (await slides.count()); i++)
    await slides.nth(i).screenshot({ path: join(pngDir, `slide-${i + 1}.png`) })
}
console.log('presentation.pdf written', pngDir ? `+ images in ${pngDir}` : '')
await browser.close()
