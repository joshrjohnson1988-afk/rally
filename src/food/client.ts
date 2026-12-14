import { captureToken, captureUrl } from '../capture/client.ts'
import type { FoodHit, FoodSearchPayload, FoodSource } from './model.ts'

async function postFood<T>(path: string, body: Record<string, string>): Promise<T> {
  const base = captureUrl()
  if (!base) throw new Error('Add the capture worker URL in Settings first.')
  const token = captureToken()
  if (!token) throw new Error('Enter the household passphrase in Settings before searching foods.')
  let response: Response
  try {
    response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Food search needs internet. Recent foods on this phone still work.')
  }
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
