import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

const granola = {
  recordType: 'food',
  name: 'Granola',
  basis: 'estimate',
  confidence: 0.8,
  calories: 72,
  quantity: 0.125,
  unit: 'cup',
  portion: '1/8 cup',
  nutritionSource: 'usda',
  meal: 'snack',
}

test('a capture review reloads the same numbers without a new lookup', async ({ page }) => {
  const calls: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (url.includes('/v1/analyze') || url.includes('/v1/food')) calls.push(url)
  })
  const link = execFileSync('node', ['scripts/encode-setup.mjs', 'examples/demo-challenge.json', 'http://127.0.0.1:4173/'], { encoding: 'utf8' }).split('\n')[0] ?? ''
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(link)
  await page.getByTestId('import-apply').click()
  await expect(page.locator('h1').first()).toBeVisible()
  await page.evaluate((item) => {
    sessionStorage.setItem('rally-open-drafts', JSON.stringify({
      capture: {
        phase: 'review',
        text: '',
        result: { format: 'rally-capture', kind: 'food', confidence: 0.8, items: [item] },
        items: [item],
      },
    }))
  }, granola)
  await page.goto('/#/capture')
  await expect(page.getByTestId('capture-review')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Granola 1/8 cup · 72 kcal Edit' })).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('capture-review')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Granola 1/8 cup · 72 kcal Edit' })).toBeVisible()
  expect(calls).toEqual([])
})
