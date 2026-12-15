import { daysBetween } from '../domain/dates.ts'
import { editorServingCount } from '../food/model.ts'
import type { Units } from '../domain/types.ts'
import { displayWeightToKg } from '../domain/units.ts'
import type { CaptureItem } from './protocol.ts'

export function isDuplicateImage(hash: string, seen: readonly string[]): boolean {
  return hash.length > 0 && seen.includes(hash)
}

export function isDuplicateFingerprint(fingerprint: string, seen: readonly string[]): boolean {
  return fingerprint.length > 0 && seen.includes(fingerprint)
}

/** A typed number that appears in the sentence can stay extracted. Everything else from text is an estimate. */
export function basisFromText(item: CaptureItem, text: string): CaptureItem['basis'] {
  const values = [item.calories, item.weightLb, item.weightKg, item.steps, item.minutes, item.bodyFatPct, item.amountMl]
  const typed = values.some((value) => value != null && (text.includes(String(value)) || text.includes(value.toFixed(1))))
  return typed && item.basis === 'extracted' ? 'extracted' : 'estimate'
}

export function settleFutureDate(item: CaptureItem, today: string): { item: CaptureItem; futureDate?: string } {
  const settled = settleCaptureDate(item, today)
  return { item: settled.item, futureDate: settled.futureDate }
}

/** Scale a leading count ("about 3 eggs") by quantity. Drop the text when it has no count to scale. */
export function scalePortion(portion: string | undefined, quantity: number, portionFor = 1): string | undefined {
  const text = portion?.trim()
  if (!text) return undefined
  const base = portionFor > 0 ? portionFor : 1
  const match = /^(about\s+)?(\d+(?:\.\d+)?)(\s+\S.*)$/i.exec(text)
  if (!match) return Math.abs(quantity - base) < 0.001 ? text : undefined
  const scaled = Number(match[2]) * (quantity / base)
  const shown = shownAmount(scaled)
  return `${match[1] ?? ''}${shown}${match[3]}`
}

/** Amount and calories on a drink row. The word "drink" is not a substitute for either. */
export function drinkSummary(item: { amountMl?: number; calories?: number; portion?: string; quantity?: number; unit?: string }): string {
  const parts: string[] = []
  if (item.amountMl != null && item.amountMl > 0) parts.push(`${Math.round(item.amountMl)} ml`)
  else if (item.quantity != null && item.quantity > 0 && item.unit) {
    const plural = item.quantity > 1.05 && item.unit === 'cup'
    parts.push(`${shownAmount(item.quantity)} ${item.unit}${plural ? 's' : ''}`)
  } else if (item.portion) parts.push(item.portion)
  if (item.calories != null) parts.push(`${Math.round(item.calories)} kcal`)
  return parts.join(' · ')
}

/** One incomplete record still uses Confirm and log. Save ready records is only a mixed multi-record capture. */
export function confirmLabel(itemCount: number, readyCount: number): 'Confirm and log' | 'Save ready records' {
  if (itemCount > 1 && readyCount > 0 && readyCount < itemCount) return 'Save ready records'
  return 'Confirm and log'
}

export function confirmHint(items: { needsDate?: boolean; futureDate?: string; staleDate?: string }[]): string | null {
  if (!items.some((item) => item.needsDate || item.futureDate || item.staleDate)) return null
  if (items.length === 1 && items[0]?.needsDate && !items[0].futureDate && !items[0].staleDate) return 'Pick a date'
  return 'Choose a date above before logging.'
}

export function unrecognizedCaptureMessage(kind: string, itemCount: number, textSource: boolean): string | null {
  if (kind !== 'unknown' && itemCount > 0) return null
  return textSource
    ? "Couldn't find food, a scale, or a workout in this note."
    : "Couldn't find food, a scale, or a workout in this image."
}

function shownAmount(quantity: number): string {
  const known: [number, string][] = [[0.125, '1/8'], [0.25, '1/4'], [0.5, '1/2'], [0.75, '3/4'], [1.5, '1 1/2']]
  const hit = known.find(([value]) => Math.abs(quantity - value) < 0.02)
  if (hit) return hit[1]
  return Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 100) / 100)
}

export function servingSummary(item: { portion?: string; quantity?: number; calories?: number; perCalories?: number; portionFor?: number; unit?: string }): string {
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  const shownPortion = item.portion?.trim()
  if (item.unit && shownPortion) {
    const count = editorServingCount(quantity, shownPortion)
    if (Math.abs(count - quantity) < 0.02 && count > 1.05) {
      return `${count} × ${shownPortion}${item.calories != null ? ` · ${Math.round(item.calories)} kcal` : ''}`
    }
  }
  if (item.unit) {
    const plural = quantity > 1.05 && item.unit === 'cup'
    return `${shownAmount(quantity)} ${item.unit}${plural ? 's' : ''}${item.calories != null ? ` · ${Math.round(item.calories)} kcal` : ''}`
  }
  if (item.perCalories == null || item.calories == null) return scalePortion(item.portion, quantity, item.portionFor ?? quantity) ?? ''
  const noun = quantity === 1 ? 'serving' : 'servings'
  const scaledPortion = scalePortion(item.portion, quantity, item.portionFor ?? 1)
  return `${shownAmount(quantity)} ${noun} × ${Math.round(item.perCalories)} cal = ${Math.round(item.calories)} cal${scaledPortion ? ` (${scaledPortion})` : ''}`
}

