import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT ?? 3100)

/** Host screens the app must support (spec §6). */
export const HOST_VIEWPORTS = {
  '4x3': { width: 1024, height: 768 },
  '16x10': { width: 1440, height: 900 },
  '16x9': { width: 1920, height: 1080 },
  '21x9': { width: 2560, height: 1080 },
  portrait: { width: 1080, height: 1920 },
} as const

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // Each multi-device journey runs 3–6 browsers against one Node server; Playwright's default (half the cores, 8 here)
  // starves that server and the journeys time out. Four workers keep a local run under a minute and stable.
  workers: process.env.CI ? undefined : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'host-4x3',
      testIgnore: /fit\.spec/,
      use: { ...devices['Desktop Chrome'], viewport: HOST_VIEWPORTS['4x3'] },
    },
    { name: 'phone', testIgnore: /fit\.spec/, use: { ...devices['Pixel 7'] } },
    // The fit audit opens ~30 browser contexts against one server: it runs on its own, after the rest,
    // so it does not slow the timed multi-device journeys into timeouts.
    {
      name: 'fit',
      testMatch: /fit\.spec/,
      dependencies: ['host-4x3', 'phone'],
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    // All test browsers share one IP: lift the per-IP join limit (20/min) that protects production.
    env: { PORT: String(PORT), NUXT_JOIN_RATE_LIMIT: '500', NUXT_CREATE_RATE_LIMIT: '500' },
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
