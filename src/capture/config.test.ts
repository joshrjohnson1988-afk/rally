import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resolveCaptureUrl, STAGING_CAPTURE_ORIGIN } from './client.ts'
import { sanitizeUsageEvent } from '../../worker/src/budget.ts'
import { passphrasesMatch } from '../../worker/src/index.ts'

describe('capture config', () => {
  it('migrates the household object as a sqlite class for the free plan', () => {
    const text = readFileSync(new URL('../../worker/wrangler.toml', import.meta.url), 'utf8')
    expect(text).not.toContain('rally-capture-staging')
    expect(text).toContain('new_sqlite_classes')
    expect(text).not.toMatch(/new_classes\s*=/)
    const site = readFileSync(new URL('../../wrangler.assets.toml', import.meta.url), 'utf8')
    expect(site).toContain('name = "rally-staging"')
    expect(site).toContain('directory = "./dist"')
    expect(site).toContain('https://rally-staging.joshrjohnson.workers.dev')
    expect(site).toContain('APP_GATE = "1"')
    expect(site).toContain('run_worker_first = true')
    expect(site).toContain('worker/src/staging-entry.ts')
    expect(site).toContain('new_sqlite_classes = ["HouseholdBudget"]')
    expect(site).not.toContain('rally-capture-staging')
    expect(existsSync(new URL('../../public/_redirects', import.meta.url))).toBe(false)
    const deploy = readFileSync(new URL('../../scripts/deploy-staging.mjs', import.meta.url), 'utf8')
    expect(deploy).toContain('dist/_redirects')
    expect(readFileSync(new URL('../../.github/workflows/pages.yml', import.meta.url), 'utf8')).not.toContain('_redirects')
  })

  it('replaces a stored sentence with a category', () => {
    const cleaned = sanitizeUsageEvent({ at: '2026-12-14T00:00:00.000Z', usd: 0.001, note: 'I ate three eggs for breakfast today' })
    expect(cleaned.category).toBe('text')
    expect(JSON.stringify(cleaned)).not.toMatch(/eggs/)
    expect(sanitizeUsageEvent({ at: '2026-12-14T00:00:00.000Z', usd: 0.001, note: 'photo' }).category).toBe('photo')
    expect(sanitizeUsageEvent({ at: '2026-12-14T00:00:00.000Z', usd: 0.002, tokens: 80, category: 'voice' })).toEqual({
      at: '2026-12-14T00:00:00.000Z', usd: 0.002, tokens: 80, category: 'voice',
    })
  })

  it('prefills the staging site and worker as the same URL', () => {
    expect(resolveCaptureUrl(null, undefined, STAGING_CAPTURE_ORIGIN)).toBe(STAGING_CAPTURE_ORIGIN)
    expect(resolveCaptureUrl(null, undefined, 'https://joshrjohnson1988-afk.github.io')).toBe('')
    expect(resolveCaptureUrl('https://example.test/', undefined, STAGING_CAPTURE_ORIGIN)).toBe('https://example.test')
  })

  it('compares passphrase digests without accepting a mismatch', async () => {
    expect(await passphrasesMatch('secret', 'household-pass', 'household-pass')).toBe(true)
    expect(await passphrasesMatch('secret', 'nope', 'household-pass')).toBe(false)
    expect(await passphrasesMatch('secret', 'household-pass', 'household-pass ')).toBe(false)
  })
})