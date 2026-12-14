import {
  billedOutputTokens,
  calorieGaps,
  DEFAULT_GEMINI_MODEL,
  estimateCostUsd,
  MONTHLY_CAP_USD,
  signToken,
  spendAllows,
  validateCapture,
  verifyToken,
} from '../../src/capture/protocol.ts'
import type { CaptureResult } from '../../src/capture/protocol.ts'
import { generateCapture, ProviderError } from './provider.ts'

export interface Env {
  GEMINI_API_KEY?: string
  TOKEN_SECRET: string
  ACCESS_PASSPHRASE: string
  ALLOWED_ORIGIN?: string
  GEMINI_MODEL?: string
  /** Set to "1" only in local wrangler dev. Production must leave this unset. */
  E2E_SPEND_SEED?: string
  CAPTURE_KV?: KVNamespace
}

interface KVNamespace {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

const memory = new Map<string, { count: number; reset: number; spent: number }>()

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? ''
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env, origin) })
    const url = new URL(request.url)
    try {
      if (url.pathname === '/v1/session' && request.method === 'POST') return await session(request, env, origin)
      if (url.pathname === '/v1/analyze' && request.method === 'POST') return await analyze(request, env, origin)
      if (url.pathname === '/v1/usage' && request.method === 'GET') return await usage(request, env, origin)
      if (url.pathname === '/v1/test/seed-spend' && request.method === 'POST') return await seedSpend(request, env, origin)
      return json({ error: 'Not found' }, 404, env, origin)
    } catch (error) {
      console.error('capture_error', error instanceof Error ? error.name : 'error')
      return json({ error: 'The capture service failed. Nothing was saved.' }, 500, env, origin)
    }
  },
}

