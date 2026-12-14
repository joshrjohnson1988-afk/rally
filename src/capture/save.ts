import { daysBetween } from '../domain/dates.ts'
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
      if (item.bodyFatPct != null) current.bodyFatPct = item.bodyFatPct
    } else {
      if (item.bodyFatPct != null) current.bodyFatPct = item.bodyFatPct
      if (item.waistIn != null) current.waistIn = item.waistIn
    }
    if (item.notes) current.note = [current.note, item.notes].filter(Boolean).join(' ')
    if (item.basis === 'extracted') current.source = 'ai-extracted'
    byDate.set(key, current)
  }
  const scales = [...byDate.values()].filter((scale) => scale.weight != null || scale.bodyFatPct != null || scale.waistIn != null)
  return { scales, others }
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
