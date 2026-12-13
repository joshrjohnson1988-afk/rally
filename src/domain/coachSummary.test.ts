import { describe, expect, it } from 'vitest'
import { coachSummary } from './coachSummary.ts'
import type { ProfileData } from './types.ts'
import { inToCm, lbToKg } from './units.ts'

describe('coach summary', () => {
  it('includes measurements, targets, and this week’s adherence', () => {
    const data = fixture()
    const text = coachSummary(data, '2026-12-16')
    expect(text).toContain('Rally — Alex')
    expect(text).toContain('Weight:')
    expect(text).toContain('Navy body fat:')
    expect(text).toContain('BMR:')
    expect(text).toContain('TDEE:')
    expect(text).toContain('Workouts: 1 day')
    expect(text).toContain('Soda: 1 regular')
    expect(text).toContain('After 8:00 PM: 1')
  })
})

function fixture(): ProfileData {
  const iso = '2026-12-14T12:00:00.000Z'
  return {
    profile: {
      id: 'p', name: 'Alex', sex: 'male', age: 38, heightCm: inToCm(70), activityLevel: 'light',
      dietaryNeeds: ['gluten-free'], allergies: '', foodPreferences: '', units: 'us', createdAt: iso, updatedAt: iso,
    },
    settings: {
      id: 'p', profileId: 'p', calorieTarget: 1800, proteinTargetG: 160, waterTargetMl: 2500,
      bedtimeTarget: '22:30', bedtimeNightsTarget: 5, stepsTarget: 8000, workoutDaysTarget: 4,
      nightSnackHour: 20, weekStartsOn: 1, checkInWeekday: 0, strictSoda: false, theme: 'dark', updatedAt: iso,
    },
    program: {
      id: 'prog', profileId: 'p', name: 'Challenge', lengthWeeks: 8, startDate: '2026-12-14', status: 'active', createdAt: iso, updatedAt: iso,
    },
    goals: [{
      id: 'w', profileId: 'p', programId: 'prog', kind: 'weight', title: 'Weight', direction: 'decrease',
      target: lbToKg(190), startValue: lbToKg(219), horizonWeeks: 30, manual: false, createdAt: iso, updatedAt: iso,
    }],
    weeks: [],
    foods: [{
      id: 'f', profileId: 'p', date: '2026-12-16', meal: 'snack', name: 'Chips', calories: 200,
      loggedAt: new Date(2026, 11, 16, 21, 0).toISOString(), updatedAt: iso,
    }],
    favorites: [],
    drinks: [{
      id: 'd', profileId: 'p', date: '2026-12-15', kind: 'soda', name: 'Soda', amountMl: 355, calories: 140, loggedAt: iso, updatedAt: iso,
    }, {
      id: 'wtr', profileId: 'p', date: '2026-12-16', kind: 'water', name: 'Water', amountMl: 500, calories: 0, loggedAt: iso, updatedAt: iso,
    }],
    workouts: [{
      id: 'wo', profileId: 'p', date: '2026-12-16', type: 'walk', minutes: 30, loggedAt: iso, updatedAt: iso,
    }],
    weights: [{
      id: 'wt', profileId: 'p', date: '2026-12-16', weightKg: lbToKg(216), loggedAt: iso, updatedAt: iso,
    }, {
      id: 'wt0', profileId: 'p', date: '2026-12-09', weightKg: lbToKg(219), loggedAt: iso, updatedAt: iso,
    }],
    measurements: [{
      id: 'm', profileId: 'p', date: '2026-12-16', waistCm: inToCm(40), neckCm: inToCm(16), chestCm: inToCm(42), loggedAt: iso, updatedAt: iso,
    }],
    sleep: [],
    steps: [],
    mealPlans: [],
    photos: [],
  }
}
