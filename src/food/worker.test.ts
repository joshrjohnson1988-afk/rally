import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import worker from '../../worker/src/index.ts'
import { oauthEncode, oauthSignature, resetFoodQuota, signatureBase, takeFoodQuota } from '../../worker/src/food.ts'
import { signToken } from '../capture/protocol.ts'

const env = {
  TOKEN_SECRET: 'secret',
  ACCESS_PASSPHRASE: 'household-pass',
  FDC_API_KEY: 'fdc-test',
  FATSECRET_CONSUMER_KEY: 'consumer',
  FATSECRET_CONSUMER_SECRET: 'shared-secret',
}

describe('fatsecret oauth 1.0', () => {
  it('builds the documented signature base string', () => {
    const base = signatureBase('POST', 'https://platform.fatsecret.com/rest/server.api', {
      oauth_consumer_key: 'demo',
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: '12345678',
      oauth_nonce: 'abc',
      oauth_version: '1.0',
      a: 'foo',
      z: 'bar',
    })
    expect(base).toBe('POST&https%3A%2F%2Fplatform.fatsecret.com%2Frest%2Fserver.api&a%3Dfoo%26oauth_consumer_key%3Ddemo%26oauth_nonce%3Dabc%26oauth_signature_method%3DHMAC-SHA1%26oauth_timestamp%3D12345678%26oauth_version%3D1.0%26z%3Dbar')
    expect(oauthEncode("HMAC-SHA1")).toBe('HMAC-SHA1')
  })

  it('signs with HMAC-SHA1 and an empty token secret', async () => {
    const base = 'POST&https%3A%2F%2Fplatform.fatsecret.com%2Frest%2Fserver.api&oauth_consumer_key%3Ddemo'
    const expected = createHmac('sha1', 'shared-secret&').update(base).digest('base64')
    expect(await oauthSignature(base, 'shared-secret', '')).toBe(expected)
  })
})

