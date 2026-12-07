import { expect, test } from '@playwright/test'
import { hydrated } from './helpers'
import { HealthResponseSchema } from '../../shared/schemas/health'

test('GET /api/health matches the shared contract and reports the database', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  const body = HealthResponseSchema.parse(await res.json())
  expect(body.database.ok).toBe(true)
})

test('home page renders, talks to the API and shows the author', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))

  await page.goto('/')

  await hydrated(page)
  await expect(page.getByRole('link', { name: 'Doodle Duel home' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Duel it.')
  await expect(page.getByTestId('health')).toHaveAttribute('data-status', 'ok')
  await expect(page.getByText('Aleksandrs Ahiļčenoks')).toBeVisible()
  expect(errors).toEqual([])
})
