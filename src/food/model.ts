export type FoodSource = 'usda' | 'fatsecret' | 'open-food-facts' | 'ai-estimate'

export interface FoodServing {
  id: string
  label: string
  calories: number
  protein?: number
  carbs?: number
  fat?: number
}

export interface FoodHit {
  source: FoodSource
  externalId: string
  name: string
  brand: string
  /** True only when the source itself says the food is gluten-free. */
  glutenFree?: boolean
  servings: FoodServing[]
}

export interface FoodGroup {
  name: string
  kind: 'generic' | 'brand'
  items: FoodHit[]
}

export interface FoodSearchPayload {
  groups: FoodGroup[]
  unavailable: FoodSource[]
}

const SOURCE_LABEL: Record<FoodSource, string> = {
  usda: 'USDA',
  fatsecret: 'fatsecret',
  'open-food-facts': 'Open Food Facts',
  'ai-estimate': 'Estimate',
}

export function foodSourceLabel(source: FoodSource): string {
  return SOURCE_LABEL[source]
}

export function totalsForQuantity(serving: FoodServing, quantity: number): { calories: number; protein?: number; carbs?: number; fat?: number } {
  const count = quantity > 0 ? quantity : 1
  const scale = (value?: number) => value == null ? undefined : Math.round(value * count * 10) / 10
  return {
    calories: Math.round(serving.calories * count),
    protein: scale(serving.protein),
    carbs: scale(serving.carbs),
    fat: scale(serving.fat),
  }
}

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

function dedupeKey(hit: FoodHit): string {
  return `${norm(hit.brand)}|${norm(hit.name)}`
}

function hundredGrams(label: string): boolean {
  return /^100\s*g(rams)?$/i.test(label.trim())
}

/** A named serving (1 sandwich, 1 large, 1 bowl) stays ahead of a 100 g line. */
export function preferRealServings(servings: FoodServing[]): FoodServing[] {
  return [...servings].sort((a, b) => Number(hundredGrams(a.label)) - Number(hundredGrams(b.label)))
}

/** The serving the list and the detail sheet both treat as the default. */
export function defaultServing(servings: FoodServing[]): FoodServing | undefined {
  return preferRealServings(servings)[0]
}

export function isPer100g(label: string): boolean {
  return hundredGrams(label)
}

function servingScore(hit: FoodHit): number {
  const real = hit.servings.some((serving) => !hundredGrams(serving.label))
  return (real ? 100 : 0) + hit.servings.length
}

/** Keep one row per brand and name. Prefer a real serving over 100 g. */
export function dedupeFoods(hits: FoodHit[]): FoodHit[] {
  const byKey = new Map<string, FoodHit>()
  for (const hit of hits) {
    const key = dedupeKey(hit)
    const current = byKey.get(key)
    if (!current || servingScore(hit) > servingScore(current)) byKey.set(key, { ...hit, servings: preferRealServings(hit.servings) })
  }
  return [...byKey.values()]
}

