import { afterEach, describe, expect, it, vi } from 'vitest'
import { PASSPHRASE_PROMPT, analyzeCapture, exchangePassphrase, formatSpendUsd, readUsage } from './client.ts'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('offline logging', () => {
  it('sends the user to manual logging when AI capture has no internet', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('location', { origin: 'https://rally-staging.joshrjohnson.workers.dev' })
    await expect(analyzeCapture({ text: 'eggs' })).rejects.toThrow(/Manual logging still works/)
  })
})

describe('spend display', () => {
  it('keeps sub-cent amounts instead of rounding them to $0.00', () => {
    expect(formatSpendUsd(0.0092)).toBe('$0.0092')
    expect(formatSpendUsd(0)).toBe('$0.00')
    expect(formatSpendUsd(1.2)).toBe('$1.20')
  })
})

describe('usage read', () => {
  it('stays empty when the phone is not connected', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('sessionStorage', memoryStorage())
    vi.stubGlobal('location', { origin: 'http://127.0.0.1:5173' })
    await expect(readUsage()).resolves.toBeNull()
  })

  it('throws when the usage request fails instead of looking empty', async () => {
    const local = memoryStorage()
    local.setItem('rally-capture-url', 'https://rally-staging.joshrjohnson.workers.dev')
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', memoryStorage())
    vi.stubGlobal('location', { origin: 'https://rally-staging.joshrjohnson.workers.dev' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Origin is not allowed.' }), { status: 403, headers: { 'content-type': 'application/json' } })))
    await expect(readUsage()).rejects.toThrow('Origin is not allowed.')
  })
})

describe('capture session', () => {
  it('keeps the session in the cookie jar, not in page storage, so a reload still sends it', async () => {
    const local = memoryStorage()
    const session = memoryStorage()
    local.setItem('rally-capture-token', 'old-readable-token')
    session.setItem('rally-capture-token', 'old-readable-token')
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
    vi.stubGlobal('location', { origin: 'https://rally-staging.joshrjohnson.workers.dev' })
    let calls = 0
    const fetchMock = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json', 'set-cookie': 'rally-gate=signed; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000' },
        })
      }
      return new Response(JSON.stringify({
        result: { format: 'rally-capture', kind: 'food', confidence: 0.9, items: [{ recordType: 'food', name: 'Egg', basis: 'estimate', confidence: 0.9, calories: 70 }] },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await exchangePassphrase('household-pass')
    expect(local.getItem('rally-capture-token')).toBeNull()
    expect(session.getItem('rally-capture-token')).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('https://rally-staging.joshrjohnson.workers.dev/v1/session', expect.objectContaining({ credentials: 'include' }))
    vi.stubGlobal('sessionStorage', memoryStorage())
    await analyzeCapture({ text: 'eggs' })
    expect(fetchMock).toHaveBeenLastCalledWith('https://rally-staging.joshrjohnson.workers.dev/v1/analyze', expect.objectContaining({ credentials: 'include' }))
  })

  it('asks again when the session cookie is rejected', async () => {
    const local = memoryStorage()
    local.setItem('rally-capture-url', 'https://rally-staging.joshrjohnson.workers.dev')
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', memoryStorage())
    vi.stubGlobal('location', { origin: 'https://rally-staging.joshrjohnson.workers.dev' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Sign in with the household passphrase first.' }), { status: 401, headers: { 'content-type': 'application/json' } })))
    await expect(analyzeCapture({ text: 'eggs' })).rejects.toThrow(PASSPHRASE_PROMPT)
    await expect(analyzeCapture({ text: 'eggs' })).rejects.not.toThrow(/Settings/)
    expect(local.getItem('rally-capture-token')).toBeNull()
  })
})