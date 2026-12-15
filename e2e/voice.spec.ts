import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

const widths = [375, 393, 430]

test('a stubbed voice note opens a confirmable draft and stays on screen', async ({ page }) => {
  const link = execFileSync('node', ['scripts/encode-setup.mjs', 'examples/demo-challenge.json', 'http://127.0.0.1:4173/'], { encoding: 'utf8' }).split('\n')[0] ?? ''
  await page.route('**/v1/analyze', async (route) => {
    const posted = route.request().postDataJSON() as { text?: string }
    const walk = /walk/i.test(posted.text ?? '')
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        result: walk
          ? { format: 'rally-capture', kind: 'workout', confidence: 0.8, items: [{ recordType: 'workout', name: 'Walk', basis: 'estimate', confidence: 0.8, workoutType: 'walk', minutes: 30 }] }
          : { format: 'rally-capture', kind: 'food', confidence: 0.8, items: [{ recordType: 'food', name: 'eggs', basis: 'estimate', confidence: 0.8, quantity: 2, unit: 'each' }] },
        usage: { estimatedUsd: 0.001 },
      }),
    })
  })
  await page.route('**/v1/transcribe', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ text: 'I walked 30 minutes', usage: { estimatedUsd: 0.0004 } }),
    })
  })
  await page.goto(link)
  await page.getByTestId('import-apply').click()
  await page.evaluate(() => localStorage.setItem('rally-capture-url', location.origin))
  for (const width of widths) {
    await page.setViewportSize({ width, height: 852 })
    await page.goto('/#/capture')
    await page.evaluate(() => sessionStorage.setItem('rally-voice-stub', 'I had two eggs'))
    await page.getByTestId('voice-mic').first().click()
    const agree = page.getByTestId('consent-agree')
    if (await agree.isVisible().catch(() => false)) await agree.click()
    await expect(page.getByTestId('confirm-capture')).toBeVisible()
    await expect(page.getByText('eggs', { exact: false }).first()).toBeVisible()
    const box = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }))
    expect(box.scroll, `voice review at ${width}`).toBeLessThanOrEqual(box.inner)
    await page.getByRole('button', { name: 'Cancel' }).click()
  }
  await page.evaluate(() => sessionStorage.setItem('rally-voice-audio-stub', '1'))
  await page.getByTestId('voice-mic').first().click()
  await expect(page.getByTestId('voice-cost')).toContainText('0.0004')
  const walked = page.getByText(/Walk|walked/i)
  await expect(walked.first()).toBeVisible()
  await expect(page.getByTestId('source-estimate')).toBeVisible()
})

test('does not upload audio before this profile agrees', async ({ page }) => {
  let transcribeCalls = 0
  await page.route('**/v1/transcribe', async (route) => {
    transcribeCalls += 1
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ text: 'I walked 30 minutes', usage: { estimatedUsd: 0.0004 } }),
    })
  })
  await page.route('**/v1/analyze', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        result: { format: 'rally-capture', kind: 'workout', confidence: 0.8, items: [{ recordType: 'workout', name: 'Walk', basis: 'estimate', confidence: 0.8, workoutType: 'walk', minutes: 30 }] },
        usage: { estimatedUsd: 0.001 },
      }),
    })
  })
  const link = execFileSync('node', ['scripts/encode-setup.mjs', 'examples/demo-challenge.json', 'http://127.0.0.1:4173/'], { encoding: 'utf8' }).split('\n')[0] ?? ''
  await page.setViewportSize({ width: 375, height: 852 })
  await page.goto(link)
  await page.getByTestId('import-apply').click()
  await page.evaluate(() => {
    localStorage.setItem('rally-capture-url', location.origin)
    sessionStorage.setItem('rally-voice-audio-stub', '1')
  })
  await page.goto('/#/capture')
  const mic = await page.getByTestId('voice-mic').boundingBox()
  expect(mic?.width ?? 0).toBeGreaterThan(300)
  await page.getByTestId('voice-mic').click()
  await expect(page.getByTestId('consent-copy')).toContainText('Google Gemini')
  await expect(page.getByTestId('consent-copy')).toContainText('discarded after transcription')
  expect(transcribeCalls).toBe(0)
  await page.goto('/#/')
  await page.getByTestId('voice-mic').click()
  await expect(page.getByTestId('consent-agree')).toBeVisible()
  expect(transcribeCalls).toBe(0)
  await page.getByTestId('consent-agree').click()
  await expect.poll(() => transcribeCalls).toBe(1)
})
