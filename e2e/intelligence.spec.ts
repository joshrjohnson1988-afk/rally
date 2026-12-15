import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

test('a yogurt bowl uses a cup of yogurt instead of the model total', async ({ page }) => {
  const link = execFileSync('node', ['scripts/encode-setup.mjs', 'examples/demo-challenge.json', 'http://127.0.0.1:4173/'], { encoding: 'utf8' }).split('\n')[0] ?? ''
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(link)
  await page.getByTestId('import-apply').click()
  await page.goto('/#/capture')
  await page.getByText('Test stubs').click()
  await page.getByTestId('stub-yogurt').click()
  const summary = page.getByTestId('food-summary')
  await expect(summary).toBeVisible()
  const text = await summary.innerText()
  const kcal = Number(text.match(/(\d+)\s*kcal/)?.[1] ?? '0')
  expect(kcal).toBeGreaterThan(350)
  expect(kcal).not.toBe(250)
  await expect(page.getByTestId('source-usda').first()).toBeVisible()
  await expect(page.getByTestId('food-question').first()).toBeVisible()
  const box = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }))
  expect(box.scroll).toBeLessThanOrEqual(box.inner)
})
