import { fatSecretErrorCode, groupFoods, parseFatSecretFood, parseFatSecretSearch, parseOpenFoodFacts, parseUsdaFood, parseUsdaSearch } from '../../src/food/model.ts'
import type { FoodHit, FoodSearchPayload, FoodSource } from '../../src/food/model.ts'

export interface FoodEnv {
  FDC_API_KEY?: string
  FATSECRET_CONSUMER_KEY?: string
  FATSECRET_CONSUMER_SECRET?: string
}

const REST_URL = 'https://platform.fatsecret.com/rest/server.api'
const OFF_AGENT = 'Rally/1.0 (food search; +https://rally-staging.joshrjohnson.workers.dev)'
const HOUR_MS = 60 * 60 * 1000
const LIMITS = { search: 40, barcode: 20, item: 60 } as const

const quota = new Map<string, number[]>()
const BASIC_TIER_MS = 60 * 60 * 1000
let basicTierUntil = 0

export function resetFoodQuota(): void {
  quota.clear()
  basicTierUntil = 0
}

function basicTier(now = Date.now()): boolean {
  return now < basicTierUntil
}

function rememberBasicTier(code: number, now = Date.now()): void {
  if (code === 10 || code === 12 || code === 14) basicTierUntil = now + BASIC_TIER_MS
}

/** Per session, not the Gemini budget. */
export function takeFoodQuota(session: string, kind: keyof typeof LIMITS, now = Date.now()): boolean {
  const key = `${session}:${kind}`
  const recent = (quota.get(key) ?? []).filter((at) => now - at < HOUR_MS)
  if (recent.length >= LIMITS[kind]) {
    quota.set(key, recent)
    return false
  }
  recent.push(now)
  quota.set(key, recent)
  return true
}

/** RFC 3986 encoding used by OAuth 1.0. */
export function oauthEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

export function signatureBase(method: string, url: string, params: Record<string, string>): string {
  const normalized = Object.keys(params).sort().map((key) => `${oauthEncode(key)}=${oauthEncode(params[key])}`).join('&')
  return `${method.toUpperCase()}&${oauthEncode(url)}&${oauthEncode(normalized)}`
}

export async function oauthSignature(base: string, consumerSecret: string, tokenSecret = ''): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`${oauthEncode(consumerSecret)}&${oauthEncode(tokenSecret)}`),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  )
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(base)))
  let binary = ''
  for (const byte of signed) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function signedFatSecret(env: FoodEnv, fields: Record<string, string>, fetchImpl: typeof fetch, now = Date.now(), nonce = crypto.randomUUID().replace(/-/g, '')): Promise<unknown> {
  const params: Record<string, string> = {
    ...fields,
    oauth_consumer_key: env.FATSECRET_CONSUMER_KEY ?? '',
    oauth_nonce: nonce,
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(now / 1000)),
    oauth_version: '1.0',
  }
  const base = signatureBase('POST', REST_URL, params)
  params.oauth_signature = await oauthSignature(base, env.FATSECRET_CONSUMER_SECRET ?? '')
  const body = new URLSearchParams(params)
  const response = await fetchImpl(REST_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!response.ok) throw fatSecretFailure(0)
  const payload = await response.json()
  const code = fatSecretErrorCode(payload)
  if (code != null) throw fatSecretFailure(code)
  return payload
}

function fatSecretFailure(code: number): Error {
  const error = new Error('fatsecret')
  error.name = 'FatSecretError'
  ;(error as Error & { code: number }).code = code
  return error
}

function fatSecretCode(error: unknown): number | undefined {
  return error instanceof Error && error.name === 'FatSecretError' ? (error as Error & { code?: number }).code : undefined
}

async function fatSecretWithFallback(
  env: FoodEnv,
  newer: Record<string, string>,
  basic: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  if (basicTier()) return signedFatSecret(env, basic, fetchImpl)
  try {
    return await signedFatSecret(env, newer, fetchImpl)
  } catch (error) {
    const code = fatSecretCode(error)
    if (code == null) throw error
    rememberBasicTier(code)
    console.error('fatsecret_fallback', newer.method, code)
    return signedFatSecret(env, basic, fetchImpl)
  }
}

