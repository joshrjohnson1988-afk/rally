import { describe, expect, it } from 'vitest'
import { signGate } from '../../worker/src/gate.ts'
import { routeStaging } from '../../worker/src/staging-entry.ts'

const env = { APP_GATE: '1', TOKEN_SECRET: 'secret', ACCESS_PASSPHRASE: 'household-pass' }

describe('staging worker', () => {
  it('gates the shell, sends /v1 to capture, and serves assets after unlock', async () => {
    let assets = 0
    const ASSETS = {
      fetch: async () => {
        assets += 1
        return new Response('asset', { status: 200, headers: { 'content-type': 'text/html' } })
      },
    }
    const locked = await routeStaging(new Request('https://rally.test/'), { ...env, ASSETS })
    expect(locked.status).toBe(200)
    expect(await locked.text()).toMatch(/household passphrase/)
    expect(assets).toBe(0)

    const api = await routeStaging(new Request('https://rally.test/v1/usage'), { ...env, ASSETS })
    expect(api.status).toBe(401)
    expect(api.headers.get('content-type')).toMatch(/json/)
    expect(assets).toBe(0)

    const icon = await routeStaging(new Request('https://rally.test/icons/icon-192.png'), { ...env, ASSETS })
    expect(icon.status).toBe(200)
    expect(await icon.text()).toBe('asset')

    const household = {
      idFromName: () => 'id',
      get: () => ({ fetch: async () => new Response(JSON.stringify({ epoch: 0, ok: true })) }),
    }
    const cookie = await signGate('secret', Date.now() + 60_000, 0)
    const opened = await routeStaging(new Request('https://rally.test/', { headers: { cookie: `rally-gate=${cookie}` } }), { ...env, ASSETS, HOUSEHOLD: household })
    expect(opened.status).toBe(200)
    expect(await opened.text()).toBe('asset')
  })
})