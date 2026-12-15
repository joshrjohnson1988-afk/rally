import { describe, expect, it } from 'vitest'
import { signGate } from '../../worker/src/cookie.ts'
import worker from '../../worker/src/index.ts'
import { providerFailure } from '../../worker/src/provider.ts'

const env = { TOKEN_SECRET: 'secret', ACCESS_PASSPHRASE: 'household-pass' }

function cookieHeader(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? ''
  const match = /rally-gate=([^;]+)/.exec(raw)
  if (!match?.[1]) throw new Error('missing session cookie')
  return `rally-gate=${match[1]}`
}

describe('capture worker', () => {
  it('treats a retired transcription model as a configuration error and saves nothing', () => {
    const failure = providerFailure(404, 'models/gemini-2.5-flash-lite is no longer available to new users. use models/gemini-3.5-flash-lite')
    expect(failure.configuration).toBe(true)
    expect(failure.message).toMatch(/Nothing was saved/)
    expect(failure.message).not.toMatch(/gemini|no longer available/i)
    expect(providerFailure(502, 'upstream').configuration).toBe(false)
  })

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
    const issued = await session.json() as { token?: string }
    expect(issued.token).toBeUndefined()
    expect(session.headers.get('set-cookie')).toMatch(/HttpOnly/)
    expect(session.headers.get('set-cookie')).toMatch(/Secure/)
    expect(session.headers.get('set-cookie')).toMatch(/SameSite=Strict/)
    const cookie = cookieHeader(session)

    const missing = await worker.fetch(new Request('https://capture.test/v1/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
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
    const cookie = cookieHeader(session)
    const original = globalThis.fetch
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'not-json' }] } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
    try {
      const response = await worker.fetch(new Request('https://capture.test/v1/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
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
    const cookie = cookieHeader(session)
    const seeded = await worker.fetch(new Request('https://capture.test/v1/test/seed-spend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ spentUsd: 10 }),
    }), { ...env, E2E_SPEND_SEED: '1' })
    expect(seeded.status).toBe(200)

    const blocked = await worker.fetch(new Request('https://capture.test/v1/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ text: 'I walked for 30 minutes' }),
    }), { ...env, E2E_SPEND_SEED: '1', GEMINI_API_KEY: 'test-key-not-real' })
    expect(blocked.status).toBe(429)
    const body = await blocked.json() as { error: string }
    expect(body.error).toMatch(/cap of \$10/)
  })

  it('does not ask the model again for photo-food calories, and still retries a label that has none', async () => {
    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
    const cookie = cookieHeader(session)
    await worker.fetch(new Request('https://capture.test/v1/test/seed-spend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ spentUsd: 0 }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real', E2E_SPEND_SEED: '1' })
    const original = globalThis.fetch
    let calls = 0
    globalThis.fetch = async (_url, init) => {
      calls += 1
      const sent = JSON.parse(String(init?.body)) as { contents: { parts: { text?: string }[] }[] }
      const prompt = sent.contents[0]?.parts.map((part) => part.text ?? '').join('\n')
      const food = prompt.includes('missing calories')
        ? { recordType: 'food', name: 'Yogurt', basis: 'extracted', confidence: 0.9, calories: 100, protein: 17, carbs: 6, fat: 0, quantity: 1 }
        : { recordType: 'food', name: 'Eggs', basis: 'estimate', confidence: 0.7, calories: 250, protein: 18, carbs: 2, fat: 14, quantity: 3, notes: 'three eggs' }
      const payload = {
        format: 'rally-capture', kind: 'multiple', confidence: 0.7,
        items: [food, { recordType: 'workout', name: 'Walk', basis: 'estimate', confidence: 0.7, minutes: 30 }],
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40 },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    try {
      const response = await worker.fetch(new Request('https://capture.test/v1/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text: 'I ate three scrambled eggs and then walked for 30 minutes', today: '2026-12-14' }),
      }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
      expect(response.status).toBe(200)
      expect(calls).toBe(1)
      const body = await response.json() as { result: { items: { name?: string; calories?: number; minutes?: number }[] }; usage: { inputTokens: number } }
      expect(body.result.items[0]?.name).toBe('Eggs')
      expect(body.result.items[0]?.calories).toBeUndefined()
      expect(body.result.items[1]?.minutes).toBe(30)
      expect(body.usage.inputTokens).toBe(100)
    } finally {
      globalThis.fetch = original
    }
  })

  it('maps a busy model to 429 and an outage to 503 without the upstream body', async () => {
    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
    const cookie = cookieHeader(session)
    await worker.fetch(new Request('https://capture.test/v1/test/seed-spend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ spentUsd: 0 }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real', E2E_SPEND_SEED: '1' })
    const original = globalThis.fetch
    globalThis.fetch = async () => new Response('upstream secret GEMINI_API_KEY=should-not-leak', {
      status: 429,
      headers: { 'retry-after': '45' },
    })
    try {
      const busy = await worker.fetch(new Request('https://capture.test/v1/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text: 'I walked for 30 minutes' }),
      }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
      expect(busy.status).toBe(429)
      expect(busy.headers.get('retry-after')).toBe('45')
      const busyBody = await busy.json() as { error: string }
      expect(busyBody.error).toBe('AI is busy, try again in a minute.')
      expect(JSON.stringify(busyBody)).not.toMatch(/should-not-leak/)
    } finally {
      globalThis.fetch = original
    }
    globalThis.fetch = async () => new Response('upstream secret outage body', { status: 503 })
    try {
      const down = await worker.fetch(new Request('https://capture.test/v1/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text: 'I walked for 30 minutes' }),
      }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
      expect(down.status).toBe(503)
      const downBody = await down.json() as { error: string }
      expect(downBody.error).toBe('AI is busy, try again in a minute.')
      expect(JSON.stringify(downBody)).not.toMatch(/outage body/)
    } finally {
      globalThis.fetch = original
    }
  })

  it('returns 503 when the passphrase is not configured and does not lock the household', async () => {
    const missing = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'anything' }),
    }), { TOKEN_SECRET: 'secret' })
    expect(missing.status).toBe(503)
    expect((await missing.json() as { error: string }).error).toBe("AI capture isn't set up yet (passphrase not configured)")

    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), env)
    expect(session.status).toBe(200)
  })

  it('records a category and removes typed text from usage history', async () => {
    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), { ...env, E2E_SPEND_SEED: '1', GEMINI_API_KEY: 'test-key-not-real' })
    const cookie = cookieHeader(session)
    const seeded = await worker.fetch(new Request('https://capture.test/v1/test/seed-spend', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ spentUsd: 0, recent: [{ at: '2026-12-01T00:00:00.000Z', usd: 0.01, note: 'I ate three eggs for breakfast' }] }),
    }), { ...env, E2E_SPEND_SEED: '1', GEMINI_API_KEY: 'test-key-not-real' })
    expect(seeded.status).toBe(200)
    const original = globalThis.fetch
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ format: 'rally-capture', kind: 'workout', confidence: 0.8, items: [{ recordType: 'workout', name: 'Walk', basis: 'estimate', confidence: 0.8, minutes: 30 }] }) }] } }],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10 },
    }), { status: 200, headers: { 'content-type': 'application/json' } })
    try {
      const analyzed = await worker.fetch(new Request('https://capture.test/v1/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text: 'I walked for 30 minutes', channel: 'voice' }),
      }), { ...env, E2E_SPEND_SEED: '1', GEMINI_API_KEY: 'test-key-not-real' })
      expect(analyzed.status).toBe(200)
      const usage = await worker.fetch(new Request('https://capture.test/v1/usage', {
        headers: { cookie },
      }), { ...env, E2E_SPEND_SEED: '1', GEMINI_API_KEY: 'test-key-not-real' })
      const body = await usage.json() as { recent: { category: string; note?: string; tokens: number }[] }
      expect(JSON.stringify(body.recent)).not.toMatch(/eggs|walked/)
      expect(body.recent.some((row) => row.category === 'text' && row.note == null)).toBe(true)
      expect(body.recent.some((row) => row.category === 'voice' && row.tokens === 30)).toBe(true)
    } finally {
      globalThis.fetch = original
    }
  })

  it('transcribes audio for a signed-in household and does not return the audio', async () => {
    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
    const cookie = cookieHeader(session)
    const locked = await worker.fetch(new Request('https://capture.test/v1/transcribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'AAAA', mime: 'audio/mp4' }),
    }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
    expect(locked.status).toBe(401)
    const original = globalThis.fetch
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'I had two eggs' }] } }],
      usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 8 },
    }), { status: 200, headers: { 'content-type': 'application/json' } })
    try {
      const heard = await worker.fetch(new Request('https://capture.test/v1/transcribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ audioBase64: 'AAAA', mime: 'audio/mp4' }),
      }), { ...env, GEMINI_API_KEY: 'test-key-not-real' })
      expect(heard.status).toBe(200)
      const body = await heard.json() as { text: string; usage: { estimatedUsd: number } }
      expect(body.text).toBe('I had two eggs')
      expect(body.usage.estimatedUsd).toBeGreaterThan(0)
      expect(JSON.stringify(body)).not.toMatch(/AAAA/)
    } finally {
      globalThis.fetch = original
    }
  })

  it('allows a same-origin usage read with no Origin and still rejects a foreign origin', async () => {
    const staging = { ...env, ALLOWED_ORIGIN: 'https://rally-staging.joshrjohnson.workers.dev' }
    const sameHost = await worker.fetch(new Request('https://rally-staging.joshrjohnson.workers.dev/v1/usage'), staging)
    expect(sameHost.status).toBe(401)
    const sameSite = await worker.fetch(new Request('https://capture.test/v1/usage', {
      headers: { 'sec-fetch-site': 'same-origin' },
    }), staging)
    expect(sameSite.status).toBe(401)
    const foreign = await worker.fetch(new Request('https://rally-staging.joshrjohnson.workers.dev/v1/usage', {
      headers: { origin: 'https://evil.example', 'sec-fetch-site': 'same-origin' },
    }), staging)
    expect(foreign.status).toBe(403)
    const otherHost = await worker.fetch(new Request('https://capture.test/v1/usage', {
      headers: { 'sec-fetch-site': 'cross-site' },
    }), staging)
    expect(otherHost.status).toBe(403)
  })

  it('keeps the session cookie across a later request and refreshes it before expiry', async () => {
    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), env)
    const cookie = cookieHeader(session)
    const again = await worker.fetch(new Request('https://capture.test/v1/usage', { headers: { cookie } }), env)
    expect(again.status).toBe(200)
    expect(again.headers.get('set-cookie')).toBeNull()

    const soon = await signGate(env.TOKEN_SECRET, Date.now() + 60 * 60 * 1000, 0)
    const refreshed = await worker.fetch(new Request('https://capture.test/v1/usage', {
      headers: { cookie: `rally-gate=${soon}` },
    }), env)
    expect(refreshed.status).toBe(200)
    expect(refreshed.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict/)
  })

  it('rejects an expired or revoked session cookie', async () => {
    const expired = await signGate(env.TOKEN_SECRET, Date.now() - 1000, 0)
    const stale = await worker.fetch(new Request('https://capture.test/v1/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `rally-gate=${expired}` },
      body: JSON.stringify({ text: 'eggs' }),
    }), env)
    expect(stale.status).toBe(401)

    const session = await worker.fetch(new Request('https://capture.test/v1/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passphrase: 'household-pass' }),
    }), env)
    const cookie = cookieHeader(session)
    const revoked = await worker.fetch(new Request('https://capture.test/v1/revoke', {
      method: 'POST',
      headers: { cookie },
    }), env)
    expect(revoked.status).toBe(200)
    expect(revoked.headers.get('set-cookie')).toMatch(/Max-Age=0/)
    const after = await worker.fetch(new Request('https://capture.test/v1/usage', { headers: { cookie } }), env)
    expect(after.status).toBe(401)
  })
})
