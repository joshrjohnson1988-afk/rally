import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inToCm, lbToKg, ozToMl } from '../domain/units.ts'
import { decodePayload, encodePayload, materializeSetup, parseSetup } from './setup.ts'

const example = JSON.parse(readFileSync(new URL('../../examples/demo-challenge.json', import.meta.url), 'utf8')) as unknown

describe('setup import', () => {
  it('accepts the documented example and computes targets from the profile', () => {
    const parsed = parseSetup(JSON.stringify(example))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const made = materializeSetup(parsed.value, { now: new Date(2026, 11, 14, 9, 0), id: sequence() })
    expect(made.profile.name).toBe('Demo')
    expect(made.profile.sex).toBe('other')
    expect(made.profile.age).toBe(30)
    expect(made.profile.heightCm).toBeCloseTo(66 * 2.54, 4)
    expect(made.profile.dietaryNeeds).toEqual([])
    expect(made.profile.foodPreferences).toContain('sample profile')
    expect(made.profile.units).toBe('us')
    expect(made.settings.calorieTarget).toBe(1900)
    expect(made.settings.proteinTargetG).toBe(120)
    expect(made.settings.waterTargetMl).toBeCloseTo(ozToMl(64), 4)
    expect(made.settings.nightSnackHour).toBe(20)
    expect(made.settings.bedtimeTarget).toBe('22:30')
    expect(made.settings.weekStartsOn).toBe(1)
    expect(made.settings.checkInWeekday).toBe(0)
    expect(made.settings.workoutDaysTarget).toBe(4)
    expect(made.settings.workoutDaysMinimum).toBe(3)
    expect(made.program.lengthWeeks).toBe(8)
    expect(made.program.startDate).toBe('2026-12-05')
    expect(made.week.weekStart).toBe('2026-12-14')
    expect(made.week.weekIndex).toBe(3)
    expect(made.weight.date).toBe('2026-12-05')
    expect(made.weight.weightKg).toBeCloseTo(lbToKg(160), 4)
    expect(made.measurement?.date).toBe('2026-12-05')
    expect(made.measurement?.waistCm).toBeCloseTo(inToCm(30), 4)
    expect(made.measurement?.chestCm).toBeCloseTo(inToCm(36), 4)
    expect(made.measurement?.hipsCm).toBeCloseTo(inToCm(38), 4)
    expect(made.measurement?.neckCm).toBeCloseTo(inToCm(13), 4)
    expect(made.measurement?.armCm).toBeCloseTo(inToCm(11), 4)
    expect(made.measurement?.thighCm).toBeCloseTo(inToCm(20), 4)
    expect(made.mealPlans).toEqual([])
    const short = made.goals.find((goal) => goal.title === 'Sample weight')
    const long = made.goals.find((goal) => goal.title === 'Long-term weight')
    expect(short?.target).toBeCloseTo(lbToKg(150), 4)
    expect(short?.startValue).toBeCloseTo(lbToKg(160), 4)
    expect(long?.target).toBeCloseTo(lbToKg(145), 4)
    expect(made.goals.find((goal) => goal.kind === 'no_soda')?.strict).toBe(false)
    expect(made.goals.find((goal) => goal.kind === 'workouts_per_week')?.target).toBe(4)
    expect(made.goals.find((goal) => goal.kind === 'workouts_per_week')?.minimum).toBe(3)
    expect(made.goals.find((goal) => goal.kind === 'custom')?.manual).toBe(true)
    const weekWorkouts = made.week.goals.find((goal) => goal.kind === 'workouts_per_week')
    expect(weekWorkouts?.target).toBe(3)
    expect(weekWorkouts?.notes).toContain('30-minute walks')
    expect(weekWorkouts?.notes).toContain('push-ups, squats, and planks')
    expect(made.week.goals.find((goal) => goal.title === 'Soda cap')?.notes).toContain('at most 1')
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
      expect(again.value.profile.name).toBe('Demo')
      expect(again.value.bodyCheckIn?.waistIn).toBe(30)
      expect(again.value.bodyCheckIn?.weightLb).toBe(160)
    }
    expect(decodePayload(encoded)).toContain('Demo')
  })

  it('rejects a body check-in without a date', () => {
    const result = parseSetup(JSON.stringify({ version: 1, profile: { name: 'Demo', sex: 'other', age: 30, heightIn: 66, weightLb: 160, activityLevel: 'moderate' }, bodyCheckIn: { waistIn: 30 } }))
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
