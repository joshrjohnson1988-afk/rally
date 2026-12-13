import { activityFactor, calorieFloor, mifflinBmr } from './nutrition.ts'
import type { ActivityLevel, Direction, Sex } from './types.ts'
import { cmToIn, kgToLb, roundTo } from './units.ts'

/** US Navy circumference formula. Inputs are centimeters. Women need hips. */
export function navyBodyFatPercent(input: {
  sex: Sex
  heightCm: number
  neckCm: number
  waistCm: number
  hipsCm?: number
}): number | null {
  if (input.heightCm <= 0 || input.neckCm <= 0 || input.waistCm <= 0) return null
  const height = cmToIn(input.heightCm)
  const neck = cmToIn(input.neckCm)
  const waist = cmToIn(input.waistCm)
  if (height <= 0 || neck <= 0) return null
  let denominator: number
  if (input.sex === 'female') {
    if (input.hipsCm == null || input.hipsCm <= 0) return null
    const hips = cmToIn(input.hipsCm)
    const circumference = waist + hips - neck
    if (circumference <= 0) return null
    denominator = 1.29579 - 0.35004 * Math.log10(circumference) + 0.221 * Math.log10(height)
  } else {
    const circumference = waist - neck
    if (circumference <= 0) return null
    denominator = 1.0324 - 0.19077 * Math.log10(circumference) + 0.15456 * Math.log10(height)
  }
  if (denominator <= 0) return null
  const percent = 495 / denominator - 450
  if (!Number.isFinite(percent) || percent < 2 || percent > 70) return null
  return Math.round(percent * 10) / 10
}

export function bodyMassIndex(weightKg: number, heightCm: number): number | null {
  if (weightKg <= 0 || heightCm <= 0) return null
  const meters = heightCm / 100
  return Math.round((weightKg / (meters * meters)) * 10) / 10
}

export interface MeasurementTargets {
  bmr: number
  tdee: number
  calorieTarget: number
  proteinTarget: number
  weeklyLossLb: number
  atFloor: boolean
  rationale: string
}

/**
 * Targets from the latest body check-in.
 * A loss goal is paced from the timeline and never faster than 1.5 lb/week.
 * Calories never go under the sex-specific floor. Protein is 0.9 g per lb of goal weight
 * (the middle of the 0.8–1.0 g/lb range), or 0.8 g/lb of current weight when there is no goal weight.
 */
export function targetsFromMeasurement(input: {
  sex: Sex
  age: number
  heightCm: number
  weightKg: number
  activity: ActivityLevel
  goalWeightKg?: number
  direction?: Direction
  weeks?: number
}): MeasurementTargets {
  const bmr = Math.round(mifflinBmr(input.sex, input.weightKg, input.heightCm, input.age))
  const tdee = Math.round(bmr * activityFactor(input.activity))
  const currentLb = kgToLb(input.weightKg)
  const goalLb = input.goalWeightKg != null ? kgToLb(input.goalWeightKg) : undefined
  let weeklyLossLb = 0
  let rationale = 'Maintenance from your latest weight and activity.'
  if (input.direction === 'decrease' && goalLb != null && goalLb < currentLb) {
    const weeks = input.weeks && input.weeks > 0 ? input.weeks : 0
    const pace = weeks > 0 ? (currentLb - goalLb) / weeks : 1.25
    weeklyLossLb = Math.min(Math.max(pace, 0), 1.5)
    rationale = weeks > 0
      ? `Paced toward ${Math.round(goalLb)} lb over ${weeks} weeks.`
      : 'About 1.25 lb a week, the middle of a 1–1.5 lb loss.'
    if (pace > 1.5) rationale += ' Capped at 1.5 lb per week.'
  } else if (input.direction === 'increase' && goalLb != null && goalLb > currentLb) {
    weeklyLossLb = -0.5
    rationale = 'A small surplus, about 0.5 lb a week.'
  }
  const floor = calorieFloor(input.sex)
  let calorieTarget = tdee - weeklyLossLb * 500
  let atFloor = false
  if (calorieTarget < floor) {
    calorieTarget = floor
    atFloor = true
    rationale += ' Held at the safety floor.'
  }
  const proteinBasisLb = goalLb ?? currentLb
  const perLb = goalLb != null ? 0.9 : 0.8
  return {
    bmr,
    tdee,
    calorieTarget: roundTo(calorieTarget, 10),
    proteinTarget: roundTo(proteinBasisLb * perLb, 5),
    weeklyLossLb: Math.round(weeklyLossLb * 100) / 100,
    atFloor,
    rationale,
  }
}

export function targetsDiffer(
  current: { calorieTarget: number; proteinTargetG: number },
  next: { calorieTarget: number; proteinTarget: number },
): boolean {
  return Math.abs(current.calorieTarget - next.calorieTarget) >= 10 || Math.abs(current.proteinTargetG - next.proteinTarget) >= 5
}
