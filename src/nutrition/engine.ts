import type { CaptureItem, CaptureResult, PortionSizeClass } from '../capture/protocol.ts'
import type { FoodHit } from '../food/model.ts'
import { withoutPart } from '../food/plate.ts'
import type { PlatePart } from '../food/plate.ts'
import { matchGeneric, perUnit, stem } from './reference.ts'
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

export function sourceHonesty(source: NutritionSource | undefined, restaurant = false): string | null {
  if (restaurant || source === 'restaurant') return 'Third-party database, not the restaurant’s own sheet.'
  if (source === 'estimate') return 'Estimate. Not a verified label.'
  if (source === 'usda') return 'USDA generic. Confirm the brand if you have one.'
  return null
}

const SYNONYM_GROUPS = [
  ['yogurt', 'greek', 'yoghurt'],
  ['granola'],
  ['peanut', 'pb'],
  ['strawberry'],
  ['blueberry'],
  ['oat', 'oatmeal'],
  ['rice'],
]

export function namesShare(left: string, right: string): boolean {
  const a = stemWords(left)
  const b = stemWords(right)
  if (a.some((word) => b.includes(word) && word.length > 2)) return true
  return SYNONYM_GROUPS.some((group) => a.some((word) => group.includes(word)) && b.some((word) => group.includes(word)))
}

function stemWords(value: string): string[] {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map((word) => (
    word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word
  ))
}

export function formatQuantity(quantity: number, unit: string): string {
  const known: [number, string][] = [[0.125, '1/8'], [0.25, '1/4'], [0.5, '1/2'], [0.75, '3/4'], [1.5, '1 1/2']]
  const hit = known.find(([value]) => Math.abs(quantity - value) < 0.02)
  const shown = hit?.[1] ?? (Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 100) / 100))
  const plural = quantity > 1.05 && (unit === 'cup' || unit === 'slice')
  return `${shown} ${unit}${plural ? 's' : ''}`
}

function leadingAmount(label: string): { amount: number; unit: string } | null {
  const mixed = label.match(/^(\d+)\s+(\d+)\/(\d+)\s+(.+)$/)
  if (mixed) return { amount: Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]), unit: mixed[4] }
  const fraction = label.match(/^(\d+)\/(\d+)\s+(.+)$/)
  if (fraction) return { amount: Number(fraction[1]) / Number(fraction[2]), unit: fraction[3] }
  const whole = label.match(/^(\d+(?:\.\d+)?)\s+(.+)$/)
  if (whole) return { amount: Number(whole[1]), unit: whole[2] }
  return null
}

/** A logged row shows "2 tbsp" or "1/8 cup", not a ×0.125 multiplier. */
export function loggedFoodAmount(quantity: number | undefined, servingLabel?: string): string {
  const label = servingLabel?.trim() ?? ''
  const parsed = label ? leadingAmount(label) : null
  if (parsed && quantity != null && quantity > 0) {
    const alreadyTotal = Math.abs(parsed.amount - quantity) < 0.02 || quantity === 1
    return formatQuantity(alreadyTotal ? parsed.amount : parsed.amount * quantity, parsed.unit)
  }
  if (label) return label
  if (quantity != null && quantity !== 1) return formatQuantity(quantity, 'serving')
  return ''
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function scale(per: number, quantity: number): number {
  return round1(per * quantity)
}

export function portionChoices(name: string, unit: string, span?: { quantity?: number; qtyLow?: number; qtyHigh?: number }): { label: string; quantity: number; unit?: string }[] {
  const text = name.toLowerCase()
  if (/yogurt/.test(text)) return [0.5, 1, 1.5, 2].map((quantity) => ({ label: quantity === 0.5 ? '1/2 cup' : quantity === 1.5 ? '1 1/2 cups' : `${quantity} cup${quantity === 1 ? '' : 's'}`, quantity, unit: 'cup' }))
  if (/granola|cereal/.test(text)) return [
    { label: '2 tbsp', quantity: 2, unit: 'tbsp' },
    { label: '1/4 cup', quantity: 0.25, unit: 'cup' },
    { label: '1/2 cup', quantity: 0.5, unit: 'cup' },
  ]
  if (/peanut butter|\bpb\b|nut butter/.test(text)) return [
    { label: 'none', quantity: 0, unit: 'tbsp' },
    { label: '1 tbsp', quantity: 1, unit: 'tbsp' },
    { label: '2 tbsp', quantity: 2, unit: 'tbsp' },
  ]
  if (/dressing|vinaigrette/.test(text)) return [
    { label: 'none', quantity: 0, unit: 'tbsp' },
    { label: '1 tbsp', quantity: 1, unit: 'tbsp' },
    { label: '2 tbsp', quantity: 2, unit: 'tbsp' },
  ]
  if (/oatmeal|\boats\b|rice|quinoa/.test(text)) return [0.5, 1, 1.5].map((quantity) => ({ label: quantity === 0.5 ? '1/2 cup' : quantity === 1.5 ? '1 1/2 cups' : '1 cup', quantity, unit: 'cup' }))
  if (/berr|strawberry|blueberry|raspberry|grape|pineapple|melon|watermelon|mango/.test(text)) return [0.25, 0.5, 0.75, 1, 1.5].map((quantity) => ({ label: quantity === 0.25 ? '1/4 cup' : quantity === 0.5 ? '1/2 cup' : quantity === 0.75 ? '3/4 cup' : quantity === 1.5 ? '1 1/2 cups' : '1 cup', quantity, unit: 'cup' }))
  if (/apple|banana|orange|peach|pear/.test(text)) return [1, 2, 3].map((quantity) => ({ label: String(quantity), quantity, unit: 'each' }))
  if (unit === 'g' && span?.quantity && span.qtyLow && span.qtyHigh && span.qtyHigh > span.qtyLow * 1.4) {
    return [
      { label: `${Math.round(span.qtyLow)} g`, quantity: span.qtyLow },
      { label: `${Math.round(span.quantity)} g`, quantity: span.quantity },
      { label: `${Math.round(span.qtyHigh)} g`, quantity: span.qtyHigh },
    ]
  }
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

/** When the model names a food but skips the portion, use the form instead of "1 serving". */
export function defaultPortion(name: string, form?: string): { quantity: number; unit: string; qtyLow?: number; qtyHigh?: number } {
  const text = name.toLowerCase()
  if (form === 'base' && /yogurt|oat|rice|quinoa/.test(text)) return { quantity: 1, unit: 'cup' }
  if (/granola/.test(text)) return { quantity: 0.25, unit: 'cup' }
  if (/peanut butter|\bpb\b|nut butter/.test(text)) return { quantity: 1, unit: 'tbsp' }
  if (/berr|strawberry|blueberry/.test(text)) return { quantity: 1, unit: 'cup', qtyLow: 0.5, qtyHigh: 1 }
  if (/oil|dressing|butter/.test(text)) return { quantity: 1, unit: 'tbsp' }
  if (form === 'topping') return { quantity: 0.5, unit: 'cup' }
  return { quantity: 1, unit: 'each' }
}

export function canonicalizeName(name: string, form: string | undefined, hints: string[]): string {
  const bare = /^(plain\s+)?yogh?urt$/.test(name.trim().toLowerCase())
  const greek = hints.some((hint) => /greek yogurt|nonfat greek/i.test(hint))
  if ((bare || (form === 'base' && /yogurt/i.test(name) && !/greek/i.test(name))) && greek) return 'Greek yogurt'
  return name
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

const SIZE_SCALE: Record<PortionSizeClass, number> = { crumb: 0.25, bite: 0.45, small: 0.7, medium: 1, large: 1.5, heap: 2.2 }
const SIZE_ORDER: PortionSizeClass[] = ['crumb', 'bite', 'small', 'medium', 'large', 'heap']

function neighborSize(size: PortionSizeClass | undefined, step: number): PortionSizeClass {
  const index = SIZE_ORDER.indexOf(size ?? 'medium')
  return SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, index + step))] ?? 'medium'
}

