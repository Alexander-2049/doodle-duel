// Captures documentation screenshots into changes/assets.
// Usage: node scripts/screenshot.mjs <url> <out.png> [viewport=4x3|16x9|21x9|16x10|portrait|phone] [--full] [--theme=chalkboard]
import { chromium, devices } from '@playwright/test'

const [url, out, vp = '4x3', ...flags] = process.argv.slice(2)
if (!url || !out) {
  console.error('usage: node scripts/screenshot.mjs <url> <out.png> [viewport] [--full]')
  process.exit(1)
}
const viewports = {
  '4x3': { viewport: { width: 1024, height: 768 } },
  '16x10': { viewport: { width: 1440, height: 900 } },
  '16x9': { viewport: { width: 1920, height: 1080 } },
  '21x9': { viewport: { width: 2560, height: 1080 } },
  portrait: { viewport: { width: 1080, height: 1920 } },
  phone: devices['Pixel 7'],
}
const browser = await chromium.launch()
const context = await browser.newContext({ ...(viewports[vp] ?? viewports['4x3']), colorScheme: 'light' })
const theme = flags.find((f) => f.startsWith('--theme='))?.split('=')[1]
if (theme) await context.addCookies([{ name: 'dd-theme', value: theme, url: new URL(url).origin }])
const page = await context.newPage()
await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForTimeout(Number(process.env.SHOT_DELAY ?? 800))
await page.screenshot({ path: out, fullPage: flags.includes('--full') })
await browser.close()
console.log(`saved ${out}`)