describe('food search worker', () => {
  it('merges mocked USDA and FatSecret rows and skips a missing key', async () => {
    resetFoodQuota()
    const token = await signToken(env.TOKEN_SECRET, Date.now() + 60_000, 0)
    const original = globalThis.fetch
    const urls: string[] = []
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      urls.push(url)
      if (url.includes('nal.usda.gov')) {
        return new Response(JSON.stringify({
          foods: [{ fdcId: 1, description: 'Banana', dataType: 'SR Legacy', foodNutrients: [{ nutrientId: 1008, value: 89 }] }],
        }))
      }
      const sent = String(init?.body ?? '')
      expect(url).toBe('https://platform.fatsecret.com/rest/server.api')
      expect(sent).toContain('oauth_signature=')
      expect(sent).toContain('method=foods.search.v3')
      expect(sent).not.toContain('oauth.fatsecret.com')
      return new Response(JSON.stringify({
        foods: { food: { food_id: '42', food_name: 'Big Mac', food_type: 'Brand', brand_name: "McDonald's", food_description: 'Per 1 item - Calories: 590kcal | Fat: 34.00g | Carbs: 46.00g | Protein: 25.00g' } },
      }))
    }
    try {
      const response = await worker.fetch(new Request('https://capture.test/v1/food/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: 'mac' }),
      }), env)
      expect(response.status).toBe(200)
      const body = await response.json() as { groups: { name: string; items: { source: string; name: string }[] }[]; unavailable: string[] }
      expect(body.unavailable).toEqual([])
      expect(body.groups.map((group) => group.name)).toEqual(["McDonald's", 'Foods'])
      expect(urls.some((url) => url.includes('oauth.fatsecret.com'))).toBe(false)
      expect(urls.some((url) => url.includes('generativelanguage.googleapis.com'))).toBe(false)

      const skipped = await worker.fetch(new Request('https://capture.test/v1/food/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: 'oats' }),
      }), { TOKEN_SECRET: env.TOKEN_SECRET })
      const missing = await skipped.json() as { groups: unknown[]; unavailable: string[] }
      expect(missing.groups).toEqual([])
      expect(missing.unavailable).toEqual(['usda', 'fatsecret'])
    } finally {
      globalThis.fetch = original
      resetFoodQuota()
    }
  })

  it('sends the Open Food Facts user agent and limits a session', async () => {
    resetFoodQuota()
    const token = await signToken(env.TOKEN_SECRET, Date.now() + 60_000, 0)
    const original = globalThis.fetch
    globalThis.fetch = async (_input, init) => {
      expect(new Headers(init?.headers).get('user-agent')).toMatch(/^Rally\/1\.0/)
      return new Response(JSON.stringify({ product: { product_name: 'Oats', nutriments: { 'energy-kcal_100g': 379 } } }))
    }
    try {
      const response = await worker.fetch(new Request('https://capture.test/v1/food/barcode', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: '12345678' }),
      }), env)
      expect(response.status).toBe(200)
      const body = await response.json() as { item: { source: string; glutenFree?: boolean } }
      expect(body.item.source).toBe('open-food-facts')
      expect(body.item.glutenFree).toBeUndefined()
    } finally {
      globalThis.fetch = original
      resetFoodQuota()
    }
    const session = 'session-a'
    for (let i = 0; i < 40; i += 1) expect(takeFoodQuota(session, 'search', 1_000)).toBe(true)
    expect(takeFoodQuota(session, 'search', 1_000)).toBe(false)
    expect(takeFoodQuota('session-b', 'search', 1_000)).toBe(true)
    resetFoodQuota()
  })

  it('falls back to foods.search when v3 returns a 200 permission error', async () => {
    resetFoodQuota()
    const token = await signToken(env.TOKEN_SECRET, Date.now() + 60_000, 0)
    const original = globalThis.fetch
    const methods: string[] = []
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.includes('nal.usda.gov')) return new Response(JSON.stringify({ foods: [] }))
      const sent = new URLSearchParams(String(init?.body ?? ''))
      methods.push(sent.get('method') ?? '')
      if (sent.get('method') === 'foods.search.v3') {
        return new Response(JSON.stringify({ error: { code: 12, message: 'Insufficient permission to access this method' } }), { status: 200 })
      }
      return new Response(JSON.stringify({
        foods: {
          page_number: '0',
          max_results: '12',
          food: [{ food_id: '99', food_name: 'Honey Butter Chicken Biscuit', food_type: 'Brand', brand_name: 'Whataburger', food_description: 'Per 1 biscuit - Calories: 500kcal | Fat: 28.00g | Carbs: 48.00g | Protein: 16.00g' }],
        },
      }))
    }
    try {
      const response = await worker.fetch(new Request('https://capture.test/v1/food/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: 'whataburger' }),
      }), env)
      const body = await response.json() as { groups: { name: string; items: { name: string; servings: { label: string }[] }[] }[]; unavailable: string[] }
      expect(methods).toEqual(['foods.search.v3', 'foods.search'])
      expect(body.unavailable).toEqual([])
      expect(body.groups[0]?.name).toBe('Whataburger')
      expect(body.groups[0]?.items[0]?.servings[0]?.label).toBe('1 biscuit')
    } finally {
      globalThis.fetch = original
      resetFoodQuota()
    }
  })

  it('skips foods.search.v3 after error 10 until the tier decision expires', async () => {
    resetFoodQuota()
    const token = await signToken(env.TOKEN_SECRET, Date.now() + 60_000, 0)
    const original = globalThis.fetch
    const methods: string[] = []
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.includes('nal.usda.gov')) return new Response(JSON.stringify({ foods: [] }))
      const sent = new URLSearchParams(String(init?.body ?? ''))
      const method = sent.get('method') ?? ''
      methods.push(method)
      if (method === 'foods.search.v3') {
        return new Response(JSON.stringify({ error: { code: 10, message: 'Invalid method' } }), { status: 200 })
      }
      return new Response(JSON.stringify({
        foods: { food: [{ food_id: '1', food_name: 'Big Mac', food_type: 'Brand', brand_name: "McDonald's", food_description: 'Per 1 sandwich - Calories: 590kcal | Fat: 34.00g | Carbs: 46.00g | Protein: 25.00g' }] },
      }))
    }
    const search = () => worker.fetch(new Request('https://capture.test/v1/food/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ query: 'big mac' }),
    }), env)
    try {
      await search()
      expect(methods).toEqual(['foods.search.v3', 'foods.search'])
      methods.length = 0
      await search()
      expect(methods).toEqual(['foods.search'])
    } finally {
      globalThis.fetch = original
      resetFoodQuota()
    }
  })
})
