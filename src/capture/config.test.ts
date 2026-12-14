import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sanitizeUsageEvent } from '../../worker/src/budget.ts'
import { passphrasesMatch } from '../../worker/src/index.ts'

describe('capture config', () => {
  it('migrates the household object as a sqlite class for the free plan', () => {
    const text = readFileSync(new URL('../../worker/wrangler.toml', import.meta.url), 'utf8')
    expect(text).toContain('https://rally-staging.joshrjohnson.workers.dev')
    expect(text.match(/new_sqlite_classes/g)?.length).toBe(2)
    expect(text).not.toMatch(/new_classes\s*=/)
    const site = readFileSync(new URL('../../wrangler.assets.toml', import.meta.url), 'utf8')
    expect(site).toContain('name = "rally-staging"')
    expect(site).toContain('directory = "./dist"')
    expect(site).not.toContain('rally-capture')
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

  it('compares passphrase digests without accepting a mismatch', async () => {
    expect(await passphrasesMatch('secret', 'household-pass', 'household-pass')).toBe(true)
    expect(await passphrasesMatch('secret', 'nope', 'household-pass')).toBe(false)
    expect(await passphrasesMatch('secret', 'household-pass', 'household-pass ')).toBe(false)
  })
})