async function session(request: Request, env: Env, origin: string): Promise<Response> {
  if (!allowed(env, origin, request.url)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const body = await request.json().catch(() => null) as { passphrase?: string } | null
  if (!body?.passphrase || body.passphrase !== env.ACCESS_PASSPHRASE) return json({ error: 'Passphrase was not accepted.' }, 401, env, origin)
  const token = await signToken(env.TOKEN_SECRET, Date.now() + 12 * 60 * 60 * 1000)
  return json({ token, expiresInSeconds: 12 * 60 * 60 }, 200, env, origin)
}

async function analyze(request: Request, env: Env, origin: string): Promise<Response> {
  if (!allowed(env, origin, request.url)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const device = await authorize(request, env)
  if (!device) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const body = await request.json().catch(() => null) as { text?: string; imageBase64?: string; mime?: string; today?: string } | null
  if (!body || (!body.text && !body.imageBase64)) return json({ error: 'Send a photo or some text.' }, 400, env, origin)
  if (body.imageBase64 && body.imageBase64.length > 2_200_000) return json({ error: 'That image is too large. It should be compressed first.' }, 413, env, origin)
  if (body.mime && body.mime !== 'image/jpeg' && body.mime !== 'image/png' && body.mime !== 'image/webp') {
    return json({ error: 'Images must be jpeg, png, or webp.' }, 400, env, origin)
  }
  // The app and live e2e send the device's local YYYY-MM-DD. This fallback is UTC, so a caller that omits today can be a day off near midnight UTC.
  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10)
  const first = await modelCall(env, device, origin, { ...body, today })
  if (!first.ok) return first.response
  const gaps = calorieGaps(first.value)
  if (!gaps.length) return json({ result: first.value, usage: first.usage }, 200, env, origin)
  const second = await modelCall(env, device, origin, { ...body, today, extra: gaps.join(' ') })
  if (!second.ok) return json({ result: first.value, usage: first.usage }, 200, env, origin)
  const better = completeness(second.value) >= completeness(first.value) ? second : first
  const usage = {
    inputTokens: first.usage.inputTokens + second.usage.inputTokens,
    outputTokens: first.usage.outputTokens + second.usage.outputTokens,
    estimatedUsd: round(first.usage.estimatedUsd + second.usage.estimatedUsd),
  }
  return json({ result: better.value, usage }, 200, env, origin)
}

async function modelCall(
  env: Env,
  device: string,
  origin: string,
  input: { text?: string; imageBase64?: string; mime?: string; today?: string; extra?: string },
): Promise<{ ok: true; value: CaptureResult; usage: Usage } | { ok: false; response: Response }> {
  const gate = await takeSlot(env, device)
  if (!gate.ok) return { ok: false, response: json({ error: gate.error }, 429, env, origin) }
  let generated
  try {
    generated = await generateCapture(env, input)
  } catch (error) {
    if (error instanceof ProviderError) return { ok: false, response: providerResponse(error, env, origin) }
    throw error
  }
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
  const inputTokens = generated.inputTokens > 0 ? generated.inputTokens : 1200
  const outputTokens = billedOutputTokens(generated.outputTokens, generated.thoughtTokens) || 400
  const estimatedUsd = estimateCostUsd(inputTokens, outputTokens, model)
  await addSpend(env, device, estimatedUsd)
  const usage = { inputTokens, outputTokens, estimatedUsd }
  let parsed: unknown
  try { parsed = JSON.parse(generated.text) } catch {
    return { ok: false, response: json({ error: 'The model returned invalid JSON. Try again.' }, 502, env, origin) }
  }
  const validated = validateCapture(parsed)
  if (!validated.ok) return { ok: false, response: json({ error: validated.error }, 502, env, origin) }
  return { ok: true, value: validated.value, usage }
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
  if (!allowed(env, origin, request.url)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const device = await authorize(request, env)
  if (!device) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const body = await request.json().catch(() => null) as { spentUsd?: number } | null
  const bucket = await readBucket(env, device)
  bucket.spent = typeof body?.spentUsd === 'number' ? body.spentUsd : MONTHLY_CAP_USD
  await writeBucket(env, device, bucket)
  return json({ spentUsd: round(bucket.spent), capUsd: MONTHLY_CAP_USD }, 200, env, origin)
}

async function usage(request: Request, env: Env, origin: string): Promise<Response> {
  if (!allowed(env, origin, request.url)) return json({ error: 'Origin is not allowed.' }, 403, env, origin)
  const device = await authorize(request, env)
  if (!device) return json({ error: 'Sign in with the household passphrase first.' }, 401, env, origin)
  const bucket = await readBucket(env, device)
  return json({ spentUsd: round(bucket.spent), capUsd: MONTHLY_CAP_USD }, 200, env, origin)
}

async function authorize(request: Request, env: Env): Promise<string | null> {
  const header = request.headers.get('Authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token || !(await verifyToken(env.TOKEN_SECRET, token))) return null
  return token.slice(-16)
}

async function takeSlot(env: Env, device: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const bucket = await readBucket(env, device)
  const now = Date.now()
  if (now > bucket.reset) {
    bucket.count = 0
    bucket.reset = now + 60 * 60 * 1000
  }
  if (bucket.count >= 30) return { ok: false, error: 'Too many capture requests this hour. Manual logging still works.' }
  const next = estimateCostUsd(1500, 600, env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL)
  const allowedSpend = spendAllows(bucket.spent, next)
  if (!allowedSpend.ok) return allowedSpend
  bucket.count += 1
  await writeBucket(env, device, bucket)
  return { ok: true }
}

async function addSpend(env: Env, device: string, cost: number) {
  const bucket = await readBucket(env, device)
  bucket.spent = round(bucket.spent + cost)
  await writeBucket(env, device, bucket)
}

async function readBucket(env: Env, device: string): Promise<{ count: number; reset: number; spent: number }> {
  const key = `cap:${monthKey()}:${device}`
  const raw = env.CAPTURE_KV ? await env.CAPTURE_KV.get(key) : memory.get(key)
  if (!raw) return { count: 0, reset: Date.now() + 60 * 60 * 1000, spent: 0 }
  return typeof raw === 'string' ? JSON.parse(raw) as { count: number; reset: number; spent: number } : raw
}

async function writeBucket(env: Env, device: string, bucket: { count: number; reset: number; spent: number }) {
  const key = `cap:${monthKey()}:${device}`
  if (env.CAPTURE_KV) await env.CAPTURE_KV.put(key, JSON.stringify(bucket))
  else memory.set(key, bucket)
}

function monthKey(): string {
  return new Date().toISOString().slice(0, 7)
}

function allowed(env: Env, origin: string, requestUrl: string): boolean {
  const host = new URL(requestUrl).hostname
  if (!origin && (host === '127.0.0.1' || host === 'localhost')) return true
  if (!env.ALLOWED_ORIGIN) return true
  return env.ALLOWED_ORIGIN.split(',').map((item) => item.trim()).includes(origin)
}

function cors(env: Env, origin: string): HeadersInit {
  const list = (env.ALLOWED_ORIGIN || '').split(',').map((item) => item.trim()).filter(Boolean)
  // A CORS header may hold one origin only. Echo the caller's origin when it is on the list.
  const allow = list.length === 0 ? (origin || '*') : list.includes(origin) ? origin : list[0]
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    vary: 'Origin',
  }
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
