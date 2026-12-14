import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatSpendUsd, readUsage } from './client.ts'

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
    const session = memoryStorage()
    local.setItem('rally-capture-url', 'https://rally-staging.joshrjohnson.workers.dev')
    session.setItem('rally-capture-token', 'token')
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
    vi.stubGlobal('location', { origin: 'https://rally-staging.joshrjohnson.workers.dev' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Origin is not allowed.' }), { status: 403, headers: { 'content-type': 'application/json' } })))
    await expect(readUsage()).rejects.toThrow('Origin is not allowed.')
  })
})