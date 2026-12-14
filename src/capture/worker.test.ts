import { describe, expect, it } from 'vitest'
import worker from '../../worker/src/index.ts'
import { signToken } from './protocol.ts'

const env = { TOKEN_SECRET: 'secret', ACCESS_PASSPHRASE: 'household-pass' }

describe('capture worker', () => {
  it('rejects a bad passphrase and refuses analysis without a provider key', async () => {
    const denied = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'nope' }),
    }), env)
    expect(denied.status).toBe(401)

    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), env)
    expect(session.status).toBe(200)
    const token = (await session.json() as { token: string }).token
    expect(await signToken(env.TOKEN_SECRET, Date.now() + 1000)).toBeTruthy()

    const missing = await worker.fetch(new Request('https://capture.test/v1/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'I walked for 30 minutes' }),
    }), env)
    expect(missing.status).toBe(503)
    const body = await missing.json() as { error: string }
    expect(body.error).toMatch(/not configured/)
  })

  it('does not invent a result when the model returns invalid JSON', async () => {
    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
    const token = (await session.json() as { token: string }).token
    const original = globalThis.fetch
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'not-json' }] } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
    try {
      const response = await worker.fetch(new Request('https://capture.test/v1/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: 'I ate three scrambled eggs' }),
      }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
      expect(response.status).toBe(502)
      const body = await response.json() as { result?: unknown; error: string }
      expect(body.result).toBeUndefined()
      expect(body.error).toMatch(/invalid JSON/)
    } finally {
      globalThis.fetch = original
    }
  })

  it('hides the spend seed unless local e2e enables it, then enforces the cap', async () => {
    const hidden = await worker.fetch(new Request('https://capture.test/v1/test/seed-spend', { method: 'POST' }), env)
    expect(hidden.status).toBe(404)

    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), { ...env, E2E_SPEND_SEED: '1' })
    const token = (await session.json() as { token: string }).token
    const seeded = await worker.fetch(new Request('https://capture.test/v1/test/seed-spend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ spentUsd: 10 }),
    }), { ...env, E2E_SPEND_SEED: '1' })
    expect(seeded.status).toBe(200)

    const blocked = await worker.fetch(new Request('https://capture.test/v1/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'I walked for 30 minutes' }),
    }), { ...env, E2E_SPEND_SEED: '1', GEMINI_API_KEY: 'test-key-not-real' })
    expect(blocked.status).toBe(429)
    const body = await blocked.json() as { error: string }
    expect(body.error).toMatch(/cap of \$10/)
  })
})
