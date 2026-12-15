import {
  billedOutputTokens,
  calorieGaps,
  DEFAULT_GEMINI_MODEL,
  estimateCostUsd,
  maxCaptureCostUsd,
  MONTHLY_CAP_USD,
  tokenEpoch,
  validateCapture,
  verifyToken,
  TRANSCRIBE_MODEL,
} from '../../src/capture/protocol.ts'
import type { CaptureResult } from '../../src/capture/protocol.ts'
import { releaseModelNutrition } from '../../src/nutrition/engine.ts'
import { HouseholdBudget, runBudget } from './budget.ts'
import { GATE_COOKIE, SESSION_MS, clearSessionCookie, readCookie, sessionCookie, signGate, verifyGate } from './cookie.ts'
import { foodBarcode, foodItem, searchFoods } from './food.ts'
import { generateCapture, ProviderError, transcribeAudio } from './provider.ts'

export { HouseholdBudget }

export interface Env {
  GEMINI_API_KEY?: string
  TOKEN_SECRET: string
  ACCESS_PASSPHRASE?: string
  ALLOWED_ORIGIN?: string
  GEMINI_MODEL?: string
  /** Set to "1" only in local wrangler dev. Production must leave this unset. */
  E2E_SPEND_SEED?: string
  REQUIRE_BUDGET?: string
  CAPTURE_KV?: KVNamespace
  HOUSEHOLD?: { idFromName(name: string): unknown; get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> } }
  /** USDA FoodData Central. Food search skips USDA when this is unset. */
  FDC_API_KEY?: string
  /** FatSecret OAuth 1.0 consumer key. Not the OAuth 2.0 client id. */
  FATSECRET_CONSUMER_KEY?: string
  /** FatSecret OAuth 1.0 consumer secret. */
  FATSECRET_CONSUMER_SECRET?: string
}

interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? ''
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env, origin) })
    const url = new URL(request.url)
    try {
      if (url.pathname === '/v1/session' && request.method === 'POST') return await session(request, env, origin)
      if (url.pathname === '/v1/analyze' && request.method === 'POST') return await analyze(request, env, origin)
      if (url.pathname === '/v1/transcribe' && request.method === 'POST') return await transcribe(request, env, origin)
      if (url.pathname === '/v1/usage' && request.method === 'GET') return await usage(request, env, origin)
      if (url.pathname.startsWith('/v1/food/')) return await foodRoute(request, env, origin)
      if (url.pathname === '/v1/revoke' && request.method === 'POST') return await revoke(request, env, origin)
      if (url.pathname === '/v1/test/seed-spend' && request.method === 'POST') return await seedSpend(request, env, origin)
      return json({ error: 'Not found' }, 404, env, origin)
    } catch (error) {
      console.error('capture_error', error instanceof Error ? error.name : 'error')
      return json({ error: 'The capture service failed. Nothing was saved.' }, 500, env, origin)
    }
  },
}

