import { PASSPHRASE_PROMPT, captureUrl } from '../capture/client.ts'
import type { FoodHit, FoodSearchPayload, FoodSource } from './model.ts'

async function postFood<T>(path: string, body: Record<string, string>): Promise<T> {
  const base = captureUrl()
  if (!base) throw new Error('Add the capture worker URL in Settings first.')
  let response: Response
  try {
    response = await fetch(`${base}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Food search needs internet. Recent foods on this phone still work.')
  }
  if (response.status === 401) throw new Error(PASSPHRASE_PROMPT)
  const payload = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new Error(payload.error || 'Food search failed.')
  return payload
}

export function searchFoods(query: string): Promise<FoodSearchPayload> {
  return postFood('/v1/food/search', { query })
}

export function loadFoodItem(source: FoodSource, id: string): Promise<{ item: FoodHit | null; unavailable: FoodSource[] }> {
  return postFood('/v1/food/item', { source, id })
}

export function lookupBarcode(code: string): Promise<{ item: FoodHit }> {
  return postFood('/v1/food/barcode', { code })
}