interface HouseRule { unit: string; grams: number; max: number; fallback: number; note: string }

/** Foods people measure in cups or tablespoons. A gram guess is turned into that unit. */
function houseRule(name: string): HouseRule | null {
  const text = name.toLowerCase()
  const food = matchGeneric(name)
  if (/granola|cereal/.test(text)) {
    const grams = food?.grams.cup ?? 122
    return { unit: 'cup', grams, max: 85 / grams, fallback: 0.25, note: 'More than 3/4 cup of granola was set to 1/4 cup. Confirm the amount.' }
  }
  if (/yogurt/.test(text)) return { unit: 'cup', grams: food?.grams.cup ?? 227, max: 2, fallback: 1, note: '' }
  if (/oatmeal|\boats\b/.test(text)) return { unit: 'cup', grams: food?.grams.cup ?? 234, max: 2, fallback: 1, note: '' }
  if (/\brice\b|quinoa/.test(text)) return { unit: 'cup', grams: food?.grams.cup ?? 158, max: 2, fallback: 1, note: '' }
  if (/peanut butter|\bpb\b|nut butter/.test(text)) return { unit: 'tbsp', grams: food?.grams.tbsp ?? 16, max: 3, fallback: 1, note: '' }
  if (/dressing|vinaigrette/.test(text)) return { unit: 'tbsp', grams: food?.grams.tbsp ?? 15, max: 4, fallback: 1, note: '' }
  if (/berr|strawberry|blueberry|raspberry|grape|pineapple|melon|watermelon|mango/.test(text)) return { unit: 'cup', grams: food?.grams.cup ?? 150, max: 2, fallback: 1, note: '' }
  if (/apple|banana|orange|peach|pear/.test(text)) return { unit: 'each', grams: food?.grams.each ?? 150, max: 4, fallback: 1, note: '' }
  return null
}

/** A 0.35 cup becomes the nearest chip, such as 1/4 or 1/2 cup. Gram ranges and a plain 1-or-2 list are left alone. */
function snapToChip(name: string, quantity: number, unit: string): number {
  if (unit !== 'cup' && unit !== 'tbsp') return quantity
  const chips = portionChoices(name, unit).filter((choice) => (choice.unit ?? unit) === unit && choice.quantity > 0)
  if (chips.length < 2) return quantity
  if (chips.length === 2 && chips[0]?.label === '1' && chips[1]?.label === '2') return quantity
  if (chips.some((choice) => Math.abs(choice.quantity - quantity) < 0.021)) return quantity
  let best = chips[0]
  for (const choice of chips) {
    if (!best || Math.abs(choice.quantity - quantity) < Math.abs(best.quantity - quantity)) best = choice
  }
  if (!best) return quantity
  const span = Math.abs(best.quantity - quantity)
  const scale = Math.max(quantity, best.quantity, 0.01)
  if (span / scale > 0.45) return quantity
  return best.quantity
}

function toHousehold(name: string, quantity: number, unit: string): { quantity: number; unit: string; note?: string } | null {
  const rule = houseRule(name)
  if (!rule || !(quantity > 0)) return null
  const gramUnit = unit === 'g' || unit === 'gram' || unit === 'grams'
  let amount = quantity
  if (gramUnit) amount = quantity / rule.grams
  else if (unit === 'tbsp' && rule.unit === 'cup') amount = (quantity * (matchGeneric(name)?.grams.tbsp ?? 15)) / rule.grams
  else if (unit !== rule.unit) return null
  if (amount > rule.max + 0.02) return { quantity: rule.fallback, unit: rule.unit, note: rule.note || undefined }
  const snapped = Math.round(amount * 20) / 20
  return { quantity: snapped > 0 ? snapped : rule.fallback, unit: rule.unit }
}

function portionPrior(name: string): { mode: 'count' | 'piece' | 'scoop'; grams: number; plateGrams: number } {
  const text = name.toLowerCase()
  if (/\begg white/.test(text)) return { mode: 'count', grams: 33, plateGrams: 80 }
  if (/\beggs?\b/.test(text) && !/eggplant|egg plant/.test(text)) return { mode: 'count', grams: 50, plateGrams: 100 }
  if (/bacon/.test(text)) return { mode: 'count', grams: 8, plateGrams: 40 }
  if (/berr|grape/.test(text)) return { mode: 'scoop', grams: 40, plateGrams: 350 }
  if (/apple|banana|orange|pineapple|melon|watermelon|cantaloupe|peach|pear|mango|fruit/.test(text)) return { mode: 'piece', grams: 70, plateGrams: 420 }
  if (/pasta|casserole|lasagna|stew|chili/.test(text)) return { mode: 'scoop', grams: 200, plateGrams: 480 }
  if (/granola|rice|oat|quinoa|potato/.test(text)) return { mode: 'scoop', grams: 45, plateGrams: 380 }
  if (/yogurt/.test(text)) return { mode: 'scoop', grams: 110, plateGrams: 280 }
  if (/chicken|beef|turkey|fish|salmon|steak|pork|shrimp|tuna/.test(text)) return { mode: 'piece', grams: 85, plateGrams: 350 }
  return { mode: 'scoop', grams: 40, plateGrams: 350 }
}

export interface VisualPortion {
  grams: number
  low: number
  high: number
  wide: boolean
  question?: string
}

/** Turns a photo's size cues into grams. A typed cup or ounce is not used. */
const DENSE_PORTION = /dressing|oil|peanut|cheese|sauce|butter|mayo|cream/