/** A plate photo fills the frame. A screenshot must stay fully visible. */
export function previewFit(items: { recordType: string }[]): 'cover' | 'contain' {
  return items.length > 0 && items.every((item) => item.recordType === 'food' || item.recordType === 'drink') ? 'cover' : 'contain'
}

export interface FoodBase {
  quantity: number
  portionFor: number
  perCalories?: number
  perProtein?: number
  perCarbs?: number
  perFat?: number
  perLow?: number
  perHigh?: number
}

/** Model calories are the total for the stated quantity, not a per-serving number to multiply again. */
export function foodBaseFromTotal(item: { calories?: number; protein?: number; carbs?: number; fat?: number; caloriesLow?: number; caloriesHigh?: number; quantity?: number }): FoodBase {
  const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
  const per = (value?: number) => value == null ? undefined : value / quantity
  return {
    quantity,
    portionFor: quantity,
    perCalories: per(item.calories),
    perProtein: per(item.protein),
    perCarbs: per(item.carbs),
    perFat: per(item.fat),
    perLow: per(item.caloriesLow),
    perHigh: per(item.caloriesHigh),
  }
}

export function totalsFromBase(base: FoodBase, quantity: number): { quantity: number; calories?: number; protein?: number; carbs?: number; fat?: number; caloriesLow?: number; caloriesHigh?: number } {
  const scale = (value?: number) => value == null ? undefined : Math.round(value * quantity * 10) / 10
  return {
    quantity,
    calories: scale(base.perCalories),
    protein: scale(base.perProtein),
    carbs: scale(base.perCarbs),
    fat: scale(base.perFat),
    caloriesLow: scale(base.perLow),
    caloriesHigh: scale(base.perHigh),
  }
}

export function summedCalories(items: { calories?: number }[]): number {
  return Math.round(items.reduce((sum, item) => sum + (item.calories ?? 0), 0) * 10) / 10
}

/** Protein/carb/fat calories disagree with the stated calories by more than 15%. */
export function macroMismatch(item: { calories?: number; protein?: number; carbs?: number; fat?: number }): boolean {
  if (item.calories == null || item.calories <= 0) return false
  if (item.protein == null && item.carbs == null && item.fat == null) return false
  const fromMacros = (item.protein ?? 0) * 4 + (item.carbs ?? 0) * 4 + (item.fat ?? 0) * 9
  const gap = Math.abs(item.calories - fromMacros)
  return gap / item.calories > 0.15 && gap > 50
}

export function captureFlags(items: { confidence?: number; date?: string; recordType?: string; calories?: number; protein?: number; carbs?: number; fat?: number }[]): string[] {
  const flags: string[] = []
  if (items.some((item) => (item.confidence ?? 1) < 0.5)) flags.push('Low confidence. Check this before logging.')
  const dates = new Set(items.map((item) => item.date).filter((date): date is string => Boolean(date)))
  if (dates.size > 1) flags.push('More than one date. Pick the one you want.')
  if (items.some((item) => item.recordType === 'food' && macroMismatch(item))) flags.push('Calories and macros do not agree. Correct one of them.')
  return flags
}

export function showMealSelector(items: { recordType: string }[]): boolean {
  return items.some((item) => item.recordType === 'food' || item.recordType === 'drink')
}

export interface DateReview {
  date?: string
  fromScreenshot: boolean
  assumedToday: boolean
  needsDate: boolean
  futureDate?: string
  staleDate?: string
}

/** Keep an extracted date in the selector. Future and old dates are flagged for an explicit confirm. */
export function reviewCaptureDate(item: { date?: string; basis: CaptureItem['basis'] }, today: string, textSource: boolean): DateReview {
  if (!item.date) {
    if (textSource || item.basis === 'estimate') return { date: today, fromScreenshot: false, assumedToday: true, needsDate: false }
    return { fromScreenshot: false, assumedToday: false, needsDate: true }
  }
  const settled = settleCaptureDate({ recordType: 'weight', name: 'Date', basis: item.basis, confidence: 1, date: item.date }, today)
  return {
    date: item.date,
    fromScreenshot: true,
    assumedToday: false,
    needsDate: false,
    futureDate: settled.futureDate,
    staleDate: settled.staleDate,
  }
}

/** Future dates save as today unless kept. Dates more than 30 days old are flagged the same way. */
export function settleCaptureDate(item: CaptureItem, today: string): { item: CaptureItem; futureDate?: string; staleDate?: string } {
  if (!item.date || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || item.date === today) return { item }
  if (item.date > today) return { item: { ...item, date: today }, futureDate: item.date }
  if (daysBetween(item.date, today) > 30) return { item: { ...item, date: today }, staleDate: item.date }
  return { item }
}

