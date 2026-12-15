import { addDays, formatHourLabel, formatPrettyDate, weekDates, weekEnd, weekStart } from './dates.ts'
import { bodyMassIndex, navyBodyFatPercent, targetsFromMeasurement } from './bodyMetrics.ts'
import { isNightSnack, waterMl } from './food.ts'
import type { MeasurementEntry, ProfileData, WeightEntry } from './types.ts'
import { formatLength, formatWater, formatWeight, round1 } from './units.ts'

export interface CheckInRow {
  date: string
  weightKg?: number
  bodyFatPct?: number
  muscleKg?: number
  bmi?: number
  waterPct?: number
  boneKg?: number
  visceralFat?: number
  waistCm?: number
  chestCm?: number
  hipsCm?: number
  neckCm?: number
  armCm?: number
  thighCm?: number
}

export function mergeCheckIns(weights: WeightEntry[], measurements: MeasurementEntry[]): CheckInRow[] {
  const byDate = new Map<string, CheckInRow>()
  const row = (date: string) => {
    const existing = byDate.get(date)
    if (existing) return existing
    const created: CheckInRow = { date }
    byDate.set(date, created)
    return created
  }
  for (const weight of weights) {
    const item = row(weight.date)
    if (weight.weightKg > 0) item.weightKg = weight.weightKg
    item.bodyFatPct = weight.bodyFatPct
    item.muscleKg = weight.muscleKg
    item.bmi = weight.bmi
    item.waterPct = weight.waterPct
    item.boneKg = weight.boneKg
    item.visceralFat = weight.visceralFat
  }
  for (const measure of measurements) {
    const item = row(measure.date)
    item.waistCm = measure.waistCm
    item.chestCm = measure.chestCm
    item.hipsCm = measure.hipsCm
    item.neckCm = measure.neckCm
    item.armCm = measure.armCm
    item.thighCm = measure.thighCm
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export function coachSummary(data: ProfileData, today: string): string {
  const units = data.profile.units
  const rows = mergeCheckIns(data.weights, data.measurements)
  const latest = rows.at(-1)
  const lines: string[] = [
    `Rally — ${data.profile.name}`,
    formatPrettyDate(today),
    '',
    'Measurements',
  ]
  if (!latest) {
    lines.push('No check-in yet.')
  } else {
    const start = rows[0]
    const weekCutoff = addDays(latest.date, -7)
    const weekRow = [...rows].reverse().find((row) => row.date <= weekCutoff && row.date !== latest.date)
    pushMeasure(lines, 'Weight', latest.weightKg, start?.weightKg, weekRow?.weightKg, (value) => formatWeight(value, units))
    pushMeasure(lines, 'Waist', latest.waistCm, start?.waistCm, weekRow?.waistCm, (value) => formatLength(value, units))
    pushMeasure(lines, 'Chest', latest.chestCm, start?.chestCm, weekRow?.chestCm, (value) => formatLength(value, units))
    pushMeasure(lines, 'Hips', latest.hipsCm, start?.hipsCm, weekRow?.hipsCm, (value) => formatLength(value, units))
    pushMeasure(lines, 'Neck', latest.neckCm, start?.neckCm, weekRow?.neckCm, (value) => formatLength(value, units))
    pushMeasure(lines, 'Arm', latest.armCm, start?.armCm, weekRow?.armCm, (value) => formatLength(value, units))
    pushMeasure(lines, 'Thigh', latest.thighCm, start?.thighCm, weekRow?.thighCm, (value) => formatLength(value, units))
    if (latest.bodyFatPct != null) lines.push(`Scale body fat: ${round1(latest.bodyFatPct)}%`)
    if (latest.muscleKg != null) lines.push(`Muscle: ${formatWeight(latest.muscleKg, units)}`)
    const bmi = latest.bmi ?? (latest.weightKg != null ? bodyMassIndex(latest.weightKg, data.profile.heightCm) : null)
    if (bmi != null) lines.push(`BMI: ${bmi}`)
    if (latest.weightKg != null && latest.neckCm != null && latest.waistCm != null) {
      const navy = navyBodyFatPercent({
        sex: data.profile.sex,
        heightCm: data.profile.heightCm,
        neckCm: latest.neckCm,
        waistCm: latest.waistCm,
        hipsCm: latest.hipsCm,
      })
      if (navy != null) lines.push(`Navy body fat: ${navy}%`)
    }
    const goal = data.goals.find((item) => item.kind === 'weight' && item.target != null)
    if (latest.weightKg != null) {
      const targets = targetsFromMeasurement({
        sex: data.profile.sex,
        age: data.profile.age,
        heightCm: data.profile.heightCm,
        weightKg: latest.weightKg,
        activity: data.profile.activityLevel,
        goalWeightKg: goal?.target,
        direction: goal?.direction,
        weeks: goal?.horizonWeeks ?? data.program?.lengthWeeks,
      })
      lines.push(
        '',
        'Targets from this check-in',
        `BMR: ${targets.bmr}`,
        `TDEE: ${targets.tdee}`,
        `Calorie target: ${targets.calorieTarget}`,
        `Protein target: ${targets.proteinTarget} g`,
        `Current saved targets: ${data.settings.calorieTarget} cal, ${data.settings.proteinTargetG} g protein`,
      )
    }
  }

  const start = weekStart(today, data.settings.weekStartsOn)
  const end = weekEnd(start)
  const days = weekDates(start).filter((date) => date <= today)
  const workouts = data.workouts.filter((item) => item.date >= start && item.date <= end && item.date <= today)
  const drinks = data.drinks.filter((item) => item.date >= start && item.date <= end && item.date <= today)
  const foods = data.foods.filter((item) => item.date >= start && item.date <= end && item.date <= today)
  const regular = drinks.filter((item) => item.kind === 'soda').length
  const zero = drinks.filter((item) => item.kind === 'soda-zero').length
  const night = foods.filter((item) => isNightSnack(item, data.settings.nightSnackHour)).length
  lines.push(
    '',
    `This week (${days.length} day${days.length === 1 ? '' : 's'} so far)`,
    `Workouts: ${new Set(workouts.map((item) => item.date)).size} day${new Set(workouts.map((item) => item.date)).size === 1 ? '' : 's'}, ${workouts.reduce((sum, item) => sum + item.minutes, 0)} min`,
    `Soda: ${regular} regular, ${zero} zero`,
    `Water: ${formatWater(waterMl(drinks), units)} total`,
    `After ${formatHourLabel(data.settings.nightSnackHour)}: ${night}`,
  )
  return lines.join('\n')
}

function pushMeasure(
  lines: string[],
  label: string,
  current: number | undefined,
  start: number | undefined,
  week: number | undefined,
  format: (value: number) => string,
) {
  if (current == null) return
  const parts = [format(current)]
  if (start != null) parts.push(`start ${format(start)}, ${signed(current - start, format)}`)
  parts.push(week != null ? `last week ${signed(current - week, format)}` : 'last week —')
  lines.push(`${label}: ${parts.join('; ')}`)
}

function signed(delta: number, format: (value: number) => string): string {
  if (Math.abs(delta) < 0.05) return 'no change'
  const text = format(Math.abs(delta))
  return `${delta > 0 ? '+' : '−'}${text}`
}
