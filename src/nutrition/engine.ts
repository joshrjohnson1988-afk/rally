import type { CaptureItem, CaptureResult } from '../capture/protocol.ts'
import type { FoodHit } from '../food/model.ts'
import { matchReference } from './reference.ts'
import type { MealType } from '../domain/types.ts'

export type NutritionSource = 'label' | 'saved' | 'restaurant' | 'brand' | 'usda' | 'estimate'

export interface UsualPortion {
  match: string
  quantity: number
  unit: string
  slot?: MealType
}

export interface PortionMemory {
  profileId: string
  usual: UsualPortion[]
}

export const SOURCE_BADGE: Record<NutritionSource, string> = {
  label: 'Label',
  saved: 'Saved',
  restaurant: 'Restaurant',
  brand: 'Brand DB',
  usda: 'USDA',
  estimate: 'Estimate',
}

const OIL_KCAL = 119

/** Photo guesses from the model are not totals. Printed label numbers stay. */
export function releaseModelNutrition(result: CaptureResult): CaptureResult {
  return {
    ...result,
    items: result.items.map((item) => {
      if (item.recordType !== 'food' || item.basis !== 'estimate') return item
      const next: CaptureItem = { ...item }
      delete next.calories
      delete next.caloriesLow
      delete next.caloriesHigh
      delete next.protein
      delete next.carbs
      delete next.fat
      return next
    }),
  }
}

