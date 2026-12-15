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

test('Not now cancels the microphone on Capture, Today, and Eat', async ({ page }) => {
  let transcribeCalls = 0
  await page.addInitScript(() => {
    const win = window as Window & { __gumCalls?: number }
    win.__gumCalls = 0
    const media = navigator.mediaDevices
    const original = media?.getUserMedia?.bind(media)
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {} })
    navigator.mediaDevices.getUserMedia = async (constraints: MediaStreamConstraints) => {
      if (constraints && typeof constraints === 'object' && constraints.audio) win.__gumCalls = (win.__gumCalls ?? 0) + 1
      if (original) return original(constraints)
      throw new Error('no microphone')
    }
  })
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
        result: { format: 'rally-capture', kind: 'food', confidence: 0.8, items: [{ recordType: 'food', name: 'apple', basis: 'estimate', confidence: 0.8, quantity: 1, unit: 'each' }] },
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
  for (const start of ['/#/capture', '/#/', '/#/eat']) {
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('rally-capture-consent:')) localStorage.removeItem(key)
      }
      sessionStorage.removeItem('rally-voice-start')
      sessionStorage.removeItem('rally-voice-arm')
    })
    await page.goto(start)
    await page.getByTestId('voice-mic').first().click()
    await page.getByRole('button', { name: 'Not now' }).click()
    await page.goto('/#/capture')
    await page.getByRole('button', { name: 'Text' }).click()
    await page.getByPlaceholder('I drank a 16-ounce Coke Zero').fill('I had an apple')
    await page.getByRole('button', { name: 'Send text' }).click()
    await page.getByTestId('consent-agree').click()
    await expect(page.getByTestId('confirm-capture')).toBeVisible()
    await expect(page.getByTestId('voice-recording')).toHaveCount(0)
    expect(transcribeCalls, start).toBe(0)
    expect(await page.evaluate(() => (window as Window & { __gumCalls?: number }).__gumCalls ?? 0), start).toBe(0)
    await page.getByRole('button', { name: 'Cancel' }).click()
  }
  await page.getByText('Test stubs').click()
  await page.getByTestId('stub-food').click()
  await page.getByTestId('confirm-capture').click()
  await expect(page.getByTestId('capture-toast')).toBeVisible()
  const covered = await page.evaluate(() => {
    const toast = document.querySelector('[data-testid="capture-toast"]')?.getBoundingClientRect()
    const hint = [...document.querySelectorAll('.fine')].find((el) => (el.textContent ?? '').includes('barcode'))?.getBoundingClientRect()
    const frame = document.querySelector('.capture-page')?.getBoundingClientRect()
    if (!toast || !hint || !frame) return true
    const top = Math.max(hint.top, frame.top)
    const bottom = Math.min(hint.bottom, frame.bottom)
    return bottom > toast.top + 1 && top < toast.bottom - 1
  })
  expect(covered).toBe(false)
})