export function visualPortion(item: Pick<CaptureItem, 'name' | 'basis' | 'portionLocked' | 'sizeClass' | 'plateFraction' | 'visibleCount' | 'qtyLow' | 'qtyHigh'>): VisualPortion | null {
  if (item.basis === 'extracted' || item.portionLocked) return null
  const fraction = item.plateFraction
  const count = item.visibleCount
  if (!item.sizeClass && (fraction == null || fraction <= 0) && (count == null || count <= 0)) return null
  const size = item.sizeClass
  const prior = portionPrior(item.name)
  const scale = SIZE_SCALE[size ?? 'medium']
  const lowScale = SIZE_SCALE[neighborSize(size, -1)]
  const highScale = SIZE_SCALE[neighborSize(size, 1)]
  let grams: number
  let low: number
  let high: number
  if (prior.mode === 'count' && count && count > 0) {
    const each = prior.grams * scale
    const countLow = item.qtyLow && item.qtyLow > 0 ? item.qtyLow : count
    const countHigh = item.qtyHigh && item.qtyHigh > 0 ? item.qtyHigh : count
    grams = count * each
    low = countLow * prior.grams * lowScale
    high = countHigh * prior.grams * highScale
  } else if (fraction != null && fraction > 0 && prior.mode !== 'count') {
    grams = fraction * prior.plateGrams
    low = Math.max(5, grams * 0.6)
    high = grams * 1.6
  } else {
    const pieces = count && count > 0 ? count : 1
    grams = prior.grams * scale * pieces
    low = prior.grams * lowScale * pieces
    high = prior.grams * highScale * pieces
  }
  const countSpread = item.qtyLow != null && item.qtyHigh != null && item.qtyLow > 0 && item.qtyHigh >= item.qtyLow * 2
  const fractionOnly = !item.sizeClass && fraction != null && fraction > 0 && !(prior.mode === 'count' && count && count > 0)
  const denseAndUnclear = DENSE_PORTION.test(item.name.toLowerCase()) && (fractionOnly || size === 'crumb' || size === 'heap' || size === 'bite')
  const wide = countSpread || fractionOnly || size === 'crumb' || size === 'heap' || denseAndUnclear
  const round = (value: number) => Math.max(1, Math.round(value))
  return {
    grams: round(grams),
    low: round(Math.min(low, grams)),
    high: round(Math.max(high, grams)),
    wide,
    question: wide ? `How much ${item.name} is on the plate?` : undefined,
  }
}

export function resolveCaptureItem(item: CaptureItem, memory?: PortionMemory | null, meal?: MealType, hints: string[] = []): CaptureItem {
  if (item.recordType === 'drink') return resolveDrink(item)
  if (item.recordType !== 'food') return item
  if (item.basis === 'extracted' && typeof item.calories === 'number' && item.calories > 0) {
    return { ...item, nutritionSource: 'label', confirmedLabel: item.confirmedLabel ?? true }
  }
  const seen = visualPortion(item)
  const cleared: CaptureItem = {
    ...item,
    name: canonicalizeName(item.name, item.form, [...hints, ...(memory?.usual.map((row) => row.match) ?? [])]),
    ...(seen ? {
      quantity: seen.grams,
      unit: 'g',
      qtyLow: seen.low,
      qtyHigh: seen.high,
      questions: [item.questions, seen.question].filter(Boolean).join('; ') || undefined,
      confidence: seen.wide ? Math.min(item.confidence, 0.5) : item.confidence,
    } : {}),
  }
  if (item.basis === 'estimate') {
    delete cleared.calories
    delete cleared.caloriesLow
    delete cleared.caloriesHigh
    delete cleared.protein
    delete cleared.carbs
    delete cleared.fat
  }
  const locked = Boolean(cleared.portionLocked && cleared.unit && cleared.quantity && cleared.quantity > 0)
  const statedQty = typeof cleared.quantity === 'number' && cleared.quantity > 0
  const guessed = locked || (statedQty && cleared.unit) ? null : defaultPortion(cleared.name, cleared.form)
  const unit = cleared.unit || guessed?.unit || inferUnit(cleared.name, cleared.portion)
  const starting = statedQty ? cleared.quantity ?? 1 : guessed?.quantity ?? 1
  const floored = locked ? { quantity: starting, unit, note: undefined } : floorPortion(cleared.name, starting, unit, cleared.visibility)
  let quantity = floored.quantity
  let nextUnit = floored.unit
  const usual = memory?.usual.find((row) => namesShare(cleared.name, row.match) && (!row.slot || row.slot === meal))
  if (usual && !locked) {
    quantity = usual.quantity
    nextUnit = usual.unit
    cleared.qtyLow = undefined
    cleared.qtyHigh = undefined
    const kept = (cleared.questions ?? '').split(';').map((part) => part.trim()).filter((part) => part && !/^How much /i.test(part))
    cleared.questions = kept.join('; ') || undefined
  } else if (!locked) {
    const house = toHousehold(cleared.name, quantity, nextUnit)
    if (house) {
      quantity = house.quantity
      nextUnit = house.unit
      cleared.qtyLow = undefined
      cleared.qtyHigh = undefined
      if (house.note) cleared.questions = [cleared.questions, house.note].filter(Boolean).join('; ') || undefined
      floored.note = [floored.note, house.note].filter(Boolean).join(' ') || undefined
    }
    quantity = snapToChip(cleared.name, quantity, nextUnit)
  }
  const reference = matchGeneric(cleared.name)
  const plainStarch = reference != null && reference.per100.calories < 160 && /casserole|lasagna|stew|chili|curry|alfredo|bolognese|with sauce|meat sauce/.test(cleared.name.toLowerCase())
  const withUnit: CaptureItem = {
    ...cleared,
    unit: nextUnit,
    quantity,
    qtyLow: cleared.qtyLow ?? guessed?.qtyLow,
    qtyHigh: cleared.qtyHigh ?? guessed?.qtyHigh,
    portion: formatQuantity(quantity, nextUnit),
    notes: [cleared.notes, floored.note].filter(Boolean).join(' ') || undefined,
  }
  if (!reference || plainStarch) return estimateFallback(withUnit)
  const per = perUnit(reference, nextUnit)
  const resolved = applyNumbers(withUnit, per, quantity, 'usda')
  if (/^yogurt$/i.test(item.name.trim()) && !/greek/i.test(cleared.name)) {
    resolved.notes = [resolved.notes, "Yogurt couldn't be matched; pick a type"].filter(Boolean).join(' ')
  }
  return flagImplausible(resolved.calories && resolved.calories > 0 ? resolved : estimateFallback(withUnit))
}

