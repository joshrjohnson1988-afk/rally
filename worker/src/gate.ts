import { passphrasesMatch } from './index.ts'

export interface GateEnv {
  APP_GATE?: string
  TOKEN_SECRET?: string
  ACCESS_PASSPHRASE?: string
  HOUSEHOLD?: { idFromName(name: string): unknown; get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> } }
  ASSETS?: { fetch(input: Request): Promise<Response> }
}

const COOKIE = 'rally-gate'
const MONTH_MS = 30 * 24 * 60 * 60 * 1000

/** Manifest and icons stay reachable so a home-screen install can finish after unlock. The app itself does not. */
export function isGateExempt(pathname: string): boolean {
  return pathname === '/manifest.webmanifest'
    || pathname === '/favicon.ico'
    || pathname === '/sw.js'
    || pathname === '/registerSW.js'
    || pathname === '/version'
    || pathname === '/version.json'
    || pathname.startsWith('/icons/')
}

export function gatePageHtml(message = ''): string {
  const note = message ? `<p class="err">${escapeHtml(message)}</p>` : ''
  const style = 'body{font-family:system-ui,sans-serif;background:#101411;color:#fff;margin:0;padding:32px 20px;color-scheme:dark}h1{font-size:1.4rem}form{display:flex;flex-direction:column;gap:12px;max-width:360px}input{-webkit-appearance:none;appearance:none;color-scheme:dark;font:inherit;font-size:16px;min-height:48px;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:#101411;color:#fff;padding:12px 14px}button{-webkit-appearance:none;appearance:none;font:inherit;min-height:48px;border-radius:999px;padding:0 18px;background:#c6f531;color:#142006;border:0;font-weight:700}.err{color:#ff8b7b}@media (prefers-color-scheme: light){body{background:#f5f7f3;color:#121814;color-scheme:light}input{background:#f5f7f3;color:#121814;color-scheme:light;border-color:rgba(18,24,18,.1)}}'
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rally</title><style>${style}</style></head><body><h1>Rally</h1><p>Enter the household passphrase to open this copy.</p>${note}<form method="post" action="/gate"><input type="password" name="passphrase" autocomplete="current-password" aria-label="Household passphrase"><button>Open</button></form></body></html>`
}

export async function handleAppGate(request: Request, env: GateEnv): Promise<Response | null> {
  if (env.APP_GATE !== '1') return null
  const url = new URL(request.url)
  if (url.pathname.startsWith('/v1') || isGateExempt(url.pathname)) return null
  if (url.pathname === '/gate' && request.method === 'POST') return submitGate(request, env)
  if (await cookieOk(request, env)) return null
  return html(gatePageHtml())
}

async function submitGate(request: Request, env: GateEnv): Promise<Response> {
  if (!env.ACCESS_PASSPHRASE || !env.TOKEN_SECRET) return html(gatePageHtml("AI capture isn't set up yet (passphrase not configured)"), 503)
  if (!env.HOUSEHOLD) return html(gatePageHtml('The household lock is not configured.'), 503)
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const gate = await budget(env, { op: 'authCheck', ip }) as { ok?: boolean; error?: string }
  if (gate.ok === false) return html(gatePageHtml(gate.error ?? 'Too many passphrase attempts. Wait a minute and try again.'), 429)
  const form = await request.formData().catch(() => null)
  const given = String(form?.get('passphrase') ?? '')
  if (!given || !(await passphrasesMatch(env.TOKEN_SECRET, given, env.ACCESS_PASSPHRASE))) {
    await budget(env, { op: 'authFail', ip })
    return html(gatePageHtml('Passphrase was not accepted.'), 401)
  }
  await budget(env, { op: 'authOk', ip })
  const epoch = await currentEpoch(env)
  if (epoch == null) return html(gatePageHtml('The household lock is not configured.'), 503)
  const token = await signGate(env.TOKEN_SECRET, Date.now() + MONTH_MS, epoch)
  const headers = new Headers({ location: '/', 'cache-control': 'no-store' })
  headers.append('set-cookie', `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${MONTH_MS / 1000}`)
  return new Response(null, { status: 302, headers })
}

async function cookieOk(request: Request, env: GateEnv): Promise<boolean> {
  if (!env.TOKEN_SECRET || !env.HOUSEHOLD) return false
  const token = readCookie(request.headers.get('cookie') ?? '', COOKIE)
  if (!token) return false
  const payload = await verifyGate(env.TOKEN_SECRET, token)
  if (!payload || payload.exp < Date.now()) return false
  const epoch = await currentEpoch(env)
  if (epoch == null) return false
  return payload.epoch === epoch
}

export async function signGate(secret: string, exp: number, epoch: number): Promise<string> {
  const body = `${exp}.${epoch}`
  const mac = await hmac(secret, body)
  return `${btoa(body).replace(/=+$/, '')}.${mac}`
}

export async function verifyGate(secret: string, token: string): Promise<{ exp: number; epoch: number } | null> {
  const [encoded, mac] = token.split('.')
  if (!encoded || !mac) return null
  let body = ''
  try { body = atob(encoded) } catch { return null }
  const expected = await hmac(secret, body)
  if (expected !== mac) return null
  const [expRaw, epochRaw] = body.split('.')
  const exp = Number(expRaw)
  const epoch = Number(epochRaw)
  if (!Number.isFinite(exp) || !Number.isFinite(epoch)) return null
  return { exp, epoch }
}

async function hmac(secret: string, value: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))
  return [...signed].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function currentEpoch(env: GateEnv): Promise<number | null> {
  if (!env.HOUSEHOLD) return null
  try {
    const id = env.HOUSEHOLD.idFromName('household')
    const response = await env.HOUSEHOLD.get(id).fetch('https://budget.internal/', { method: 'POST', body: JSON.stringify({ op: 'epoch' }) })
    if (!response.ok) return null
    const body = await response.json().catch(() => null) as { epoch?: number } | null
    return typeof body?.epoch === 'number' ? body.epoch : null
  } catch {
    return null
  }
}

async function budget(env: GateEnv, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!env.HOUSEHOLD) return { ok: false, error: 'The household lock is not configured.' }
  const id = env.HOUSEHOLD.idFromName('household')
  const response = await env.HOUSEHOLD.get(id).fetch('https://budget.internal/', { method: 'POST', body: JSON.stringify(body) })
  return response.json() as Promise<Record<string, unknown>>
}

function readCookie(header: string, name: string): string {
  const parts = header.split(';').map((part) => part.trim())
  const found = parts.find((part) => part.startsWith(`${name}=`))
  return found ? decodeURIComponent(found.slice(name.length + 1)) : ''
}

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] ?? char))
}

export default {
  async fetch(request: Request, env: GateEnv): Promise<Response> {
    const gated = await handleAppGate(request, env)
    if (gated) return gated
    if (env.ASSETS) return env.ASSETS.fetch(request)
    return new Response('Not found', { status: 404 })
  },
}
