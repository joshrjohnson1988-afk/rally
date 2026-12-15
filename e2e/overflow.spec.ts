import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

const routes = ['/', '/eat', '/capture', '/move', '/progress', '/week', '/plan', '/memory', '/body', '/sleep', '/goals', '/settings', '/more']
const widths = [375, 393, 430]

test('every route stays within the viewport', async ({ page }) => {
  const link = execFileSync('node', ['scripts/encode-setup.mjs', 'examples/demo-challenge.json', 'http://127.0.0.1:4173/'], { encoding: 'utf8' }).split('\n')[0] ?? ''
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(link)
  await page.getByTestId('import-apply').click()
  await expect(page.locator('h1').first()).toBeVisible()
  for (const width of widths) {
    await page.setViewportSize({ width, height: 812 })
    for (const route of routes) {
      await page.goto(`/#${route}`)
      await expect(page.locator('h1').first()).toBeVisible()
      const box = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }))
      expect(box.scroll, `${route} at ${width}px`).toBeLessThanOrEqual(box.inner)
    }
  }
})