/** kcal and macros per gram for a food the table does not know. These stay under 9 kcal/g and agree with 4P+4C+9F. */
function gramDensity(name: string): { calories: number; protein: number; carbs: number; fat: number } {
  const text = name.toLowerCase()
  if (/salad|lettuce|spinach|kale|greens|arugula|romaine|cabbage/.test(text)) return { calories: 0.2, protein: 0.015, carbs: 0.03, fat: 0.002 }
  if (/casserole|lasagna|stew|chili|curry|alfredo|bolognese|meat sauce|pasta/.test(text)) return { calories: 1.8, protein: 0.08, carbs: 0.22, fat: 0.06 }
  if (/\bmeat\b|chicken|beef|steak|pork|turkey|fish|salmon|shrimp|tuna|lamb/.test(text)) return { calories: 2, protein: 0.25, carbs: 0, fat: 0.11 }
  if (/rice|potato|bread|oat|quinoa|noodle|starch/.test(text)) return { calories: 1.3, protein: 0.03, carbs: 0.28, fat: 0.005 }
  return { calories: 1.5, protein: 0.08, carbs: 0.15, fat: 0.064 }
}

function estimateFallback(item: CaptureItem): CaptureItem {
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  const grams = item.unit === 'g' || item.unit === 'gram' || item.unit === 'grams'
  const per = grams
    ? gramDensity(item.name)
    : item.unit === 'tbsp'
      ? { calories: 80, protein: 4, carbs: 8, fat: Math.round(80 / 15) }
      : item.unit === 'oz'
        ? { calories: 50, protein: 3, carbs: 5, fat: 3 }
        : item.unit === 'each' || item.unit === 'slice'
          ? { calories: 80, protein: 4, carbs: 8, fat: Math.round(80 / 15) }
          : { calories: 120, protein: 6, carbs: 12, fat: 8 }
  return {
    ...applyNumbers(item, per, quantity, 'estimate'),
    needsInfo: true,
    notes: [item.notes, `${item.name} couldn't be matched; pick a type`].filter(Boolean).join(' '),
  }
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

function drinkAmount(item: CaptureItem): { quantity: number; unit: string } {
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  const unit = item.unit && item.unit !== 'each' ? item.unit : 'cup'
  return { quantity, unit }
}

function resolveDrink(item: CaptureItem): CaptureItem {
  const { quantity, unit } = drinkAmount(item)
  const sized = { ...item, quantity, unit, portion: formatQuantity(quantity, unit) }
  if (item.drinkKind === 'water' || item.drinkKind === 'soda-zero' || /coke zero|diet coke|zero sugar|water/i.test(item.name)) {
    return { ...sized, calories: 0, protein: 0, carbs: 0, fat: 0, drinkKind: item.drinkKind ?? (/water/i.test(item.name) ? 'water' : 'soda-zero'), nutritionSource: 'brand' }
  }
  if (item.drinkKind === 'soda' || /\bcoke\b|\bcola\b|\bsoda\b/i.test(item.name)) {
    const calories = item.basis === 'extracted' && item.calories != null ? item.calories : 140 * quantity
    return { ...sized, calories, drinkKind: 'soda', nutritionSource: item.basis === 'extracted' ? 'label' : 'brand' }
  }
  const generic = matchGeneric(item.name)
  if (generic) return applyNumbers(sized, perUnit(generic, unit), quantity, 'usda')
  return { ...applyNumbers(sized, { calories: 50, protein: 0, carbs: 12, fat: 0 }, quantity, 'estimate'), needsInfo: true }
}

function parseServing(label: string): { quantity: number; unit: string } | null {
  const text = label.trim().toLowerCase()
  const fraction = /^(1\/8|1\/4|1\/2|3\/4|\d+(?:\.\d+)?)\s*(cup|tbsp|tablespoon|tsp|oz|slice|scoop|g|gram)s?\b/.exec(text)
  if (!fraction) return null
  const quantity = fraction[1] === '1/8' ? 0.125 : fraction[1] === '1/4' ? 0.25 : fraction[1] === '1/2' ? 0.5 : fraction[1] === '3/4' ? 0.75 : Number(fraction[1])
  const unit = fraction[2] === 'tablespoon' ? 'tbsp' : fraction[2] === 'gram' ? 'g' : fraction[2]
  return quantity > 0 ? { quantity, unit } : null
}

/** A parsed database serving can replace the generic line. An unnamed "1 serving" cannot. */
export function applyDatabaseHit(item: CaptureItem, hit: FoodHit): CaptureItem {
  if (item.confirmedLabel || item.nutritionSource === 'label') return item
  const serving = hit.servings.find((row) => parseServing(row.label)) ?? null
  if (!serving) return item
  const parsed = parseServing(serving.label)
  if (!parsed) return item
  const unit = item.unit || parsed.unit
  const perOne = parsed.unit === unit ? {
    calories: serving.calories / parsed.quantity,
    protein: (serving.protein ?? 0) / parsed.quantity,
    carbs: (serving.carbs ?? 0) / parsed.quantity,
    fat: (serving.fat ?? 0) / parsed.quantity,
  } : null
  if (!perOne) return item
  const source: NutritionSource = hit.brand ? 'brand' : 'usda'
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  return flagImplausible(applyNumbers({ ...item, brand: hit.brand || item.brand, externalId: hit.externalId, unit, portion: formatQuantity(quantity, unit) }, perOne, quantity, source))
}

/** A chip can change the unit, for example granola from cups to tablespoons. */
export function choosePortion(item: CaptureItem, choice: { quantity: number; unit?: string }): CaptureItem {
  const unit = choice.unit ?? item.unit
  if (choice.quantity === 0) return { ...item, quantity: 0, unit: unit ?? item.unit, calories: 0, protein: 0, carbs: 0, fat: 0, portion: 'none', portionLocked: true }
  if (unit && unit !== item.unit) {
    return resolveCaptureItem({
      ...item,
      quantity: choice.quantity,
      unit,
      portionLocked: true,
      sizeClass: undefined,
      plateFraction: undefined,
      visibleCount: undefined,
      qtyLow: undefined,
      qtyHigh: undefined,
    })
  }
  return applyPortion({ ...item, unit }, choice.quantity)
}

export function applyPortion(item: CaptureItem, quantity: number): CaptureItem {
  const current = item.quantity && item.quantity > 0 ? item.quantity : 1
  const ratio = quantity / current
  const perCalories = item.calories != null ? item.calories / current : (item.perCalories ?? 0)
  const perProtein = item.protein != null ? item.protein / current : (item.perProtein ?? 0)
  const perCarbs = item.carbs != null ? item.carbs / current : (item.perCarbs ?? 0)
  const perFat = item.fat != null ? item.fat / current : (item.perFat ?? 0)
  const point = item.caloriesLow != null && item.caloriesHigh != null && Math.abs(item.caloriesHigh - item.caloriesLow) < 0.05
  const next = applyNumbers({
    ...item,
    portionLocked: true,
    unit: item.unit,
    qtyLow: item.qtyLow != null ? item.qtyLow * ratio : undefined,
    qtyHigh: item.qtyHigh != null ? item.qtyHigh * ratio : undefined,
  }, { calories: perCalories, protein: perProtein, carbs: perCarbs, fat: perFat }, quantity, item.nutritionSource ?? 'usda')
  if (point && next.calories != null) {
    next.caloriesLow = next.calories
    next.caloriesHigh = next.calories
  } else if (item.caloriesLow != null && item.caloriesHigh != null && (item.qtyLow == null || item.qtyHigh == null)) {
    next.caloriesLow = round1(item.caloriesLow * ratio)
    next.caloriesHigh = round1(item.caloriesHigh * ratio)
  }
  return { ...next, portion: item.unit ? formatQuantity(quantity, item.unit) : next.portion }
}

/** Summary range for the open draft. A point range follows the current calories, so a correction cannot leave the old total behind. */
export function draftCalorieRange(items: CaptureItem[]): { low: number; high: number } | null {
  const foods = items.filter((item) => item.recordType === 'food')
  if (!foods.some((item) => item.caloriesLow != null && item.caloriesHigh != null)) return null
  let low = 0
  let high = 0
  for (const item of foods) {
    const calories = item.calories ?? 0
    const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
    const openSpread = !item.portionLocked && item.qtyLow != null && item.qtyHigh != null && item.qtyHigh > item.qtyLow + 0.001
    if (openSpread) {
      const per = item.perCalories ?? calories / quantity
      low += per * (item.qtyLow ?? quantity)
      high += per * (item.qtyHigh ?? quantity)
    } else if (!item.portionLocked && item.caloriesLow != null && item.caloriesHigh != null && item.caloriesHigh - item.caloriesLow > 0.5) {
      low += item.caloriesLow
      high += item.caloriesHigh
    } else {
      low += calories
      high += calories
    }
  }
  return { low: Math.round(low), high: Math.round(high) }
}

/** Quick add for a drizzle a yogurt or oatmeal bowl often hides. None removes it. */
export function bowlAddonChoices(items: CaptureItem[]): { label: string; name: string; quantity: number; unit: string }[] | null {
  const names = items.map((item) => item.name.toLowerCase()).join(' ')
  if (!/yogurt|oatmeal|\boats\b|smoothie/.test(names) || /peanut|nut butter|honey/.test(names)) return null
  return [
    { label: 'none', name: '', quantity: 0, unit: 'tbsp' },
    { label: '1 tbsp', name: 'peanut butter', quantity: 1, unit: 'tbsp' },
    { label: '2 tbsp', name: 'peanut butter', quantity: 2, unit: 'tbsp' },
  ]
}

export function materialQuestions(items: CaptureItem[]): string[] {
  const names = items.map((item) => item.name.toLowerCase()).join(' ')
  const questions: { text: string; impact: number }[] = []
  const fruitProtein = fruitPlateProteinQuestion(items)
  if (fruitProtein) questions.push({ text: fruitProtein, impact: 80 })
  if (/yogurt|oatmeal|\boats\b|smoothie/.test(names) && !/peanut|nut butter|honey/.test(names)) {
    questions.push({ text: 'Any peanut butter, nut butter, or honey?', impact: 190 })
  }
  if (/salad|greens|lettuce/.test(names) && !/dressing|oil|vinaigrette/.test(names)) {
    questions.push({ text: 'Any dressing or oil on the salad?', impact: OIL_KCAL })
  }
  if (/skillet|stir|saute|sauté|egg|potato|chicken|steak/.test(names) && !/oil|butter/.test(names)) {
    questions.push({ text: 'Any cooking oil or butter?', impact: OIL_KCAL })
  }
  for (const item of items) {
    if (item.visibility === 'hidden_possible') questions.push({ text: `How much ${item.name} is under the toppings?`, impact: item.perCalories ?? item.calories ?? 100 })
    if (item.recordType === 'food' && item.confidence < 0.55 && (item.calories ?? 0) >= 25 && item.nutritionSource !== 'label') {
      questions.push({ text: `Confirm ${item.name}?`, impact: item.calories ?? 40 })
    }
    for (const question of (item.questions ?? '').split(';').map((part) => part.trim()).filter(Boolean)) {
      const dense = DENSE_PORTION.test(item.name.toLowerCase())
      const span = item.qtyHigh != null && item.qtyLow != null && item.quantity
        ? Math.abs(item.qtyHigh - item.qtyLow) / Math.max(item.quantity, 1)
        : 0.5
      const swing = (item.calories ?? item.perCalories ?? 40) * span
      questions.push({ text: question, impact: dense ? swing * 3 : swing })
    }
  }
  const ranked = questions.filter((question) => question.impact >= 25).sort((a, b) => b.impact - a.impact)
  const seen = new Set<string>()
  const unique: string[] = []
  for (const question of ranked) {
    const subject = questionSubject(question.text)
    if (seen.has(subject)) continue
    seen.add(subject)
    unique.push(question.text)
    if (unique.length === 2) break
  }
  return unique
}

/** "How much butter was used?" and "How much butter is under the toppings?" are one question. */
function questionSubject(text: string): string {
  const how = /^how much (.+?)(?:\s+was|\s+is|\s+are|\?|$)/i.exec(text.trim())
  if (how?.[1]) return how[1].toLowerCase().replace(/^(?:the|a|an)\s+/, '')
  const confirm = /^confirm (.+?)\??$/i.exec(text.trim())
  if (confirm?.[1]) return confirm[1].toLowerCase()
  return text.trim().toLowerCase()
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
      const gap = Math.abs(item.calories - atwater)
      if (gap / item.calories > 0.15 && gap > 50) {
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
  const matched = tokens.filter((token) => names.some((name) => namesShare(name, token) || name.toLowerCase().includes(token)))
  return matched.length / tokens.length
}

const PREPARED_DISH = /mac|pasta|casserole|lasagna|rice|potato|stew|soup|chili|oatmeal|yogurt|bean|vegetable|salad/
const DENSE_FOOD = /oil|butter|nut|sugar|honey|mayo|mayonnaise|chocolate|shortening/

/** kcal per cup or per gram that cannot be a confident match for this kind of food. */
export function portionPlausibility(item: CaptureItem): string | null {
  if (item.recordType !== 'food' || item.calories == null || item.calories <= 0) return null
  if (item.confirmedLabel || item.nutritionSource === 'label') return null
  const name = item.name.toLowerCase()
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  const unit = (item.unit || '').toLowerCase()
  const portion = (item.portion || '').toLowerCase()
  const cup = unit === 'cup' || /\bcups?\b/.test(portion)
  if (cup && !DENSE_FOOD.test(name)) {
    const perCup = item.calories / quantity
    const prepared = PREPARED_DISH.test(name)
    const limit = prepared ? 650 : 900
    if (perCup > limit) return `${item.name} is ${Math.round(perCup)} kcal per cup, far above a typical ${prepared ? 'prepared ' : ''}cup. Confirm the serving before treating this as exact.`
  }
  if ((unit === 'g' || unit === 'gram') && quantity >= 1) {
    const perGram = item.calories / quantity
    if (perGram > 9) return `${item.name} is ${Math.round(perGram * 10) / 10} kcal per gram, above pure fat. Confirm the serving before treating this as exact.`
  }
  if (item.protein != null && item.protein > 0) {
    const share = (item.protein * 4) / item.calories
    const limit = proteinShareCeiling(name)
    if (share > limit) {
      return `${item.name} is ${Math.round(item.protein)} g protein for ${Math.round(item.calories)} kcal, far too much protein for this kind of food. Confirm the match before treating this as exact.`
    }
  }
  return null
}

/** The matched food's own protein share, with room for a variety. A name rule is only the fallback. */
function proteinShareCeiling(name: string): number {
  const food = matchGeneric(name)
  if (food && food.per100.calories > 0) {
    const expected = (food.per100.protein * 4) / food.per100.calories
    return Math.min(1.05, Math.max(expected + 0.15, expected * 1.75))
  }
  return proteinShareLimit(name)
}

function proteinShareLimit(name: string): number {
  if (/apple|banana|orange|pineapple|melon|watermelon|cantaloupe|peach|pear|mango|berr|grape|fruit|juice/.test(name) && !/passion/.test(name)) return 0.2
  if (/peanut|nut butter|cheese|yogurt|egg|chicken|beef|meat|whey|protein/.test(name)) return 1.05
  if (/oil|(?<!nut )butter|sugar|honey|syrup/.test(name)) return 0.08
  if (/lettuce|spinach|kale|greens|salad|vegetable|broccoli|carrot/.test(name)) return 0.4
  if (/rice|potato|bread|oat|granola|pasta|quinoa/.test(name)) return 0.3
  return 1.05
}

/** A plate whose names are fruit but whose protein matches meat or a bad unit. */
export function fruitPlateProteinQuestion(items: CaptureItem[]): string | null {
  const foods = items.filter((item) => item.recordType === 'food' && (item.calories ?? 0) > 0)
  if (foods.length < 2 || !foods.every((item) => proteinShareLimit(item.name.toLowerCase()) <= 0.2)) return null
  const calories = foods.reduce((sum, item) => sum + (item.calories ?? 0), 0)
  const protein = foods.reduce((sum, item) => sum + (item.protein ?? 0), 0)
  if (calories < 80 || protein * 4 / calories <= 0.2) return null
  return `This looks like fruit, but it is ${Math.round(protein)} g protein for ${Math.round(calories)} kcal. Confirm the foods before treating this as exact.`
}

/** A bad database match stays visible, but it is a question rather than a confident USDA row. */
export function flagImplausible(item: CaptureItem): CaptureItem {
  const note = portionPlausibility(item)
  if (!note) return item
  const questions = [item.questions, note].filter(Boolean).join('; ')
  const confident = item.nutritionSource === 'usda' || item.nutritionSource === 'brand'
  return { ...item, confidence: Math.min(item.confidence, 0.4), questions, nutritionSource: confident ? 'estimate' : item.nutritionSource }
}

export function suggestPlanMeal(photo: CaptureItem[], meals: { slot: MealType; name: string; ingredients: string[] }[], slot: MealType): { slot: MealType; name: string; ingredients: string[] } | null {
  let best: { meal: { slot: MealType; name: string; ingredients: string[] }; score: number } | null = null
  for (const meal of meals) {
    const ingredients = meal.ingredients.length ? meal.ingredients : meal.name.split(/\s+/)
    const hits = ingredients.filter((ingredient) => photo.some((item) => namesShare(item.name, ingredient))).length
    const overlap = hits / Math.max(1, ingredients.length)
    if (overlap < 0.75) continue
    const score = overlap + (meal.slot === slot ? 0.01 : 0)
    if (!best || score > best.score) best = { meal, score: overlap }
  }
  if (!best || best.score < 0.75) return null
  return best.meal
}

/** A known dish such as mac and cheese stays one item. "Yogurt with strawberries and granola" becomes one item per food. */
export function separateVisibleFoods(item: CaptureItem): CaptureItem[] {
  if (item.recordType !== 'food') return [item]
  const text = item.name.trim()
  const known = matchGeneric(text)
  if (known?.names.some((alias) => stem(alias) === stem(text))) return [item]
  const pieces = text.split(/\s*(?:,|&|\bwith\b|\band\b)\s*/i).map((part) => part.trim()).filter((part) => part.length > 1)
  if (pieces.length < 2) return [item]
  const matched = pieces.filter((part) => matchGeneric(part))
  if (matched.length < 2) return [item]
  return matched.map((name, index) => ({
    ...item,
    name,
    form: index === 0 && /yogurt|oat|rice/i.test(name) ? 'base' : 'topping',
    quantity: undefined,
    unit: undefined,
    portion: undefined,
    sizeClass: undefined,
    plateFraction: undefined,
    visibleCount: undefined,
    qtyLow: undefined,
    qtyHigh: undefined,
    calories: undefined,
    protein: undefined,
    carbs: undefined,
    fat: undefined,
    caloriesLow: undefined,
    caloriesHigh: undefined,
  }))
}

const PLATE_KCAL_CONFIRM = 2500

/** Above 9 kcal/g, or calories that disagree with 4P+4C+9F by more than 25%. A label is left alone. */
export function impossibleReason(item: CaptureItem): string | null {
  if (item.recordType !== 'food' || item.calories == null || item.calories <= 0) return null
  if (item.confirmedLabel || item.nutritionSource === 'label') return null
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  const unit = (item.unit || '').toLowerCase()
  if ((unit === 'g' || unit === 'gram' || unit === 'grams') && quantity >= 1 && item.calories / quantity > 9) {
    const perGram = Math.round((item.calories / quantity) * 10) / 10
    return `${item.name} is ${perGram} kcal per gram, which is impossible. Edit or remove it before logging.`
  }
  const atwater = (item.protein ?? 0) * 4 + (item.carbs ?? 0) * 4 + (item.fat ?? 0) * 9
  if (item.calories > 40 && atwater > 0 && Math.abs(item.calories - atwater) / item.calories > 0.25) {
    return `${item.name} calories don't match its protein, carbs, and fat. Edit or remove it before logging.`
  }
  return null
}

/** Impossible items block Confirm and log. A plate over 2,500 kcal needs an explicit yes. */
export function confirmBlock(items: CaptureItem[], plateConfirmed: boolean): { impossible: boolean; plate: boolean; message: string | null } {
  const reason = items.map(impossibleReason).find((item): item is string => Boolean(item)) ?? null
  if (reason) return { impossible: true, plate: false, message: reason }
  const total = items.filter((item) => item.recordType === 'food' || item.recordType === 'drink').reduce((sum, item) => sum + (item.calories ?? 0), 0)
  if (total > PLATE_KCAL_CONFIRM && !plateConfirmed) {
    return { impossible: false, plate: true, message: `This photo is ${Math.round(total).toLocaleString('en-US')} kcal. Confirm that total before logging.` }
  }
  return { impossible: false, plate: false, message: null }
}

export function itemFlags(item: CaptureItem): string[] {
  const flags: string[] = []
  if (item.needsInfo || (item.notes ?? '').includes("couldn't be matched")) flags.push(`${item.name} couldn't be matched; pick a type`)
  if (item.form === 'base' && item.unit === 'cup' && (item.quantity ?? 1) < 0.75) flags.push('Portion looks unusually small for a bowl base')
  const odd = portionPlausibility(item)
  if (odd) flags.push(odd)
  if (item.calories != null && item.calories > 40 && !item.confirmedLabel && item.nutritionSource !== 'label') {
    const atwater = (item.protein ?? 0) * 4 + (item.carbs ?? 0) * 4 + (item.fat ?? 0) * 9
    const gap = Math.abs(item.calories - atwater)
    if (item.protein != null && gap / item.calories > 0.15 && gap > 50) flags.push('Calories don\'t match macros')
  }
  return flags
}

export function excludedItemCount(items: CaptureItem[]): number {
  return items.filter((item) => item.recordType === 'food' && (item.needsInfo || item.calories == null)).length
}

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 }

function leadingQuantity(text: string): { quantity: number; rest: string } | null {
  const match = /^(?:actually\s+)?(?:i\s+had\s+)?(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|half)\s+(.+)$/i.exec(text.trim())
  if (!match) return null
  const quantity = WORDS[match[1].toLowerCase()] ?? Number(match[1])
  return { quantity, rest: match[2] }
}

function captureParts(items: CaptureItem[]): PlatePart[] {
  return items.filter((item) => item.recordType === 'food' || item.recordType === 'drink').map((item) => ({
    name: item.name,
    role: item.recordType === 'drink' ? 'drink' : /sauce|cream|dressing|mayo|butter|oil/i.test(item.name) ? 'sauce' : 'item',
    calories: item.calories ?? 0,
    protein: item.protein,
  }))
}

/** Lowercase, drop punctuation, and remove a false start such as "Actually," or "oh wait". "no butter" stays a removal. */
export function normalizeSpoken(text: string): string {
  let raw = text.toLowerCase()
    .replace(/[.?!;]+(?=\s|$)/g, ' and ')
    .replace(/[^a-z0-9\s/.]/g, ' ')
    .replace(/(?<!\d)\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  for (let guard = 0; guard < 6; guard += 1) {
    const filler = /^(?:actually|oh|wait|um|sorry)\s+/.exec(raw)
    if (filler) {
      raw = raw.slice(filler[0].length).trim()
      continue
    }
    if (/^no\s+/.test(raw)) {
      const rest = raw.replace(/^no\s+/, '')
      if (/^(?:make that|make it|i\b|ate\b|half\b|add\b|remove\b)/.test(rest)) {
        raw = rest
        continue
      }
    }
    break
  }
  return raw
}

function splitClauses(raw: string): string[] {
  return raw.split(/\s+\band\b\s+/i).map((part) => part.replace(/^(?:and|also)\s+/, '').trim()).filter(Boolean)
}

function wordQuantity(token: string): number | null {
  const value = WORDS[token.toLowerCase()] ?? Number(token)
  return Number.isFinite(value) ? value : null
}

/** One matching food or drink. Several matches, or none, are not a deterministic edit. */
function findOneItem(items: CaptureItem[], name: string): number | null {
  const needle = name.trim().toLowerCase().replace(/^(the|my|a|an)\s+/, '')
  if (!needle) return null
  const hits = items.flatMap((item, index) => {
    if (item.recordType !== 'food' && item.recordType !== 'drink') return []
    const label = item.name.toLowerCase()
    const hit = label === needle || label.includes(needle) || needle.includes(label) || namesShare(label, needle)
    return hit ? [index] : []
  })
  return hits.length === 1 ? hits[0] ?? null : null
}

function halfAll(items: CaptureItem[]): CaptureItem[] {
  return items.map((item) => {
    const next = applyPortion(item, (item.quantity && item.quantity > 0 ? item.quantity : 1) / 2)
    if (item.calories != null && item.quantity && item.quantity > 0) next.calories = Math.round(item.calories / 2)
    if (item.caloriesLow != null && item.caloriesHigh != null && Math.abs(item.caloriesHigh - item.caloriesLow) < 0.05 && next.calories != null) {
      next.caloriesLow = next.calories
      next.caloriesHigh = next.calories
    }
    return next
  })
}

/** A single clause. Null means this clause is not a sure edit. */
function applyClause(clause: string, items: CaptureItem[]): CaptureItem[] | null {
  const raw = clause.trim().toLowerCase()
  const itemHalf = /^(?:i\s+)?(?:only\s+)?ate\s+half(?:\s+of)?\s+(?:the|my)\s+(.+)$/.exec(raw)
    ?? /^half(?:\s+of)?\s+(?:the|my)\s+(.+)$/.exec(raw)
  if (itemHalf?.[1]) {
    const index = findOneItem(items, itemHalf[1])
    if (index == null) return null
    const current = items[index]
    if (!current) return null
    const next = applyPortion(current, (current.quantity && current.quantity > 0 ? current.quantity : 1) / 2)
    if (current.calories != null) next.calories = Math.round(current.calories / 2)
    if (current.caloriesLow != null && current.caloriesHigh != null && Math.abs(current.caloriesHigh - current.caloriesLow) < 0.05 && next.calories != null) {
      next.caloriesLow = next.calories
      next.caloriesHigh = next.calories
    }
    const copy = items.slice()
    copy[index] = next
    return copy
  }
  if (/^(?:i\s+)?only ate half$|^ate half$|^i ate half$|^half$/.test(raw)) return halfAll(items)
  const setTo = /^(?:actually\s+)?(?:make that|make it|actually)\s+(\d+|one|two|three|four|five|six)\s+(.+)$/.exec(raw)
  if (setTo?.[1] && setTo[2]) {
    const quantity = wordQuantity(setTo[1])
    const index = quantity == null ? null : findOneItem(items, setTo[2])
    if (quantity == null || index == null) return null
    const current = items[index]
    if (!current) return null
    const copy = items.slice()
    copy[index] = applyPortion(current, quantity)
    return copy
  }
  const dropped = /^no\s+(?:the\s+|my\s+)?(.+)$/.exec(raw)
  if (dropped?.[1]) {
    const index = findOneItem(items, dropped[1])
    if (index == null) return null
    return items.filter((_, itemIndex) => itemIndex !== index)
  }
  return null
}

/** Deterministic edits to the open draft. Does not create a second meal. */
export function applyCorrection(
  text: string,
  items: CaptureItem[],
  memory?: PortionMemory | null,
  today = '2026-12-14',
  savedMeals: { name: string; items: { name: string; quantity: number; unit: string; calories: number; protein?: number; carbs?: number; fat?: number }[] }[] = [],
): { items: CaptureItem[]; note: string; resolved: boolean } {
  const raw = normalizeSpoken(text)
  if (!raw) return { items, note: '', resolved: true }
  const clauses = splitClauses(raw)
  const clauseShaped = (clause: string) => /half|make that|make it|^actually\s+(?:\d|one|two|three|four|five|six)\b|^no\s+/.test(clause)
  if (clauses.length > 1 && clauses.some(clauseShaped)) {
    if (!clauses.every(clauseShaped)) return { items, note: '', resolved: false }
    let next = items
    for (const clause of clauses) {
      const step = applyClause(clause, next)
      if (!step) return { items, note: '', resolved: false }
      next = step
    }
    return { items: next, note: 'Updated this draft.', resolved: true }
  }
  const single = applyClause(raw, items)
  if (single) return { items: single, note: 'Updated this draft.', resolved: true }
  if (/^remove\b/.test(raw)) {
    const target = raw.replace(/^remove\s+(the\s+)?/, '')
    const kept = new Set(withoutPart(captureParts(items), target).map((part) => part.name.toLowerCase()))
    const next = items.filter((item) => item.recordType !== 'food' && item.recordType !== 'drink' ? true : kept.has(item.name.toLowerCase()))
    return { items: next, note: next.length === items.length ? 'Nothing matched that name.' : 'Removed from this draft.', resolved: next.length !== items.length }
  }
  if (/yesterday/.test(raw)) {
    const date = shiftDay(today, -1)
    const meal = /dinner/.test(raw) ? 'dinner' : /lunch/.test(raw) ? 'lunch' : /breakfast/.test(raw) ? 'breakfast' : undefined
    return { items: items.map((item) => ({ ...item, date, meal: meal ?? item.meal })), note: 'Moved this draft.', resolved: true }
  }
  if (/another egg|add an egg/.test(raw)) {
    const index = items.findIndex((item) => /\beggs?\b/i.test(item.name) && !/eggplant/i.test(item.name))
    if (index >= 0) {
      const current = items[index]
      const next = applyPortion(current, (current.quantity && current.quantity > 0 ? current.quantity : 1) + 1)
      const copy = items.slice()
      copy[index] = next
      return { items: copy, note: 'Added an egg.', resolved: true }
    }
    const added = resolveCaptureItem({ recordType: 'food', name: 'egg', basis: 'estimate', confidence: 0.8, quantity: 1, unit: 'each', portionLocked: true })
    return { items: [...items, added], note: 'Added an egg.', resolved: true }
  }
  if (/peanut butter/.test(raw) && /forgot|add/.test(raw)) {
    if (items.some((item) => /peanut/i.test(item.name))) return { items, note: 'Peanut butter is already on this draft.', resolved: true }
    const added = resolveCaptureItem({ recordType: 'food', name: 'peanut butter', basis: 'estimate', confidence: 0.8, quantity: 1, unit: 'tbsp', portionLocked: true })
    return { items: [...items, added], note: 'Added peanut butter.', resolved: true }
  }
  if (/walk/.test(raw) && /minute/.test(raw)) {
    const minutes = Number(/(\d+)\s*minute/.exec(raw)?.[1] ?? 30)
    const walk: CaptureItem = { recordType: 'workout', name: 'Walk', basis: 'estimate', confidence: 0.85, workoutType: 'walk', minutes, quantity: 1, nutritionSource: 'estimate' }
    return { items: [...items, walk], note: 'Added a walk.', resolved: true }
  }
  if (/usual/.test(raw) && /yogurt/.test(raw)) {
    const meal = savedMeals.find((item) => /yogurt/i.test(item.name))
    if (!meal) return { items, note: 'No saved yogurt bowl on this profile.', resolved: true }
    const foods = meal.items.map((item) => ({
      ...resolveCaptureItem({ recordType: 'food', name: item.name, basis: 'estimate', confidence: 0.9, quantity: item.quantity, unit: item.unit, portionLocked: true }),
      nutritionSource: 'saved' as const,
    }))
    return { items: [...items.filter((item) => item.recordType !== 'food'), ...foods], note: 'Used the saved yogurt bowl.', resolved: true }
  }
  if (/coke zero|diet coke/.test(raw) && /^add\b/.test(raw)) {
    return { items: [...items, resolveDrink({ recordType: 'drink', name: 'Coke Zero', basis: 'estimate', confidence: 0.9, drinkKind: 'soda-zero', quantity: 1 })], note: 'Added to this draft.', resolved: true }
  }
  if (/usual protein powder/.test(raw)) {
    const usual = memory?.usual.find((row) => row.match.toLowerCase().includes('protein'))
    const powder = resolveCaptureItem({ recordType: 'food', name: 'protein powder', basis: 'estimate', confidence: 0.8, quantity: usual?.quantity ?? 1, unit: usual?.unit ?? 'scoop', nutritionSource: 'saved' }, memory)
    return { items: [...items.filter((item) => !/protein powder/i.test(item.name)), { ...powder, nutritionSource: 'saved' }], note: 'Used the saved protein powder.', resolved: true }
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
      return { items: copy, note: 'Updated this draft.', resolved: true }
    }
    const added = resolveCaptureItem({ recordType: 'food', name: rest, basis: 'estimate', confidence: 0.7, quantity: parsed.quantity, unit }, memory)
    return { items: [...items, added], note: 'Added to this draft.', resolved: true }
  }
  return { items, note: 'That note needs a clearer quantity or name.', resolved: false }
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

/** Keep portions this profile already saved. Defaults fill only the gaps. */
export function mergePortionMemory(profileId: string, defaults: UsualPortion[]): PortionMemory {
  const current = readPortionMemory(profileId)
  const key = (row: UsualPortion) => `${row.match.trim().toLowerCase()}|${row.slot ?? ''}`
  const saved = new Set(current.usual.map(key))
  return { profileId, usual: [...current.usual, ...defaults.filter((row) => !saved.has(key(row)))] }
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