async function session(request: Request, env: Env, origin: string): Promise<Response> {
  if (!allowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  if (!env.ACCESS_PASSPHRASE) return json({ error: "AI capture isn't set up yet (passphrase not configured)" }, 503, env, origin)
  const body = await request.json().catch(() => null) as { passphrase?: string } | null
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const gate = await budget(env, { op: 'authCheck', ip }) as { ok?: boolean; error?: string }
  if (gate.ok === false) return json({ error: gate.error ?? 'Too many passphrase attempts. Wait a minute and try again.' }, 429, env, origin)
  const given = body?.passphrase ?? ''
  if (!given || !(await passphrasesMatch(env.TOKEN_SECRET, given, env.ACCESS_PASSPHRASE))) {
    await budget(env, { op: 'authFail', ip })
    return json({ error: 'Passphrase was not accepted.' }, 401, env, origin)
  }
  await budget(env, { op: 'authOk', ip })
  const epoch = ((await budget(env, { op: 'epoch' })) as { epoch?: number }).epoch ?? 0
  const token = await signGate(env.TOKEN_SECRET, Date.now() + SESSION_MS, epoch)
  return json({ ok: true, expiresInSeconds: SESSION_MS / 1000 }, 200, env, origin, { 'set-cookie': sessionCookie(token) })
}

async function analyze(request: Request, env: Env, origin: string): Promise<Response> {
  if (!cookieWriteAllowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const auth = await authorize(request, env)
  if (!auth) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const body = await request.json().catch(() => null) as { text?: string; imageBase64?: string; mime?: string; today?: string; channel?: string } | null
  if (!body || (!body.text && !body.imageBase64)) return json({ error: 'Send a photo or some text.' }, 400, env, origin)
  if (body.imageBase64 && body.imageBase64.length > 2_200_000) return json({ error: 'That image is too large. It should be compressed first.' }, 413, env, origin)
  if (body.mime && body.mime !== 'image/jpeg' && body.mime !== 'image/png' && body.mime !== 'image/webp') {
    return json({ error: 'Images must be jpeg, png, or webp.' }, 400, env, origin)
  }
  // The app and live e2e send the device's local YYYY-MM-DD. This fallback is UTC, so a caller that omits today can be a day off near midnight UTC.
  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10)
  const first = await modelCall(env, origin, { ...body, today })
  if (!first.ok) return respond(first.response, auth)
  const gaps = calorieGaps(first.value)
  if (!gaps.length) return respond(json({ result: first.value, usage: first.usage }, 200, env, origin), auth)
  const second = await modelCall(env, origin, { ...body, today, extra: gaps.join(' ') })
  if (!second.ok) return respond(json({ result: first.value, usage: first.usage }, 200, env, origin), auth)
  const better = completeness(second.value) >= completeness(first.value) ? second : first
  const usage = {
    inputTokens: first.usage.inputTokens + second.usage.inputTokens,
    outputTokens: first.usage.outputTokens + second.usage.outputTokens,
    estimatedUsd: round(first.usage.estimatedUsd + second.usage.estimatedUsd),
  }
  return respond(json({ result: better.value, usage }, 200, env, origin), auth)
}

const AUDIO_MIME = new Set(['audio/mp4', 'audio/webm', 'audio/wav', 'audio/mpeg', 'audio/mp4;codecs=mp4a'])

async function transcribe(request: Request, env: Env, origin: string): Promise<Response> {
  if (!cookieWriteAllowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const auth = await authorize(request, env)
  if (!auth) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const body = await request.json().catch(() => null) as { audioBase64?: string; mime?: string } | null
  const audio = body?.audioBase64 ?? ''
  const mime = (body?.mime ?? 'audio/mp4').split(';')[0]
  if (!audio) return json({ error: 'Send a short recording.' }, 400, env, origin)
  if (audio.length > 2_000_000) return json({ error: 'That recording is too long.' }, 413, env, origin)
  if (!AUDIO_MIME.has(body?.mime ?? 'audio/mp4') && !AUDIO_MIME.has(mime)) return json({ error: 'Audio must be mp4, webm, or wav.' }, 400, env, origin)
  const hold = await budget(env, { op: 'reserve', maxUsd: estimateCostUsd(4000, 256, TRANSCRIBE_MODEL) }) as { ok?: boolean; id?: string; error?: string }
  if (!hold.ok || !hold.id) return json({ error: hold.error ?? 'Monthly AI cap of $10 is reached. Manual logging still works.' }, 429, env, origin)
  let heard
  try {
    heard = await transcribeAudio(env, audio, mime)
  } catch (error) {
    await budget(env, { op: 'release', id: hold.id })
    if (error instanceof ProviderError) return providerResponse(error, env, origin)
    throw error
  }
  const inputTokens = heard.inputTokens > 0 ? heard.inputTokens : 800
  const outputTokens = heard.outputTokens > 0 ? heard.outputTokens : 40
  const estimatedUsd = estimateCostUsd(inputTokens, outputTokens, TRANSCRIBE_MODEL)
  await budget(env, { op: 'reconcile', id: hold.id, actualUsd: estimatedUsd, category: 'voice', tokens: inputTokens + outputTokens })
  return json({ text: heard.text, usage: { inputTokens, outputTokens, estimatedUsd } }, 200, env, origin)
}

async function generateOnce(env: Env, input: Parameters<typeof generateCapture>[1]) {
  try {
    return await generateCapture(env, input)
  } catch (error) {
    const missingKey = error instanceof ProviderError && /not configured/i.test(error.message)
    if (!(error instanceof ProviderError) || missingKey || (error.status !== 429 && error.status !== 503)) throw error
    await new Promise((resolve) => setTimeout(resolve, 400))
    return generateCapture(env, input)
  }
}

async function modelCall(
  env: Env,
  origin: string,
  input: { text?: string; imageBase64?: string; mime?: string; today?: string; extra?: string; channel?: string },
): Promise<{ ok: true; value: CaptureResult; usage: Usage } | { ok: false; response: Response }> {
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  const chars = (input.text?.length ?? 0) + (input.imageBase64?.length ?? 0) + (input.extra?.length ?? 0)
  const hold = await budget(env, { op: 'reserve', maxUsd: maxCaptureCostUsd(chars, model) }) as { ok?: boolean; id?: string; error?: string }
  if (!hold.ok || !hold.id) return { ok: false, response: json({ error: hold.error ?? 'Monthly AI cap of $10 is reached. Manual logging still works.' }, 429, env, origin) }
  let generated
  try {
    generated = await generateOnce(env, input)
  } catch (error) {
    await budget(env, { op: 'release', id: hold.id })
    if (error instanceof ProviderError) {
      if ((error.status === 429 || error.status === 503) && !/not configured/i.test(error.message)) {
        return { ok: false, response: providerResponse(new ProviderError('AI is busy, try again in a minute.', error.status, error.retryAfter), env, origin) }
      }
      return { ok: false, response: providerResponse(error, env, origin) }
    }
    throw error
  }
  const inputTokens = generated.inputTokens > 0 ? generated.inputTokens : 1200
  const outputTokens = billedOutputTokens(generated.outputTokens, generated.thoughtTokens) || 400
  const estimatedUsd = estimateCostUsd(inputTokens, outputTokens, model)
  await budget(env, { op: 'reconcile', id: hold.id, actualUsd: estimatedUsd, category: captureCategory(input), tokens: inputTokens + outputTokens })
  const usage = { inputTokens, outputTokens, estimatedUsd }
  let parsed: unknown
  try { parsed = JSON.parse(generated.text) } catch {
    return { ok: false, response: json({ error: 'The model returned invalid JSON. Try again.' }, 502, env, origin) }
  }
  const validated = validateCapture(parsed)
  if (!validated.ok) return { ok: false, response: json({ error: validated.error }, 502, env, origin) }
  return { ok: true, value: releaseModelNutrition(validated.value), usage }
}

export async function passphrasesMatch(secret: string, given: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret || 'rally-passphrase'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const left = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(given)))
  const right = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(expected)))
  return timingSafeEqual(left, right)
}

function timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean {
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: (a: BufferSource, b: BufferSource) => boolean }
  if (typeof subtle.timingSafeEqual === 'function' && left.byteLength === right.byteLength) return subtle.timingSafeEqual(left, right)
  if (left.byteLength !== right.byteLength) return false
  let diff = 0
  for (let index = 0; index < left.byteLength; index += 1) diff |= (left[index] ?? 0) ^ (right[index] ?? 0)
  return diff === 0
}

function captureCategory(input: { channel?: string; imageBase64?: string }): 'photo' | 'text' | 'voice' | 'barcode' {
  if (input.channel === 'photo' || input.channel === 'text' || input.channel === 'voice' || input.channel === 'barcode') return input.channel
  return input.imageBase64 ? 'photo' : 'text'
}

function completeness(result: CaptureResult): number {
  let score = result.items.length * 5
  for (const item of result.items) {
    if (item.recordType === 'food' || item.recordType === 'drink') {
      if (typeof item.calories === 'number') score += 20
      if (typeof item.protein === 'number') score += 3
      if (typeof item.carbs === 'number') score += 3
      if (typeof item.fat === 'number') score += 3
    }
    if (item.recordType === 'workout' && typeof item.minutes === 'number') score += 10
    if (item.date) score += 2
  }
  return score
}

