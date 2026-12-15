import { describe, expect, it } from 'vitest'
import { gatePageHtml, handleAppGate, isGateExempt, signGate, verifyGate } from '../../worker/src/gate.ts'

const env = { APP_GATE: '1', TOKEN_SECRET: 'secret', ACCESS_PASSPHRASE: 'household-pass' }

describe('app gate', () => {
  it('stays open unless APP_GATE is set, and leaves the API and icons alone', async () => {
    expect(await handleAppGate(new Request('https://rally.test/'), {})).toBeNull()
    expect(await handleAppGate(new Request('https://rally.test/v1/session'), env)).toBeNull()
    expect(isGateExempt('/sw.js')).toBe(true)
    expect(isGateExempt('/version')).toBe(true)
    expect(isGateExempt('/manifest.webmanifest')).toBe(true)
    expect(isGateExempt('/icons/icon-192.png')).toBe(true)
    expect(isGateExempt('/')).toBe(false)
  })

  it('asks for the passphrase and styles the input for the dark page', async () => {
    const locked = await handleAppGate(new Request('https://rally.test/'), env)
    expect(locked?.status).toBe(200)
    expect(await locked?.text()).toMatch(/household passphrase/)
    const page = gatePageHtml()
    expect(page).not.toMatch(/GEMINI|213\.6/)
    expect(page).toMatch(/input\{[^}]*background:#101411;color:#fff/)
    expect(page).toMatch(/color:#121814/)
  })

  it('fails closed when the gate is on and the durable object is missing', async () => {
    const denied = await handleAppGate(new Request('https://rally.test/gate', { method: 'POST', body: new URLSearchParams({ passphrase: 'household-pass' }) }), env)
    expect(denied?.status).toBe(503)
    expect(denied?.headers.get('set-cookie')).toBeNull()
    const signed = await signGate('secret', Date.now() + 60_000, 0)
    const stillLocked = await handleAppGate(new Request('https://rally.test/', { headers: { cookie: `rally-gate=${signed}` } }), env)
    expect(stillLocked?.status).toBe(200)
  })

  it('rate-limits, then sets an HttpOnly cookie that a new epoch rejects', async () => {
    let epoch = 0
    let checks = 0
    const household = {
      idFromName: () => 'id',
      get: () => ({
        fetch: async (_input: string, init?: RequestInit) => {
          const body = JSON.parse(String(init?.body ?? '{}')) as { op?: string }
          if (body.op === 'authCheck' && checks === 0) {
            checks += 1
            return new Response(JSON.stringify({ ok: false, error: 'Too many passphrase attempts. Wait a minute and try again.' }), { status: 429 })
          }
          return new Response(JSON.stringify({ epoch, ok: true }))
        },
      }),
    }
    const limited = await handleAppGate(new Request('https://rally.test/gate', { method: 'POST', body: new URLSearchParams({ passphrase: 'nope' }) }), { ...env, HOUSEHOLD: household })
    expect(limited?.status).toBe(429)
    const wrong = await handleAppGate(new Request('https://rally.test/gate', { method: 'POST', body: new URLSearchParams({ passphrase: 'nope' }) }), { ...env, HOUSEHOLD: household })
    expect(wrong?.status).toBe(401)

    const opened = await handleAppGate(new Request('https://rally.test/gate', { method: 'POST', body: new URLSearchParams({ passphrase: 'household-pass' }) }), { ...env, HOUSEHOLD: household })
    expect(opened?.status).toBe(302)
    const cookie = opened?.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/Secure/)
    expect(cookie).toMatch(/SameSite=Strict/)
    const token = cookie.split(';')[0]?.slice('rally-gate='.length) ?? ''
    expect(await verifyGate('secret', token)).toMatchObject({ epoch: 0 })

    const signed = await signGate('secret', Date.now() + 60_000, 0)
    const ok = await handleAppGate(new Request('https://rally.test/', { headers: { cookie: `rally-gate=${signed}` } }), { ...env, HOUSEHOLD: household })
    expect(ok).toBeNull()
    epoch = 1
    const revoked = await handleAppGate(new Request('https://rally.test/', { headers: { cookie: `rally-gate=${signed}` } }), { ...env, HOUSEHOLD: household })
    expect(revoked?.status).toBe(200)
  })
})
