import type { ActivityLevel, Direction, Sex } from './types.ts'
import { kgToLb, roundTo } from './units.ts'

export const ACTIVITY_LEVELS: { id: ActivityLevel; label: string; hint: string; factor: number }[] = [
  { id: 'sedentary', label: 'Sedentary', hint: 'Desk day, little exercise', factor: 1.2 },
  { id: 'light', label: 'Light', hint: 'Exercise 1–3 days a week', factor: 1.375 },
  { id: 'moderate', label: 'Moderate', hint: 'Exercise 3–5 days a week', factor: 1.55 },
  { id: 'active', label: 'Active', hint: 'Hard exercise 6–7 days a week', factor: 1.725 },
  { id: 'very', label: 'Very active', hint: 'Physical job or training twice a day', factor: 1.9 },
]

export function activityFactor(level: ActivityLevel): number {
  return ACTIVITY_LEVELS.find((item) => item.id === level)?.factor ?? 1.375
}

/** Mifflin–St Jeor, kilocalories per day. "Other" uses the midpoint of the two constants. */
export function mifflinBmr(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age
  if (sex === 'male') return base + 5
  if (sex === 'female') return base - 161
  return base - 78
}

export function calorieFloor(sex: Sex): number {
  if (sex === 'female') return 1200
  if (sex === 'male') return 1500
  return 1400
}

export interface CalorieSuggestionInput {
  sex: Sex
  weightKg: number
  heightCm: number
  age: number
  activity: ActivityLevel
  weightGoal?: {
    direction: Direction
    startKg: number
    targetKg: number
    weeks: number
  }
}

export interface CalorieSuggestion {
  bmr: number
  maintenance: number
  suggested: number
  rationale: string
  atFloor: boolean
}

export function suggestCalories(input: CalorieSuggestionInput): CalorieSuggestion {
  const bmr = mifflinBmr(input.sex, input.weightKg, input.heightCm, input.age)
  const maintenance = bmr * activityFactor(input.activity)
  const floor = calorieFloor(input.sex)
  let raw = maintenance
  let rationale = 'Maintenance from Mifflin–St Jeor and your activity level.'

  const goal = input.weightGoal
  if (goal && goal.weeks > 0 && goal.startKg !== goal.targetKg) {
    const deltaLb = kgToLb(goal.targetKg) - kgToLb(goal.startKg)
    const daily = (deltaLb * 3500) / (goal.weeks * 7)
    raw = maintenance + daily
    const toward = goal.direction === 'increase' ? 'gain' : 'loss'
    rationale = `Paced for your weight ${toward} over ${goal.weeks} weeks.`
  }

  const minByDeficit = maintenance - 1000
  const maxBySurplus = maintenance + 500
  let suggested = raw
  let atFloor = false
  if (suggested < minByDeficit) {
    suggested = minByDeficit
    rationale += ' Deficit capped at 1,000 calories a day.'
  }
  if (suggested > maxBySurplus) {
    suggested = maxBySurplus
    rationale += ' Surplus capped at 500 calories a day.'
  }
  if (suggested < floor) {
    suggested = floor
    atFloor = true
    rationale += ' Held at a safety floor so the target does not go too low.'
  }

  return {
    bmr: Math.round(bmr),
    maintenance: Math.round(maintenance),
    suggested: roundTo(suggested, 10),
    rationale,
    atFloor,
  }
}

export function suggestProtein(weightKg: number, cutting: boolean): number {
  const perKg = cutting ? 1.8 : 1.6
  return roundTo(weightKg * perKg, 5)
}

export function suggestWaterMl(weightKg: number): number {
  return roundTo(weightKg * 35, 100)
}

export const REGULAR_SODA_CALORIES = 140
export const SODA_CAN_ML = 355