export function positiveDisplayWeight(value: number | undefined): number | undefined {
  return value != null && Number.isFinite(value) && value > 0 ? value : undefined
}

/** A missing or non-positive request never replaces a real weigh-in, and never becomes 0 kg. */
export function resolvedWeightKg(existingKg: number | undefined, requestedDisplay: number | undefined, units: Units): number | undefined {
  const requested = positiveDisplayWeight(requestedDisplay)
  if (requested != null) return displayWeightToKg(requested, units)
  if (existingKg != null && existingKg > 0) return existingKg
  return undefined
}

export interface ScaleSave {
  date?: string
  /** Display units. Absent when the capture has no positive weight. */
  weight?: number
  bodyFatPct?: number
  /** Muscle mass in the profile's display units. */
  muscle?: number
  waterPct?: number
  /** Bone mass in the profile's display units. */
  bone?: number
  visceralFat?: number
  bmi?: number
  waistIn?: number
  note?: string
  source: 'ai-estimate' | 'ai-extracted'
}

/** Weight and body-fat rows for one date become one check-in. A measurement never supplies the weight. */
export function mergeScaleItems(items: CaptureItem[], units: Units): { scales: ScaleSave[]; others: CaptureItem[] } {
  const others: CaptureItem[] = []
  const byDate = new Map<string, ScaleSave>()
  for (const item of items) {
    if (item.recordType !== 'weight' && item.recordType !== 'measurement') {
      others.push(item)
      continue
    }
    const key = item.date ?? ''
    const current = byDate.get(key) ?? {
      date: item.date,
      source: item.basis === 'extracted' ? 'ai-extracted' as const : 'ai-estimate' as const,
    }
    if (item.recordType === 'weight') {
      const pounds = positiveDisplayWeight(item.weightLb)
      const kilos = positiveDisplayWeight(item.weightKg)
      const display = units === 'us'
        ? (pounds ?? (kilos != null ? kilos * 2.2046226218 : undefined))
        : (kilos ?? (pounds != null ? pounds / 2.2046226218 : undefined))
      if (display != null && display > 0) current.weight = display
      copyScaleExtras(current, item, units)
    } else {
      copyScaleExtras(current, item, units)
      if (item.waistIn != null && item.waistIn > 0) current.waistIn = item.waistIn
    }
    if (item.notes) current.note = [current.note, item.notes].filter(Boolean).join(' ')
    if (item.basis === 'extracted') current.source = 'ai-extracted'
    byDate.set(key, current)
  }
  const scales = [...byDate.values()].filter((scale) => scale.weight != null || scale.bodyFatPct != null || scale.waistIn != null || scale.muscle != null || scale.waterPct != null || scale.bone != null || scale.visceralFat != null || scale.bmi != null)
  return { scales, others }
}

function copyScaleExtras(current: ScaleSave, item: CaptureItem, units: Units) {
  if (item.bodyFatPct != null && item.bodyFatPct > 0) current.bodyFatPct = item.bodyFatPct
  if (item.waterPct != null && item.waterPct > 0) current.waterPct = item.waterPct
  if (item.visceralFat != null && item.visceralFat > 0) current.visceralFat = item.visceralFat
  if (item.bmi != null && item.bmi > 0) current.bmi = item.bmi
  const muscle = displayMass(item.muscleLb, units)
  const bone = displayMass(item.boneLb, units)
  if (muscle != null) current.muscle = muscle
  if (bone != null) current.bone = bone
}

function displayMass(pounds: number | undefined, units: Units): number | undefined {
  if (pounds == null || !(pounds > 0)) return undefined
  return units === 'us' ? pounds : pounds / 2.2046226218
}

/** Names of required fields that are still empty. Save must wait instead of skipping the item. */
export function missingCaptureFields(item: CaptureItem): string[] {
  const missing: string[] = []
  if (item.recordType === 'food' && !(typeof item.calories === 'number' && Number.isFinite(item.calories) && item.calories >= 0)) missing.push('calories')
  if (item.recordType === 'workout' && !(typeof item.minutes === 'number' && Number.isFinite(item.minutes) && item.minutes > 0)) missing.push('minutes')
  if (item.recordType === 'steps' && !(typeof item.steps === 'number' && Number.isFinite(item.steps) && item.steps >= 0)) missing.push('steps')
  if (item.recordType === 'weight' && positiveDisplayWeight(item.weightLb) == null && positiveDisplayWeight(item.weightKg) == null) missing.push('weight')
  if (item.recordType === 'sleep' && !item.bedtime) missing.push('bedtime')
  return missing
}

export function hasScaleExtras(entry: { bodyFatPct?: number; muscleKg?: number; waterPct?: number; boneKg?: number; visceralFat?: number; bmi?: number }): boolean {
  return entry.bodyFatPct != null || entry.muscleKg != null || entry.waterPct != null || entry.boneKg != null || entry.visceralFat != null || entry.bmi != null
}
