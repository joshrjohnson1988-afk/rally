/**
 * One household budget. Reservations and auth counters live in this Durable Object
 * so concurrent captures cannot all pass a $10 check at once.
 */
const CAP_USD = 10
const MAX_FAILS_IP = 8
const MAX_FAILS_GLOBAL = 40

interface Store {
  get<T>(key: string): Promise<T | undefined>
  put(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<boolean>
}

export interface ReserveResult {
  ok: boolean
  id?: string
  error?: string
  remainingUsd?: number
}

export class HouseholdBudget {
  private readonly ctx: { storage: { transaction<T>(fn: (txn: Store) => Promise<T>): Promise<T> } }
  constructor(ctx: { storage: { transaction<T>(fn: (txn: Store) => Promise<T>): Promise<T> } }) {
    this.ctx = ctx
  }

  async fetch(request: Request): Promise<Response> {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>
    const result = await this.ctx.storage.transaction((txn) => runBudget(txn, body))
    return json(result.body, result.status)
  }
}

export async function runBudget(txn: Store, body: Record<string, unknown>): Promise<{ body: unknown; status: number }> {
  const op = String(body.op ?? '')
  if (op === 'reserve') return { body: await reserve(txn, Number(body.maxUsd) || 0), status: 200 }
  if (op === 'seed') {
    await txn.put('month', monthKey())
    await txn.put('spent', round(Number(body.spentUsd) || 0))
    await txn.put('reserved', 0)
    if (typeof body.captures === 'number') await txn.put('captures', body.captures)
    if (Array.isArray(body.recent)) await txn.put('recent', body.recent)
    return { body: { spentUsd: round(Number(body.spentUsd) || 0), capUsd: CAP_USD }, status: 200 }
  }
  if (op === 'reconcile') return { body: await reconcile(txn, String(body.id ?? ''), Number(body.actualUsd) || 0, String(body.category ?? ''), Number(body.tokens) || 0), status: 200 }
  if (op === 'release') return { body: await release(txn, String(body.id ?? '')), status: 200 }
  if (op === 'usage') return { body: await usage(txn), status: 200 }
  if (op === 'authCheck') return { body: await authCheck(txn, String(body.ip ?? '')), status: 200 }
  if (op === 'authFail') return { body: await authFail(txn, String(body.ip ?? '')), status: 200 }
  if (op === 'authOk') return { body: await authOk(txn, String(body.ip ?? '')), status: 200 }
  if (op === 'epoch') return { body: { epoch: await epochOf(txn) }, status: 200 }
  if (op === 'rotate') return { body: await rotate(txn), status: 200 }
  return { body: { error: 'Unknown budget op' }, status: 404 }
}

function monthKey(): string {
  return new Date().toISOString().slice(0, 7)
}

async function roll(txn: Store): Promise<void> {
  const month = await txn.get<string>('month')
  const current = monthKey()
  if (month === current) return
  await txn.put('month', current)
  await txn.put('spent', 0)
  await txn.put('reserved', 0)
  await txn.put('captures', 0)
  await txn.put('recent', [])
}

export async function reserve(txn: Store, maxUsd: number): Promise<ReserveResult> {
  await roll(txn)
  const amount = round(Math.max(0, maxUsd))
  const now = Date.now()
  const hour = await txn.get<{ count: number; reset: number }>('hour') ?? { count: 0, reset: 0 }
  if (now > hour.reset) {
    hour.count = 0
    hour.reset = now + 60 * 60 * 1000
  }
  if (hour.count >= 30) return { ok: false, error: 'Too many capture requests this hour. Manual logging still works.' }
  hour.count += 1
  await txn.put('hour', hour)
  const spent = await txn.get<number>('spent') ?? 0
  const reserved = await txn.get<number>('reserved') ?? 0
  if (spent + reserved + amount > CAP_USD + 0.0000001) {
    return { ok: false, error: `Monthly AI cap of $${CAP_USD.toFixed(0)} is reached. Manual logging still works.`, remainingUsd: round(Math.max(0, CAP_USD - spent - reserved)) }
  }
  const id = crypto.randomUUID()
  await txn.put('reserved', round(reserved + amount))
  await txn.put(`hold:${id}`, amount)
  return { ok: true, id, remainingUsd: round(CAP_USD - spent - reserved - amount) }
}

const USAGE_CATEGORIES = new Set(['photo', 'text', 'voice', 'barcode'])

export interface UsageEvent {
  at: string
  usd: number
  tokens: number
  category: 'photo' | 'text' | 'voice' | 'barcode'
}

/** Drop anything that is not a category. Old rows stored the first characters of what the person typed. */
export function sanitizeUsageEvent(row: unknown): UsageEvent {
  const record = row && typeof row === 'object' ? row as { at?: unknown; usd?: unknown; tokens?: unknown; category?: unknown; note?: unknown } : {}
  const rawCategory = typeof record.category === 'string' ? record.category : typeof record.note === 'string' ? record.note : ''
  const category = USAGE_CATEGORIES.has(rawCategory) ? rawCategory as UsageEvent['category'] : 'text'
  return {
    at: typeof record.at === 'string' ? record.at : '',
    usd: typeof record.usd === 'number' ? round(record.usd) : 0,
    tokens: typeof record.tokens === 'number' ? Math.max(0, Math.round(record.tokens)) : 0,
    category,
  }
}

export async function reconcile(txn: Store, id: string, actualUsd: number, category: string, tokens = 0): Promise<{ ok: boolean }> {
  await roll(txn)
  const held = await txn.get<number>(`hold:${id}`)
  if (held == null) return { ok: false }
  const reserved = await txn.get<number>('reserved') ?? 0
  const spent = await txn.get<number>('spent') ?? 0
  const actual = round(Math.max(0, Math.min(actualUsd, held)))
  await txn.put('reserved', round(Math.max(0, reserved - held)))
  await txn.put('spent', round(spent + actual))
  await txn.put('captures', (await txn.get<number>('captures') ?? 0) + 1)
  const recent = (await txn.get<unknown[]>('recent') ?? []).map(sanitizeUsageEvent)
  recent.unshift(sanitizeUsageEvent({ at: new Date().toISOString(), usd: actual, tokens, category }))
  await txn.put('recent', recent.slice(0, 12))
  await txn.delete(`hold:${id}`)
  return { ok: true }
}

export async function release(txn: Store, id: string): Promise<{ ok: boolean }> {
  const held = await txn.get<number>(`hold:${id}`)
  if (held == null) return { ok: false }
  const reserved = await txn.get<number>('reserved') ?? 0
  await txn.put('reserved', round(Math.max(0, reserved - held)))
  await txn.delete(`hold:${id}`)
  return { ok: true }
}

export async function usage(txn: Store): Promise<Record<string, unknown>> {
  await roll(txn)
  const spent = await txn.get<number>('spent') ?? 0
  const reserved = await txn.get<number>('reserved') ?? 0
  return {
    estimate: true,
    spentUsd: round(spent),
    reservedUsd: round(reserved),
    capUsd: CAP_USD,
    remainingUsd: round(Math.max(0, CAP_USD - spent - reserved)),
    captures: await txn.get<number>('captures') ?? 0,
    recent: await sanitizedRecent(txn),
  }
}

async function sanitizedRecent(txn: Store): Promise<UsageEvent[]> {
  const stored = await txn.get<unknown[]>('recent') ?? []
  const recent = stored.map(sanitizeUsageEvent)
  const changed = JSON.stringify(stored) !== JSON.stringify(recent)
  if (changed) await txn.put('recent', recent)
  return recent
}

async function authCheck(txn: Store, ip: string): Promise<{ ok: boolean; error?: string }> {
  const now = Date.now()
  const global = await txn.get<{ count: number; until: number }>('auth:global')
  const local = await txn.get<{ count: number; until: number }>(`auth:${ip}`)
  if ((global && global.until > now) || (local && local.until > now)) {
    return { ok: false, error: 'Too many passphrase attempts. Wait a minute and try again.' }
  }
  return { ok: true }
}

async function authFail(txn: Store, ip: string): Promise<{ ok: false }> {
  const now = Date.now()
  const bump = async (key: string, limit: number) => {
    const current = await txn.get<{ count: number; until: number }>(key) ?? { count: 0, until: 0 }
    if (current.until > now) return
    const count = current.count + 1
    await txn.put(key, { count, until: count >= limit ? now + Math.min(15, count) * 60_000 : 0 })
  }
  await bump(`auth:${ip}`, MAX_FAILS_IP)
  await bump('auth:global', MAX_FAILS_GLOBAL)
  return { ok: false }
}

async function authOk(txn: Store, ip: string): Promise<{ ok: true }> {
  await txn.delete(`auth:${ip}`)
  return { ok: true }
}

async function epochOf(txn: Store): Promise<number> {
  return await txn.get<number>('epoch') ?? 0
}

async function rotate(txn: Store): Promise<{ epoch: number }> {
  const next = (await epochOf(txn)) + 1
  await txn.put('epoch', next)
  return { epoch: next }
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}