async function usdaSearch(key: string, query: string, fetchImpl: typeof fetch): Promise<FoodHit[]> {
  const url = new URL('https://api.nal.usda.gov/fdc/v1/foods/search')
  url.searchParams.set('api_key', key)
  url.searchParams.set('query', query)
  url.searchParams.set('pageSize', '12')
  const response = await fetchImpl(url)
  if (!response.ok) throw new Error('usda')
  return parseUsdaSearch(await response.json())
}

async function usdaFood(key: string, id: string, fetchImpl: typeof fetch): Promise<FoodHit | null> {
  const url = new URL(`https://api.nal.usda.gov/fdc/v1/food/${encodeURIComponent(id)}`)
  url.searchParams.set('api_key', key)
  const response = await fetchImpl(url)
  if (!response.ok) throw new Error('usda')
  return parseUsdaFood(await response.json())
}

export async function searchFoods(env: FoodEnv, query: string, session: string, fetchImpl: typeof fetch = fetch): Promise<FoodSearchPayload> {
  if (!takeFoodQuota(session, 'search')) {
    const error = new Error('limit')
    error.name = 'FoodLimit'
    throw error
  }
  const unavailable: FoodSource[] = []
  const hits: FoodHit[] = []
  if (!env.FDC_API_KEY) unavailable.push('usda')
  else {
    try { hits.push(...await usdaSearch(env.FDC_API_KEY, query, fetchImpl)) }
    catch { unavailable.push('usda') }
  }
  if (!env.FATSECRET_CONSUMER_KEY || !env.FATSECRET_CONSUMER_SECRET) unavailable.push('fatsecret')
  else {
    try {
      const payload = await fatSecretWithFallback(env, {
        method: 'foods.search.v3',
        search_expression: query,
        max_results: '12',
        format: 'json',
      }, {
        method: 'foods.search',
        search_expression: query,
        page_number: '0',
        max_results: '12',
        format: 'json',
      }, fetchImpl)
      hits.push(...parseFatSecretSearch(payload))
    } catch (error) {
      console.error('fatsecret_unavailable', fatSecretCode(error) ?? 'error')
      unavailable.push('fatsecret')
    }
  }
  return { groups: groupFoods(hits, query), unavailable }
}

export async function foodItem(env: FoodEnv, source: string, id: string, session: string, fetchImpl: typeof fetch = fetch): Promise<{ item: FoodHit | null; unavailable: FoodSource[] }> {
  if (!takeFoodQuota(session, 'item')) {
    const error = new Error('limit')
    error.name = 'FoodLimit'
    throw error
  }
  if (source === 'usda') {
    if (!env.FDC_API_KEY) return { item: null, unavailable: ['usda'] }
    try { return { item: await usdaFood(env.FDC_API_KEY, id, fetchImpl), unavailable: [] } }
    catch { return { item: null, unavailable: ['usda'] } }
  }
  if (source === 'fatsecret') {
    if (!env.FATSECRET_CONSUMER_KEY || !env.FATSECRET_CONSUMER_SECRET) return { item: null, unavailable: ['fatsecret'] }
    try {
      const payload = await fatSecretWithFallback(env, {
        method: 'food.get.v4',
        food_id: id,
        format: 'json',
      }, {
        method: 'food.get.v2',
        food_id: id,
        format: 'json',
      }, fetchImpl)
      return { item: parseFatSecretFood(payload), unavailable: [] }
    } catch { return { item: null, unavailable: ['fatsecret'] } }
  }
  return { item: null, unavailable: [] }
}

export async function foodBarcode(code: string, session: string, fetchImpl: typeof fetch = fetch): Promise<FoodHit | null> {
  if (!takeFoodQuota(session, 'barcode')) {
    const error = new Error('limit')
    error.name = 'FoodLimit'
    throw error
  }
  const response = await fetchImpl(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`, {
    headers: { 'user-agent': OFF_AGENT, accept: 'application/json' },
  })
  if (!response.ok) throw new Error('open-food-facts')
  return parseOpenFoodFacts(await response.json(), code)
}
