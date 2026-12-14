import { describe, expect, it } from 'vitest'
import { gatePageHtml, handleAppGate, isGateExempt, signGate, verifyGate } from '../../worker/src/gate.ts'

const env = { APP_GATE: '1', TOKEN_SECRET: 'secret', ACCESS_PASSPHRASE: 'household-pass' }

describe('app gate', () => {
  it('stays open unless APP_GATE is set, and leaves the API and icons alone', async () => {
    expect(await handleAppGate(new Request('https://rally.test/'), {})).toBeNull()
    expect(await handleAppGate(new Request('https://rally.test/v1/session'), env)).toBeNull()
    expect(isGateExempt('/manifest.webmanifest')).toBe(true)
    expect(isGateExempt('/icons/icon-192.png')).toBe(true)
    expect(isGateExempt('/')).toBe(false)
  })

  it('asks for the passphrase, then sets an HttpOnly cookie that a new epoch rejects', async () => {
    const locked = await handleAppGate(new Request('https://rally.test/'), env)
    expect(locked?.status).toBe(200)
    expect(await locked?.text()).toMatch(/household passphrase/)
    expect(gatePageHtml()).not.toMatch(/GEMINI|213\.6/)

    const denied = await handleAppGate(new Request('https://rally.test/gate', { method: 'POST', body: new URLSearchParams({ passphrase: 'nope' }) }), env)
    expect(denied?.status).toBe(401)

    const opened = await handleAppGate(new Request('https://rally.test/gate', { method: 'POST', body: new URLSearchParams({ passphrase: 'household-pass' }) }), env)
    expect(opened?.status).toBe(302)
    const cookie = opened?.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/Secure/)
    expect(cookie).toMatch(/SameSite=Strict/)
    const token = cookie.split(';')[0]?.slice('rally-gate='.length) ?? ''
    expect(await verifyGate('secret', token)).toMatchObject({ epoch: 0 })

    let epoch = 0
    const household = {
      idFromName: () => 'id',
      get: () => ({ fetch: async () => new Response(JSON.stringify({ epoch, ok: true })) }),
    }
    const signed = await signGate('secret', Date.now() + 1000, 0)
    const ok = await handleAppGate(new Request('https://rally.test/', { headers: { cookie: `rally-gate=${signed}` } }), { ...env, HOUSEHOLD: household })
    expect(ok).toBeNull()
    epoch = 1
    const revoked = await handleAppGate(new Request('https://rally.test/', { headers: { cookie: `rally-gate=${signed}` } }), { ...env, HOUSEHOLD: household })
    expect(revoked?.status).toBe(200)
  })
})