export function sourceHonesty(source: NutritionSource | undefined): string | null {
  if (source === 'restaurant') return 'Official published numbers.'
  if (source === 'brand') return 'Third-party database, not the restaurant’s own sheet.'
  if (source === 'estimate') return 'Estimate. Not a verified label.'
  if (source === 'usda') return 'USDA generic. Confirm the brand if you have one.'
  return null
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function scale(per: number, quantity: number): number {
  return round1(per * quantity)
}

export function portionChoices(name: string, unit: string): { label: string; quantity: number }[] {
  const text = name.toLowerCase()
  if (text.includes('yogurt')) return [0.5, 1, 1.5, 2].map((quantity) => ({ label: quantity === 0.5 ? '1/2 cup' : quantity === 1.5 ? '1 1/2 cups' : `${quantity} cup${quantity === 1 ? '' : 's'}`, quantity }))
  if (text.includes('granola')) return [{ label: '1/8 cup', quantity: 0.125 }, { label: '1/4 cup', quantity: 0.25 }, { label: '1/2 cup', quantity: 0.5 }]
  if (text.includes('peanut butter')) return [{ label: 'none', quantity: 0 }, { label: '1 tbsp', quantity: 1 }, { label: '2 tbsp', quantity: 2 }]
  if (unit === 'tbsp') return [{ label: 'none', quantity: 0 }, { label: '1 tbsp', quantity: 1 }, { label: '2 tbsp', quantity: 2 }]
  if (unit === 'cup') return [{ label: '1/2 cup', quantity: 0.5 }, { label: '1 cup', quantity: 1 }, { label: '1 1/2 cups', quantity: 1.5 }]
  if (unit === 'oz') return [3, 4, 6].map((quantity) => ({ label: `${quantity} oz`, quantity }))
  if (unit === 'each' || unit === 'slice' || unit === 'scoop') return [1, 2, 3].map((quantity) => ({ label: String(quantity), quantity }))
  return [{ label: '1', quantity: 1 }, { label: '2', quantity: 2 }]
}

/** A yogurt bowl is not a spoonful of the base you can see between toppings. */
export function floorPortion(name: string, quantity: number, unit: string, visibility?: CaptureItem['visibility']): { quantity: number; unit: string; note?: string } {
  const yogurt = /yogurt/i.test(name)
  const tinyCup = unit === 'cup' && quantity < 0.75
  const spoon = (unit === 'tbsp' || unit === 'tablespoon') && quantity <= 4
  if (yogurt && (visibility === 'hidden_possible' || tinyCup || spoon)) {
    return { quantity: 1, unit: 'cup', note: 'Yogurt base set to 1 cup. A few tablespoons is too small for a bowl.' }
  }
  return { quantity, unit }
}

function applyNumbers(item: CaptureItem, per: { calories: number; protein: number; carbs: number; fat: number }, quantity: number, source: NutritionSource): CaptureItem {
  const low = item.qtyLow != null ? scale(per.calories, item.qtyLow) : undefined
  const high = item.qtyHigh != null ? scale(per.calories, item.qtyHigh) : undefined
  return {
    ...item,
    quantity,
    unit: item.unit,
    nutritionSource: source,
    calories: scale(per.calories, quantity),
    protein: scale(per.protein, quantity),
    carbs: scale(per.carbs, quantity),
    fat: scale(per.fat, quantity),
    caloriesLow: low,
    caloriesHigh: high,
    perCalories: per.calories,
    perProtein: per.protein,
    perCarbs: per.carbs,
    perFat: per.fat,
  }
}

export function resolveCaptureItem(item: CaptureItem, memory?: PortionMemory | null, meal?: MealType): CaptureItem {
  if (item.recordType === 'drink') return resolveDrink(item)
  if (item.recordType !== 'food') return item
  if (item.basis === 'extracted' && typeof item.calories === 'number') {
    return { ...item, nutritionSource: 'label', confirmedLabel: item.confirmedLabel ?? true }
  }
  const cleared: CaptureItem = { ...item }
  if (item.basis === 'estimate') {
    delete cleared.calories
    delete cleared.caloriesLow
    delete cleared.caloriesHigh
    delete cleared.protein
    delete cleared.carbs
    delete cleared.fat
  }
  const unit = cleared.unit || inferUnit(cleared.name, cleared.portion)
  const floored = floorPortion(cleared.name, cleared.quantity && cleared.quantity > 0 ? cleared.quantity : 1, unit, cleared.visibility)
  let quantity = floored.quantity
  let nextUnit = floored.unit
  const usual = memory?.usual.find((row) => cleared.name.toLowerCase().includes(row.match.toLowerCase()) && (!row.slot || row.slot === meal))
  if (usual && !cleared.portionLocked) {
    quantity = usual.quantity
    nextUnit = usual.unit
  }
  const reference = matchReference(cleared.name)
  const withUnit = { ...cleared, unit: nextUnit, quantity, notes: [cleared.notes, floored.note].filter(Boolean).join(' ') || undefined }
  if (!reference) {
    return { ...withUnit, nutritionSource: 'estimate' }
  }
  return applyNumbers(withUnit, reference, quantity, 'usda')
}

function inferUnit(name: string, portion?: string): string {
  const text = `${name} ${portion ?? ''}`.toLowerCase()
  if (text.includes('tbsp') || text.includes('tablespoon')) return 'tbsp'
  if (text.includes('cup')) return 'cup'
  if (text.includes('oz')) return 'oz'
  if (text.includes('slice')) return 'slice'
  if (text.includes('scoop')) return 'scoop'
  return 'each'
}

function resolveDrink(item: CaptureItem): CaptureItem {
  if (item.drinkKind === 'water' || item.drinkKind === 'soda-zero' || /coke zero|diet coke|zero sugar/i.test(item.name)) {
    return { ...item, calories: 0, drinkKind: item.drinkKind ?? 'soda-zero', nutritionSource: 'brand' }
  }
  if (item.drinkKind === 'soda' || /\bcoke\b|\bcola\b|\bsoda\b/i.test(item.name)) {
    return { ...item, calories: item.basis === 'extracted' && item.calories != null ? item.calories : 140, drinkKind: 'soda', nutritionSource: item.basis === 'extracted' ? 'label' : 'brand' }
  }
  return item
}

/** A branded or restaurant database hit replaces the generic USDA line. It does not replace a confirmed label. */
export function applyDatabaseHit(item: CaptureItem, hit: FoodHit): CaptureItem {
  if (item.confirmedLabel || item.nutritionSource === 'label') return item
  const serving = hit.servings.find((row) => !/^100\s*g/i.test(row.label)) ?? hit.servings[0]
  if (!serving) return item
  const source: NutritionSource = hit.brand ? 'brand' : hit.source === 'usda' ? 'usda' : 'brand'
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  return applyNumbers({ ...item, brand: hit.brand || item.brand, externalId: hit.externalId, unit: item.unit || 'serving', portion: serving.label }, {
    calories: serving.calories,
    protein: serving.protein ?? 0,
    carbs: serving.carbs ?? 0,
    fat: serving.fat ?? 0,
  }, quantity, source)
}

export function applyPortion(item: CaptureItem, quantity: number): CaptureItem {
  const perCalories = item.perCalories ?? (item.quantity && item.quantity > 0 && item.calories != null ? item.calories / item.quantity : item.calories ?? 0)
  const perProtein = item.perProtein ?? (item.quantity && item.quantity > 0 && item.protein != null ? item.protein / item.quantity : item.protein ?? 0)
  const perCarbs = item.perCarbs ?? (item.quantity && item.quantity > 0 && item.carbs != null ? item.carbs / item.quantity : item.carbs ?? 0)
  const perFat = item.perFat ?? (item.quantity && item.quantity > 0 && item.fat != null ? item.fat / item.quantity : item.fat ?? 0)
  return applyNumbers({ ...item, portionLocked: true }, { calories: perCalories, protein: perProtein, carbs: perCarbs, fat: perFat }, quantity, item.nutritionSource ?? 'usda')
}

export function materialQuestions(items: CaptureItem[]): string[] {
  const names = items.map((item) => item.name.toLowerCase()).join(' ')
  const questions: { text: string; impact: number }[] = []
  if (/salad|greens|lettuce/.test(names) && !/dressing|oil|vinaigrette/.test(names)) {
    questions.push({ text: 'Any dressing or oil on the salad?', impact: OIL_KCAL })
  }
  if (/skillet|stir|saute|sauté|egg|potato|chicken|steak/.test(names) && !/oil|butter/.test(names)) {
    questions.push({ text: 'Any cooking oil or butter?', impact: OIL_KCAL })
  }
  for (const item of items) {
    if (item.visibility === 'hidden_possible') questions.push({ text: `How much ${item.name} is under the toppings?`, impact: item.perCalories ?? item.calories ?? 100 })
    for (const question of (item.questions ?? '').split(';').map((part) => part.trim()).filter(Boolean)) {
      questions.push({ text: question, impact: 40 })
    }
  }
  return questions.filter((question) => question.impact >= 25).map((question) => question.text)
}

export function macroEnergyShares(protein = 0, carbs = 0, fat = 0): { protein: number; carbs: number; fat: number } {
  const fromProtein = protein * 4
  const fromCarbs = carbs * 4
  const fromFat = fat * 9
  const total = fromProtein + fromCarbs + fromFat
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 }
  const proteinShare = Math.round((fromProtein / total) * 100)
  const carbShare = Math.round((fromCarbs / total) * 100)
  return { protein: proteinShare, carbs: carbShare, fat: 100 - proteinShare - carbShare }
}

