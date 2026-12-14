import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { encodePayload } from './payload.ts'
import { parseSetup } from './setup.ts'
import { setupTextToPayload } from './url.ts'

const example = JSON.parse(readFileSync(new URL('../../examples/demo-challenge.json', import.meta.url), 'utf8')) as { profile: { name: string } }

describe('pasted setup codes', () => {
  const payload = encodePayload(example)
  const origin = 'https://joshrjohnson1988-afk.github.io/rally/'

  it('reads a raw code, including one wrapped with whitespace and newlines', () => {
    const wrapped = payload.replace(/(.{24})/g, '$1\n  ')
    expect(wrapped).not.toBe(payload)
    const extracted = setupTextToPayload(`\n${wrapped}\n`)
    expect(extracted).toBe(payload)
    const parsed = parseSetup(extracted)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.value.profile.name).toBe('Demo')
  })

  it('reads a full URL that contains #import=', () => {
    const link = `${origin}#import=${payload}`
    const wrapped = link.replace(/(.{40})/g, '$1\n')
    const extracted = setupTextToPayload(wrapped)
    expect(extracted).toBe(payload)
    const parsed = parseSetup(extracted)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.value.profile.name).toBe('Demo')
      expect(parsed.value.bodyCheckIn?.date).toBe('2026-06-01')
    }
  })

  it('reads a ?import= URL and leaves JSON spaces intact', () => {
    const query = setupTextToPayload(`${origin}?import=${payload}`)
    expect(query).toBe(payload)
    const json = '{\n  "version": 1,\n  "profile": { "name": "Sample Person", "sex": "other", "age": 30, "heightIn": 66, "weightLb": 160, "activityLevel": "moderate" }\n}'
    expect(setupTextToPayload(json)).toBe(json.trim())
    const parsed = parseSetup(setupTextToPayload(json))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.value.profile.name).toBe('Sample Person')
  })
})
