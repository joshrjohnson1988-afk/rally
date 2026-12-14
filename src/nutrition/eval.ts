import type { CaptureItem } from '../capture/protocol.ts'
import { mealKcal, mealProtein, resolveCaptureItem } from './engine.ts'

export interface EvalIngredient {
  name: string
  /** Weighed grams from the dataset. Clarification uses this as the portion. */
  grams?: number
  quantity?: number
  kcal?: number
  protein?: number
}

export interface ErrorStats {
  median: number | null
  mean: number | null
}

/** Absolute error. Median and mean are both of the absolute values. */
export function errorStats(values: number[]): ErrorStats {
  if (!values.length) return { median: null, mean: null }
  const absolute = values.map((value) => Math.abs(value)).sort((a, b) => a - b)
  const mid = Math.floor(absolute.length / 2)
  const median = absolute.length % 2 ? absolute[mid] : (absolute[mid - 1] + absolute[mid]) / 2
  const mean = absolute.reduce((sum, value) => sum + value, 0) / absolute.length
  return { median: round1(median), mean: round1(mean) }
}

/** Absolute error as a percent of the reference value. */
export function percentError(errors: number[], truths: number[]): ErrorStats {
  const percents = errors.map((error, index) => {
    const truth = Math.abs(truths[index] ?? 0)
    return truth > 0 ? (Math.abs(error) / truth) * 100 : 0
  })
  return errorStats(percents)
}

/**
 * The clarified plate is the dataset's ingredient list and weighed grams, filled by the same
 * nutrition code as a photo. An ingredient Rally cannot match keeps that ingredient's published
 * calories so a missing herb does not become 120 kcal per gram.
 */
export function clarifyFromIngredients(items: EvalIngredient[]): { items: CaptureItem[]; unmatched: number; matchedKcalError: number; matchedProteinError: number } {
  let unmatched = 0
  let matchedRallyKcal = 0
  let matchedDatasetKcal = 0
  let matchedRallyProtein = 0
  let matchedDatasetProtein = 0
  const clarified = items.map((row) => {
    const grams = row.grams && row.grams > 0 ? row.grams : null
    const quantity = grams ?? (row.quantity && row.quantity > 0 ? row.quantity : 1)
    const resolved = resolveCaptureItem({
      recordType: 'food',
      name: row.name,
      basis: 'estimate',
      confidence: 0.9,
      quantity,
      unit: grams ? 'g' : 'each',
      portionLocked: true,
    })
    if (!resolved.needsInfo) {
      matchedRallyKcal += resolved.calories ?? 0
      matchedDatasetKcal += row.kcal ?? 0
      matchedRallyProtein += resolved.protein ?? 0
      matchedDatasetProtein += row.protein ?? 0
      return resolved
    }
    unmatched += 1
    if (row.kcal == null) return resolved
    return { ...resolved, calories: row.kcal, protein: row.protein ?? resolved.protein }
  })
  return {
    items: clarified,
    unmatched,
    matchedKcalError: round1(matchedRallyKcal - matchedDatasetKcal),
    matchedProteinError: round1(matchedRallyProtein - matchedDatasetProtein),
  }
}

export function plateErrors(items: CaptureItem[], mealKcalTruth: number, mealProteinTruth: number): { kcal: number; protein: number } {
  return {
    kcal: mealKcal(items) - mealKcalTruth,
    protein: round1(mealProtein(items) - mealProteinTruth),
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}