/** 2 when a brand token equals a query token. 1 when the brand only contains a query word. */
function brandMatchRank(brand: string, query: string): number {
  const name = norm(brand).replace(/['’]/g, '')
  const needle = norm(query).replace(/['’]/g, '')
  if (!name || !needle || name === 'foods') return 0
  const queryWords = needle.split(' ').filter(Boolean)
  const brandWords = name.split(' ').filter(Boolean)
  if (queryWords.some((word) => word === name) || brandWords.some((word) => word.length >= 3 && queryWords.includes(word))) return 2
  if (needle.includes(name) || name.includes(needle)) return 1
  if (queryWords.some((word) => word.length >= 4 && name.includes(word))) return 1
  return 0
}

/** Name, brand, and serving quality. Source (USDA, fatsecret, Open Food Facts) is not a bonus. */
export function foodMatchScore(hit: FoodHit, query: string): number {
  const needle = norm(query).replace(/['’]/g, '')
  const name = norm(hit.name).replace(/['’]/g, '')
  if (!needle) return 0
  let score = name === needle ? 100 : 0
  const words = needle.split(' ').filter((word) => word.length > 2)
  const nameWords = name.split(/[^a-z0-9]+/).filter(Boolean)
  score += words.filter((word) => nameWords.some((part) => part === word || part.startsWith(word) || word.startsWith(part))).length * 15
  score += brandMatchRank(hit.brand, query) * 20
  if (hit.servings.some((serving) => !hundredGrams(serving.label))) score += 5
  return score
}

export function groupFoods(hits: FoodHit[], query = ''): FoodGroup[] {
  const groups = new Map<string, FoodGroup>()
  for (const hit of dedupeFoods(hits)) {
    const ordered = { ...hit, servings: preferRealServings(hit.servings) }
    const name = ordered.brand.trim() || 'Foods'
    const kind = ordered.brand.trim() ? 'brand' : 'generic'
    const group = groups.get(`${kind}|${norm(name)}`) ?? { name, kind, items: [] }
    group.items.push(ordered)
    groups.set(`${kind}|${norm(name)}`, group)
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => foodMatchScore(b, query) - foodMatchScore(a, query) || a.name.localeCompare(b.name))
  }
  return [...groups.values()].sort((a, b) => {
    if (query) {
      const aScore = Math.max(...a.items.map((item) => groupRank(item, query)))
      const bScore = Math.max(...b.items.map((item) => groupRank(item, query)))
      if (aScore !== bScore) return bScore - aScore
    }
    if (a.kind !== b.kind) return a.kind === 'generic' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

/** Group order ignores the +5 for a named serving, so "1 egg" does not outrank a generic egg. */
function groupRank(hit: FoodHit, query: string): number {
  const servingBonus = hit.servings.some((serving) => !hundredGrams(serving.label)) ? 5 : 0
  return foodMatchScore(hit, query) - servingBonus
}

function labeledServingAmount(label: string): number | null {
  const text = label.trim()
  const mixed = text.match(/^(\d+)\s+(\d+)\/(\d+)\b/)
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const fraction = text.match(/^(\d+)\/(\d+)\b/)
  if (fraction) {
    const den = Number(fraction[2])
    return den ? Number(fraction[1]) / den : null
  }
  const whole = text.match(/^(\d+(?:\.\d+)?)\b/)
  return whole ? Number(whole[1]) : null
}

/** The edit field counts the serving on the label. "1/8 cup" stored as 0.125 is one serving, not 0.125 of a cup. */
export function editorServingCount(quantity: number | undefined, servingLabel?: string): number {
  const count = quantity && quantity > 0 ? quantity : 1
  const labeled = servingLabel ? labeledServingAmount(servingLabel) : null
  if (labeled != null && Math.abs(labeled - count) < 0.02) return 1
  return count
}

/** The logged numbers are the total for the shown serving count. A new count scales that total once. */
export function rescaleLoggedQuantity(
  food: { calories: number; protein?: number; carbs?: number; fat?: number; quantity?: number; servingLabel?: string },
  nextQuantity: number,
): { calories: number; protein?: number; carbs?: number; fat?: number; quantity: number } {
  const current = editorServingCount(food.quantity, food.servingLabel)
  const next = nextQuantity > 0 ? nextQuantity : 1
  const per = (value?: number) => value == null ? undefined : value / current
  const scaled = totalsForQuantity({
    id: 'logged',
    label: food.servingLabel ?? '',
    calories: food.calories / current,
    protein: per(food.protein),
    carbs: per(food.carbs),
    fat: per(food.fat),
  }, next)
  return { ...scaled, quantity: next }
}

/** Search and detail can round the same serving two different ways. Keep the number the list showed when they are within 2 kcal. */
export function alignDetailServings(search: FoodServing[], detail: FoodServing[]): FoodServing[] {
  const listed = new Map(search.map((serving) => [norm(serving.label), totalsForQuantity(serving, 1).calories]))
  return detail.map((serving) => {
    const shown = listed.get(norm(serving.label))
    const detailCalories = totalsForQuantity(serving, 1).calories
    const calories = shown != null && Math.abs(shown - detailCalories) <= 2 ? shown : detailCalories
    return { ...serving, calories }
  })
}

/** FatSecret answers HTTP 200 with `{ error: { code } }` when a method needs Premier. */
export function fatSecretErrorCode(payload: unknown): number | null {
  const error = (payload as { error?: { code?: unknown } } | null)?.error
  if (!error) return null
  const code = typeof error.code === 'number' ? error.code : typeof error.code === 'string' ? Number(error.code) : NaN
  return Number.isFinite(code) ? code : 0
}

function num(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : undefined
}

function list<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

export function parseFatSecretDescription(description: string, foodId: string): FoodServing | null {
  const match = /Per\s+(.+?)\s+-\s+Calories:\s*([\d.]+)\s*kcal.*?Fat:\s*([\d.]+)\s*g.*?Carbs:\s*([\d.]+)\s*g.*?Protein:\s*([\d.]+)\s*g/i.exec(description)
  if (!match) return null
  const calories = num(match[2])
  if (calories == null) return null
  return {
    id: foodId,
    label: match[1].trim(),
    calories: Math.round(calories),
    fat: num(match[3]),
    carbs: num(match[4]),
    protein: num(match[5]),
  }
}

export function parseFatSecretSearch(payload: unknown): FoodHit[] {
  const root = payload as { foods?: { food?: unknown } }
  return list(root.foods?.food).flatMap((item) => {
    const food = item as { food_id?: unknown; food_name?: unknown; food_type?: unknown; brand_name?: unknown; food_description?: unknown }
    const id = String(food.food_id ?? '')
    const name = String(food.food_name ?? '').trim()
    const serving = parseFatSecretDescription(String(food.food_description ?? ''), id)
    if (!id || !name || !serving) return []
    const brand = food.food_type === 'Brand' ? String(food.brand_name ?? '').trim() : ''
    return [{ source: 'fatsecret' as const, externalId: id, name, brand, servings: [serving] }]
  })
}

export function parseFatSecretFood(payload: unknown): FoodHit | null {
  const food = (payload as { food?: { food_id?: unknown; food_name?: unknown; food_type?: unknown; brand_name?: unknown; servings?: { serving?: unknown } } }).food
  if (!food) return null
  const id = String(food.food_id ?? '')
  const name = String(food.food_name ?? '').trim()
  const servings = list(food.servings?.serving).flatMap((item) => {
    const serving = item as { serving_id?: unknown; serving_description?: unknown; calories?: unknown; protein?: unknown; carbohydrate?: unknown; fat?: unknown }
    const calories = num(serving.calories)
    const servingId = String(serving.serving_id ?? '')
    if (!servingId || calories == null) return []
    return [{
      id: servingId,
      label: String(serving.serving_description ?? '1 serving'),
      calories: Math.round(calories),
      protein: num(serving.protein),
      carbs: num(serving.carbohydrate),
      fat: num(serving.fat),
    }]
  })
  if (!id || !name || !servings.length) return null
  const brand = food.food_type === 'Brand' ? String(food.brand_name ?? '').trim() : ''
  return { source: 'fatsecret', externalId: id, name, brand, servings }
}

interface UsdaNutrient {
  nutrientId?: number
  nutrientName?: string
  nutrientNumber?: string | number
  number?: string | number
  value?: number
  amount?: number
  nutrient?: { id?: number; name?: string; number?: string | number }
}

function nutrientNumber(item: UsdaNutrient): string {
  return String(item.nutrientNumber ?? item.number ?? item.nutrient?.number ?? '')
}

/** Prefer a positive amount. Nutrient id 1003 and nutrient number 203 are both protein. */
function usdaAmount(nutrients: UsdaNutrient[], ids: number[], numbers: string[] = []): number | undefined {
  const matches = nutrients.filter((item) => {
    const id = item.nutrientId ?? item.nutrient?.id
    const number = nutrientNumber(item)
    return (id != null && ids.includes(id)) || (number !== '' && numbers.includes(number))
  })
  for (const found of matches) {
    const value = num(found.value ?? found.amount)
    if (value != null && value > 0) return value
  }
  for (const found of matches) {
    const value = num(found.value ?? found.amount)
    if (value != null) return value
  }
  return undefined
}

function usdaServing(nutrients: UsdaNutrient[], label: string, id: string, grams?: number): FoodServing | null {
  const per100 = grams != null && grams > 0 ? grams / 100 : 1
  const calories = usdaAmount(nutrients, [1008, 2047, 2048], ['208'])
  if (calories == null) return null
  const scale = (value?: number) => value == null ? undefined : Math.round(value * per100 * 10) / 10
  return {
    id,
    label,
    calories: Math.round(calories * per100),
    protein: scale(usdaAmount(nutrients, [1003], ['203'])),
    carbs: scale(usdaAmount(nutrients, [1005], ['205'])),
    fat: scale(usdaAmount(nutrients, [1004], ['204'])),
  }
}

const PROTEIN_FREE_NAME = /oil|soda|water|coffee|tea|sugar|syrup|vinegar|butter|ghee|salt/

/** When one USDA row has protein and another generic row is 0, keep the row that has protein. */
export function dropProteinlessWhenAnotherExists(hits: FoodHit[]): FoodHit[] {
  const useful = hits.some((hit) => hit.servings.some((serving) => (serving.protein ?? 0) > 0))
  if (!useful) return hits
  return hits.filter((hit) => {
    if (PROTEIN_FREE_NAME.test(hit.name.toLowerCase())) return true
    if (hit.servings.some((serving) => (serving.protein ?? 0) > 0)) return true
    return !hit.servings.some((serving) => serving.calories > 0)
  })
}

export function parseUsdaSearch(payload: unknown): FoodHit[] {
  const foods = (payload as { foods?: unknown[] }).foods ?? []
  const hits = foods.flatMap((item) => {
    const food = item as {
      fdcId?: number
      description?: string
      dataType?: string
      brandOwner?: string
      brandName?: string
      householdServingFullText?: string
      servingSize?: number
      servingSizeUnit?: string
      foodNutrients?: UsdaNutrient[]
    }
    const id = food.fdcId ? String(food.fdcId) : ''
    const name = food.description?.trim() ?? ''
    const branded = food.dataType === 'Branded'
    const label = food.householdServingFullText
      || (food.servingSize ? `${food.servingSize} ${food.servingSizeUnit || 'g'}` : '100 g')
    const grams = branded ? undefined : (food.servingSize && food.servingSize !== 100 ? food.servingSize : undefined)
    const serving = usdaServing(food.foodNutrients ?? [], label, id, branded ? undefined : grams ?? (label === '100 g' ? 100 : undefined))
    if (!id || !name || !serving) return []
    const brand = branded ? (food.brandOwner || food.brandName || '').trim() : ''
    return [{ source: 'usda' as const, externalId: id, name, brand, servings: [serving] }]
  })
  return dropProteinlessWhenAnotherExists(hits)
}

export function parseUsdaFood(payload: unknown): FoodHit | null {
  const food = payload as {
    fdcId?: number
    description?: string
    dataType?: string
    brandOwner?: string
    brandName?: string
    foodNutrients?: UsdaNutrient[]
    foodPortions?: { id?: number; gramWeight?: number; portionDescription?: string; modifier?: string; amount?: number }[]
    householdServingFullText?: string
    servingSize?: number
    servingSizeUnit?: string
    labelNutrients?: { calories?: { value?: number }; protein?: { value?: number }; carbohydrates?: { value?: number }; fat?: { value?: number } }
  }
  const id = food.fdcId ? String(food.fdcId) : ''
  const name = food.description?.trim() ?? ''
  if (!id || !name) return null
  const branded = food.dataType === 'Branded'
  const brand = branded ? (food.brandOwner || food.brandName || '').trim() : ''
  if (branded && food.labelNutrients?.calories?.value != null) {
    return {
      source: 'usda',
      externalId: id,
      name,
      brand,
      servings: [{
        id,
        label: food.householdServingFullText || (food.servingSize ? `${food.servingSize} ${food.servingSizeUnit || 'g'}` : '1 serving'),
        calories: food.labelNutrients.calories.value,
        protein: food.labelNutrients.protein?.value,
        carbs: food.labelNutrients.carbohydrates?.value,
        fat: food.labelNutrients.fat?.value,
      }],
    }
  }
  const portions = food.foodPortions ?? []
  const servings = portions.flatMap((portion) => {
    const grams = portion.gramWeight
    const label = [portion.amount, portion.modifier, portion.portionDescription].filter(Boolean).join(' ').trim() || (grams ? `${grams} g` : '')
    const serving = usdaServing(food.foodNutrients ?? [], label || '100 g', String(portion.id ?? id), grams ?? 100)
    return serving ? [serving] : []
  })
  const fallback = usdaServing(food.foodNutrients ?? [], '100 g', id, 100)
  const chosen = servings.length ? servings : (fallback ? [fallback] : [])
  if (!chosen.length) return null
  return { source: 'usda', externalId: id, name, brand, servings: preferRealServings(chosen) }
}

export function parseOpenFoodFacts(payload: unknown, code: string): FoodHit | null {
  const product = (payload as { product?: { product_name?: string; brands?: string; serving_size?: string; labels_tags?: string[]; nutriments?: Record<string, number> } }).product
  if (!product?.product_name) return null
  const nutriments = product.nutriments ?? {}
  const perServing = nutriments['energy-kcal_serving'] != null
  const calories = perServing ? nutriments['energy-kcal_serving'] : nutriments['energy-kcal_100g']
  if (calories == null) return null
  const pick = (servingKey: string, per100Key: string) => perServing ? nutriments[servingKey] : nutriments[per100Key]
  const glutenFree = product.labels_tags?.includes('en:gluten-free') ? true : undefined
  return {
    source: 'open-food-facts',
    externalId: code,
    name: product.product_name.trim(),
    brand: (product.brands ?? '').split(',')[0]?.trim() ?? '',
    glutenFree,
    servings: [{
      id: code,
      label: perServing ? (product.serving_size || '1 serving') : '100 g',
      calories: Math.round(calories),
      protein: pick('proteins_serving', 'proteins_100g'),
      carbs: pick('carbohydrates_serving', 'carbohydrates_100g'),
      fat: pick('fat_serving', 'fat_100g'),
    }],
  }
}