function providerResponse(error: ProviderError, env: Env, origin: string): Response {
  const extra = error.retryAfter ? { 'retry-after': error.retryAfter } : undefined
  return json({ error: error.message }, error.status, env, origin, extra)
}

async function seedSpend(request: Request, env: Env, origin: string): Promise<Response> {
  if (env.E2E_SPEND_SEED !== '1') return json({ error: 'Not found' }, 404, env, origin)
  if (!cookieWriteAllowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const auth = await authorize(request, env)
  if (!auth) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const body = await request.json().catch(() => null) as { spentUsd?: number; captures?: number; recent?: { at: string; usd: number; note: string }[] } | null
  const seeded = await budget(env, {
    op: 'seed',
    spentUsd: typeof body?.spentUsd === 'number' ? body.spentUsd : MONTHLY_CAP_USD,
    captures: body?.captures,
    recent: body?.recent,
  })
  return respond(json(seeded, 200, env, origin), auth)
}

async function foodRoute(request: Request, env: Env, origin: string): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Not found' }, 404, env, origin)
  if (!cookieWriteAllowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const auth = await authorize(request, env)
  if (!auth) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const device = auth.id
  const body = await request.json().catch(() => null) as { query?: string; code?: string; source?: string; id?: string } | null
  const url = new URL(request.url)
  try {
    if (url.pathname === '/v1/food/search') {
      const query = body?.query?.trim() ?? ''
      if (query.length < 2) return respond(json({ groups: [], unavailable: [] }, 200, env, origin), auth)
      return respond(json(await searchFoods(env, query, device), 200, env, origin), auth)
    }
    if (url.pathname === '/v1/food/item') {
      const source = body?.source ?? ''
      const id = body?.id?.trim() ?? ''
      if (!id || (source !== 'usda' && source !== 'fatsecret')) return json({ error: 'Send a food id.' }, 400, env, origin)
      return respond(json(await foodItem(env, source, id, device), 200, env, origin), auth)
    }
    if (url.pathname === '/v1/food/barcode') {
      const code = body?.code?.trim() ?? ''
      if (!/^\d{8,14}$/.test(code)) return json({ error: 'Type the barcode number.' }, 400, env, origin)
      const item = await foodBarcode(code, device)
      if (!item) return json({ error: 'No product was found for that barcode.' }, 404, env, origin)
      return respond(json({ item }, 200, env, origin), auth)
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'FoodLimit') return json({ error: 'Too many food lookups. Wait a bit and try again.' }, 429, env, origin)
    if (url.pathname === '/v1/food/barcode') return json({ error: 'The barcode lookup failed. Type it again or search by name.' }, 502, env, origin)
    throw error
  }
  return json({ error: 'Not found' }, 404, env, origin)
}

async function usage(request: Request, env: Env, origin: string): Promise<Response> {
  if (!allowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const auth = await authorize(request, env)
  if (!auth) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  return respond(json(await budget(env, { op: 'usage' }), 200, env, origin), auth)
}

async function revoke(request: Request, env: Env, origin: string): Promise<Response> {
  if (!cookieWriteAllowed(env, request)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const auth = await authorize(request, env)
  if (!auth) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const rotated = await budget(env, { op: 'rotate' })
  return json(rotated, 200, env, origin, { 'set-cookie': clearSessionCookie() })
}

interface SessionAuth {
  id: string
  setCookie?: string
}

async function authorize(request: Request, env: Env): Promise<SessionAuth | null> {
  const header = request.headers.get('Authorization') ?? ''
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : ''
  const current = ((await budget(env, { op: 'epoch' })) as { epoch?: number }).epoch ?? 0
  if (bearer && await verifyToken(env.TOKEN_SECRET, bearer) && tokenEpoch(bearer) === current) {
    return { id: bearer.slice(-16) }
  }
  const cookie = readCookie(request.headers.get('cookie') ?? '', GATE_COOKIE)
  if (!cookie) return null
  const payload = await verifyGate(env.TOKEN_SECRET, cookie)
  if (!payload || payload.exp <= Date.now() || payload.epoch !== current) return null
  const setCookie = payload.exp - Date.now() < SESSION_MS / 2
    ? sessionCookie(await signGate(env.TOKEN_SECRET, Date.now() + SESSION_MS, current))
    : undefined
  return { id: cookie.slice(-16), setCookie }
}

/** SameSite=Strict plus the origin check. A cross-site POST cannot use the session cookie. */
function cookieWriteAllowed(env: Env, request: Request): boolean {
  if (!allowed(env, request)) return false
  return request.headers.get('Sec-Fetch-Site') !== 'cross-site'
}

const memoryBudget = new Map<string, unknown>()
let memoryChain: Promise<unknown> = Promise.resolve()

async function budget(env: Env, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (env.REQUIRE_BUDGET === '1' && !env.HOUSEHOLD) return { ok: false, error: 'The spending budget is not configured.' }
  if (env.HOUSEHOLD) {
    const id = env.HOUSEHOLD.idFromName('household')
    const response = await env.HOUSEHOLD.get(id).fetch('https://budget.internal/', { method: 'POST', body: JSON.stringify(body) })
    return response.json() as Promise<Record<string, unknown>>
  }
  const run = memoryChain.then(() => runBudget({
    get: async (key) => memoryBudget.get(key) as never,
    put: async (key, value) => { memoryBudget.set(key, value) },
    delete: async (key) => memoryBudget.delete(key),
  }, body))
  memoryChain = run.then(() => undefined, () => undefined)
  return (await run).body as Record<string, unknown>
}

function allowed(env: Env, request: Request): boolean {
  const origin = request.headers.get('Origin') ?? ''
  const url = new URL(request.url)
  if (!origin && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')) return true
  if (!env.ALLOWED_ORIGIN) return true
  const list = env.ALLOWED_ORIGIN.split(',').map((item) => item.trim()).filter(Boolean)
  if (origin) return list.includes(origin)
  // Same-origin GET omits Origin. A foreign Origin is still rejected above.
  if (request.headers.get('Sec-Fetch-Site') === 'same-origin') return true
  return list.includes(url.origin)
}

function cors(env: Env, origin: string): HeadersInit {
  const list = (env.ALLOWED_ORIGIN || '').split(',').map((item) => item.trim()).filter(Boolean)
  // A CORS header may hold one origin only. Echo the caller's origin when it is on the list.
  const allow = list.length === 0 ? (origin || '*') : list.includes(origin) ? origin : list[0]
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    ...(allow === '*' ? {} : { 'access-control-allow-credentials': 'true' }),
    vary: 'Origin',
  }
}

function respond(response: Response, auth: SessionAuth | null): Response {
  if (!auth?.setCookie) return response
  const headers = new Headers(response.headers)
  headers.append('set-cookie', auth.setCookie)
  return new Response(response.body, { status: response.status, headers })
}

interface Usage {
  inputTokens: number
  outputTokens: number
  estimatedUsd: number
}

function json(body: unknown, status: number, env: Env, origin: string, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors(env, origin), ...extra } })
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000
}