/** Atwater is a reasonableness check. Fiber, sugar alcohols, alcohol, and label rounding can differ. */
export function validateMeal(items: CaptureItem[], statedTotal?: number): string[] {
  const flags: string[] = []
  const foods = items.filter((item) => item.recordType === 'food')
  const seen = new Set<string>()
  for (const item of foods) {
    const key = item.name.trim().toLowerCase()
    if (seen.has(key)) flags.push(`“${item.name}” is listed more than once.`)
    seen.add(key)
    if (item.calories == null) flags.push(`“${item.name}” has no calories yet.`)
    if (item.confirmedLabel || item.nutritionSource === 'label') continue
    if (item.calories != null && item.calories > 40 && (item.protein != null || item.carbs != null || item.fat != null)) {
      const atwater = (item.protein ?? 0) * 4 + (item.carbs ?? 0) * 4 + (item.fat ?? 0) * 9
      if (Math.abs(item.calories - atwater) / item.calories > 0.25) {
        flags.push(`“${item.name}” calories and macros disagree by more than label rounding. The confirmed label was not changed.`)
      }
    }
  }
  if (statedTotal != null && foods.length) {
    const sum = foods.reduce((total, item) => total + (item.calories ?? 0), 0)
    if (Math.abs(sum - statedTotal) > 25) flags.push(`Item calories add to ${Math.round(sum)}, not ${Math.round(statedTotal)}.`)
  }
  return flags
}

export function planOverlap(names: string[], plannedName: string): number {
  const tokens = plannedName.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3)
  if (!tokens.length) return 0
  const hay = names.join(' ').toLowerCase()
  return tokens.filter((token) => hay.includes(token)).length / tokens.length
}

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 }

function leadingQuantity(text: string): { quantity: number; rest: string } | null {
  const match = /^(?:actually\s+)?(?:i\s+had\s+)?(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|half)\s+(.+)$/i.exec(text.trim())
  if (!match) return null
  const quantity = WORDS[match[1].toLowerCase()] ?? Number(match[1])
  return { quantity, rest: match[2] }
}

