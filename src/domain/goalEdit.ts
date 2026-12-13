import type { GoalKind, Units } from './types.ts'
import { cmToIn, inToCm, kgToLb, lbToKg, mlToOz, ozToMl, round1 } from './units.ts'

export function goalToInput(kind: GoalKind, value: number | undefined, units: Units): string {
  if (value == null || Number.isNaN(value)) return ''
  if (kind === 'weight') return String(round1(units === 'us' ? kgToLb(value) : value))
  if (kind === 'waist') return String(round1(units === 'us' ? cmToIn(value) : value))
  if (kind === 'water') return String(Math.round(units === 'us' ? mlToOz(value) : value))
  if (kind === 'body_fat') return String(round1(value))
  return String(Math.round(value))
}

export function goalFromInput(kind: GoalKind, raw: string, units: Units): number | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const value = Number(trimmed)
  if (!Number.isFinite(value)) return undefined
  if (kind === 'weight') return units === 'us' ? lbToKg(value) : value
  if (kind === 'waist') return units === 'us' ? inToCm(value) : value
  if (kind === 'water') return units === 'us' ? ozToMl(value) : value
  return value
}

export function goalUnitLabel(kind: GoalKind, units: Units, custom?: string): string {
  if (kind === 'weight') return units === 'us' ? 'lb' : 'kg'
  if (kind === 'waist') return units === 'us' ? 'in' : 'cm'
  if (kind === 'water') return units === 'us' ? 'oz' : 'ml'
  if (kind === 'body_fat') return '%'
  if (kind === 'calories') return 'cal'
  if (kind === 'protein') return 'g'
  if (kind === 'steps') return 'steps'
  if (kind === 'workouts_per_week') return 'days'
  if (kind === 'night_snacks' || kind === 'no_soda') return 'count'
  return custom || ''
}
