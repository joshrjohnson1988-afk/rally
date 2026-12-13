import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inToCm, lbToKg, ozToMl } from '../domain/units.ts'
import { decodePayload, encodePayload, materializeSetup, parseSetup } from './setup.ts'

const example = JSON.parse(readFileSync(new URL('../../examples/josh-family-challenge.json', import.meta.url), 'utf8')) as unknown

describe('setup import', () => {
  it('accepts the documented example and computes targets from the profile', () => {
    const parsed = parseSetup(JSON.stringify(example))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const made = materializeSetup(parsed.value, { now: new Date(2026, 11, 16, 9, 0), id: sequence() })
    expect(made.profile.name).toBe('Josh')
    expect(made.profile.sex).toBe('male')
    expect(made.profile.age).toBe(38)
    expect(made.profile.heightCm).toBeCloseTo(71 * 2.54, 4)
    expect(made.profile.dietaryNeeds).toEqual(['gluten-free'])
    expect(made.profile.foodPreferences).toContain('Gluten-free household')
    expect(made.profile.units).toBe('us')
    expect(made.settings.calorieTarget).toBe(2050)
    expect(made.settings.proteinTargetG).toBe(170)
    expect(made.settings.waterTargetMl).toBeCloseTo(ozToMl(64), 4)
    expect(made.settings.nightSnackHour).toBe(20)
    expect(made.settings.bedtimeTarget).toBe('22:30')
    expect(made.settings.weekStartsOn).toBe(1)
    expect(made.settings.checkInWeekday).toBe(0)
    expect(made.settings.workoutDaysTarget).toBe(4)
    expect(made.settings.workoutDaysMinimum).toBe(3)
    expect(made.program.lengthWeeks).toBe(8)
    expect(made.program.startDate).toBe('2026-12-14')
    expect(made.week.weekStart).toBe('2026-12-14')
    expect(made.week.weekIndex).toBe(1)
    expect(made.weight.date).toBe('2026-12-13')
    expect(made.weight.weightKg).toBeCloseTo(lbToKg(213.6), 4)
    expect(made.measurement?.date).toBe('2026-12-13')
    expect(made.measurement?.waistCm).toBeCloseTo(inToCm(42), 4)
    expect(made.measurement?.chestCm).toBeCloseTo(inToCm(43.5), 4)
    expect(made.measurement?.hipsCm).toBeCloseTo(inToCm(45), 4)
    expect(made.measurement?.neckCm).toBeCloseTo(inToCm(15.5), 4)
    expect(made.measurement?.armCm).toBeCloseTo(inToCm(14), 4)
    expect(made.measurement?.thighCm).toBeCloseTo(inToCm(24), 4)
    expect(made.mealPlans).toEqual([])
    const short = made.goals.find((goal) => goal.title === 'Lose 12-15 lb')
    const long = made.goals.find((goal) => goal.title === 'Long-term weight')
    expect(short?.target).toBeCloseTo(lbToKg(200), 4)
    expect(short?.startValue).toBeCloseTo(lbToKg(213.6), 4)
    expect(long?.target).toBeCloseTo(lbToKg(190), 4)
    expect(made.goals.find((goal) => goal.kind === 'no_soda')?.strict).toBe(false)
    expect(made.goals.find((goal) => goal.kind === 'workouts_per_week')?.target).toBe(4)
    expect(made.goals.find((goal) => goal.kind === 'workouts_per_week')?.minimum).toBe(3)
    expect(made.goals.find((goal) => goal.kind === 'custom')?.manual).toBe(true)
    const weekWorkouts = made.week.goals.find((goal) => goal.kind === 'workouts_per_week')
    expect(weekWorkouts?.target).toBe(3)
    expect(weekWorkouts?.notes).toContain('30-minute walks')
    expect(weekWorkouts?.notes).toContain('push-ups, squats, and planks')
    expect(made.week.goals.find((goal) => goal.title === 'Soda cap')?.notes).toContain('at most 2')
    expect(made.week.goals.find((goal) => goal.kind === 'night_snacks')?.target).toBe(0)
    expect(made.week.goals.find((goal) => goal.title === 'Protein at every meal')?.manual).toBe(true)
    expect(made.week.goals.find((goal) => goal.kind === 'water')?.target).toBeCloseTo(ozToMl(64), 4)
  })

  it('keeps an explicit calorie target and round-trips a link payload', () => {
    const parsed = parseSetup(JSON.stringify(example))
    if (!parsed.ok) throw new Error(parsed.error)
    parsed.value.settings = { ...parsed.value.settings, calorieTarget: 1900 }
    const made = materializeSetup(parsed.value, { now: new Date(2026, 11, 16, 9), id: sequence() })
    expect(made.settings.calorieTarget).toBe(1900)
    const encoded = encodePayload(parsed.value)
    const again = parseSetup(encoded)
    expect(again.ok).toBe(true)
    if (again.ok) {
      expect(again.value.profile.name).toBe('Josh')
      expect(again.value.bodyCheckIn?.waistIn).toBe(42)
      expect(again.value.bodyCheckIn?.weightLb).toBe(213.6)
    }
    expect(decodePayload(encoded)).toContain('Josh')
  })

  it('rejects a body check-in without a date', () => {
    const result = parseSetup(JSON.stringify({ version: 1, profile: { name: 'Josh', sex: 'male', age: 38, heightIn: 71, weightLb: 213.6, activityLevel: 'light' }, bodyCheckIn: { waistIn: 42 } }))
    expect(result.ok).toBe(false)
  })

  it('rejects a payload without a profile', () => {
    const result = parseSetup('{"version":1}')
    expect(result.ok).toBe(false)
  })
})

function sequence(): () => string {
  let n = 0
  return () => `setup-${n++}`
}