/** Deterministic edits to the open draft. Does not create a second meal. */
export function applyCorrection(text: string, items: CaptureItem[], memory?: PortionMemory | null, today = '2026-12-14'): { items: CaptureItem[]; note: string } {
  const raw = text.trim().toLowerCase()
  if (!raw) return { items, note: '' }
  if (/^remove\b/.test(raw)) {
    const target = raw.replace(/^remove\s+(the\s+)?/, '')
    const next = items.filter((item) => !item.name.toLowerCase().includes(target))
    return { items: next, note: next.length === items.length ? 'Nothing matched that name.' : 'Removed from this draft.' }
  }
  if (/only ate half|ate half|i ate half/.test(raw)) {
    return { items: items.map((item) => applyPortion(item, (item.quantity && item.quantity > 0 ? item.quantity : 1) / 2)), note: 'Halved this draft.' }
  }
  if (/yesterday/.test(raw)) {
    const date = shiftDay(today, -1)
    const meal = /dinner/.test(raw) ? 'dinner' : /lunch/.test(raw) ? 'lunch' : /breakfast/.test(raw) ? 'breakfast' : undefined
    return { items: items.map((item) => ({ ...item, date, meal: meal ?? item.meal })), note: 'Moved this draft.' }
  }
  if (/coke zero|diet coke/.test(raw) && /^add\b/.test(raw)) {
    return { items: [...items, resolveDrink({ recordType: 'drink', name: 'Coke Zero', basis: 'estimate', confidence: 0.9, drinkKind: 'soda-zero', quantity: 1 })], note: 'Added to this draft.' }
  }
  if (/usual protein powder/.test(raw)) {
    const usual = memory?.usual.find((row) => row.match.toLowerCase().includes('protein'))
    const powder = resolveCaptureItem({ recordType: 'food', name: 'protein powder', basis: 'estimate', confidence: 0.8, quantity: usual?.quantity ?? 1, unit: usual?.unit ?? 'scoop', nutritionSource: 'saved' }, memory)
    return { items: [...items.filter((item) => !/protein powder/i.test(item.name)), { ...powder, nutritionSource: 'saved' }], note: 'Used the saved protein powder.' }
  }
  const parsed = leadingQuantity(raw.replace(/tablespoons?/, 'tbsp').replace(/tablespoon of /, 'tbsp '))
  if (parsed) {
    const rest = parsed.rest.replace(/^tablespoons? of\s+/, '').replace(/^tbsp\s+/, '')
    const unit = /tbsp|tablespoon/.test(raw) ? 'tbsp' : undefined
    const index = items.findIndex((item) => item.name.toLowerCase().includes(rest.split(' ').slice(-2).join(' ')) || rest.includes(item.name.toLowerCase()))
    if (index >= 0) {
      const current = items[index]
      const next = applyPortion({ ...current, unit: unit ?? current.unit }, parsed.quantity)
      const copy = items.slice()
      copy[index] = next
      return { items: copy, note: 'Updated this draft.' }
    }
    const added = resolveCaptureItem({ recordType: 'food', name: rest, basis: 'estimate', confidence: 0.7, quantity: parsed.quantity, unit }, memory)
    return { items: [...items, added], note: 'Added to this draft.' }
  }
  return { items, note: 'That note needs a clearer quantity or name.' }
}

function shiftDay(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, (month ?? 1) - 1, day ?? 1)
  date.setDate(date.getDate() + days)
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

export const PORTION_KEY = (profileId: string) => `rally-portions:${profileId}`

export function readPortionMemory(profileId: string): PortionMemory {
  try {
    const raw = localStorage.getItem(PORTION_KEY(profileId))
    if (!raw) return { profileId, usual: [] }
    const parsed = JSON.parse(raw) as PortionMemory
    return parsed.profileId === profileId ? parsed : { profileId, usual: [] }
  } catch {
    return { profileId, usual: [] }
  }
}

export function writePortionMemory(memory: PortionMemory): void {
  localStorage.setItem(PORTION_KEY(memory.profileId), JSON.stringify(memory))
}

export const DEFAULT_USUAL: UsualPortion[] = [
  { match: 'greek yogurt', quantity: 1.5, unit: 'cup', slot: 'breakfast' },
  { match: 'greek yogurt', quantity: 1, unit: 'cup', slot: 'snack' },
  { match: 'peanut butter', quantity: 1, unit: 'tbsp' },
  { match: 'granola', quantity: 0.25, unit: 'cup' },
  { match: 'oats', quantity: 0.5, unit: 'cup' },
  { match: 'egg', quantity: 2, unit: 'each', slot: 'breakfast' },
  { match: 'protein powder', quantity: 1, unit: 'scoop' },
]

export function mealKcal(items: CaptureItem[]): number {
  return Math.round(items.filter((item) => item.recordType === 'food' || item.recordType === 'drink').reduce((sum, item) => sum + (item.calories ?? 0), 0))
}

export function mealProtein(items: CaptureItem[]): number {
  return round1(items.filter((item) => item.recordType === 'food' || item.recordType === 'drink').reduce((sum, item) => sum + (item.protein ?? 0), 0))
}
