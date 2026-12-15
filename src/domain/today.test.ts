import { describe, expect, it } from 'vitest'
import { confirmFoodSnapshot, loggedNutrition, plannedMealSnapshot, sumEaten } from './food.ts'
import { buildToday } from './today.ts'
import type { DrinkEntry, FoodEntry, ProfileData, WorkoutEntry } from './types.ts'
import { lbToKg } from './units.ts'

function at(day: number, hour: number): string {
  return new Date(2026, 5, day, hour, 0).toISOString()
}

function data(overrides: Partial<ProfileData> = {}): ProfileData {
  return {
    profile: {
      id: 'p', name: 'Demo', sex: 'other', age: 30, heightCm: 170, activityLevel: 'moderate',
      dietaryNeeds: [], allergies: '', foodPreferences: '', units: 'us',
      createdAt: at(1, 8), updatedAt: at(1, 8),
    },
    settings: {
      id: 'p', profileId: 'p', calorieTarget: 1900, proteinTargetG: 120, waterTargetMl: 1893,
      bedtimeTarget: '22:30', bedtimeNightsTarget: 5, stepsTarget: 8000, workoutDaysTarget: 4,
      workoutDaysMinimum: 3, nightSnackHour: 20, weekStartsOn: 1, checkInWeekday: 0,
      strictSoda: false, theme: 'system', updatedAt: at(1, 8),
    },
    program: {
      id: 'prog', profileId: 'p', name: 'Sample', lengthWeeks: 8, startDate: '2026-06-01',
      status: 'active', createdAt: at(1, 8), updatedAt: at(1, 8),
    },
    goals: [{
      id: 'g', profileId: 'p', programId: 'prog', kind: 'weight', title: 'Sample weight',
      direction: 'decrease', target: lbToKg(150), startValue: lbToKg(160), unit: 'kg',
      horizonWeeks: 8, manual: false, createdAt: at(1, 8), updatedAt: at(1, 8),
    }],
    weeks: [], foods: [], favorites: [], drinks: [], workouts: [], weights: [],
    measurements: [], sleep: [], steps: [], mealPlans: [], photos: [],
    ...overrides,
  }
}

describe('today dashboard', () => {
  const now = new Date(2026, 5, 3, 15, 0)

  it('matches sumEaten, including beverage macros, and stays empty without logs', () => {
    const empty = buildToday(data(), '2026-06-03', now)
    expect(empty.eaten).toEqual(sumEaten([], []))
    expect(empty.remainingCalories).toBe(1900)
    expect(empty.habits.find((habit) => habit.id === 'protein')?.done).toBe(false)
    expect(empty.weight.points).toHaveLength(0)
    expect(empty.focus[0]?.title).toBe('No meals logged')
    expect(empty.insightSource).toBe('rules')
    expect(empty.challenge?.weekIndex).toBe(1)
    expect(empty.challenge?.started).toBe(true)

    const food: FoodEntry = {
      id: 'f', profileId: 'p', date: '2026-06-03', meal: 'lunch', name: 'Bowl',
      calories: 500, protein: 40, carbs: 45, fat: 12, loggedAt: at(3, 12), updatedAt: at(3, 12),
    }
    const drink: DrinkEntry = {
      id: 'd', profileId: 'p', date: '2026-06-03', kind: 'other', name: 'Shake',
      amountMl: 300, calories: 160, protein: 30, carbs: 8, fat: 2, loggedAt: at(3, 13), updatedAt: at(3, 13),
    }
    const filled = buildToday(data({ foods: [food], drinks: [drink] }), '2026-06-03', now)
    expect(filled.eaten).toEqual(sumEaten([food], [drink]))
    expect(filled.eaten.protein).toBe(70)
    expect(filled.remainingCalories).toBe(1900 - 660)
    expect(filled.timeline.map((event) => event.id)).toEqual(['d', 'f'])
  })

  it('uses the confirmed snapshot instead of a later catalog value', () => {
    const snapshot = confirmFoodSnapshot({ calories: 165, protein: 31, quantity: 1, servingLabel: '1 breast', source: 'usda', externalId: '171077' })
    const food: FoodEntry = {
      id: 'f', profileId: 'p', date: '2026-06-03', meal: 'lunch', name: 'Chicken breast',
      calories: 400, protein: 10, loggedAt: at(3, 12), updatedAt: at(3, 12), nutritionSnapshot: snapshot,
    }
    expect(loggedNutrition(food)).toEqual(snapshot)
    expect(sumEaten([food], []).calories).toBe(165)
    expect(sumEaten([food], []).protein).toBe(31)
    expect(confirmFoodSnapshot({ calories: 200, source: 'ai-estimate' }).status).toBe('estimate')
    expect(snapshot.status).toBe('verified')
    const planned = plannedMealSnapshot({ calories: 455, protein: 32, carbs: 40, fat: 16, portion: '1 bowl' })
    expect(planned).toMatchObject({ calories: 455, protein: 32, servingLabel: '1 bowl', quantity: 1, source: 'manual', status: 'verified' })
  })

  it('covers a challenge that has not started, one weigh-in, and a completed day', () => {
    const future = buildToday(data(), '2026-05-30', new Date(2026, 4, 30, 9))
    expect(future.challenge?.started).toBe(false)
    expect(future.challenge?.progress).toBe(0)
    expect(future.focus.some((line) => line.title === 'Challenge has not started')).toBe(true)

    const one = buildToday(data({
      weights: [{ id: 'w', profileId: 'p', date: '2026-06-01', weightKg: lbToKg(160), loggedAt: at(1, 8), updatedAt: at(1, 8) }],
    }), '2026-06-03', now)
    expect(one.weight.points).toHaveLength(1)
    expect(one.weight.currentKg).toBeCloseTo(lbToKg(160), 4)

    const workout: WorkoutEntry = {
      id: 'wo', profileId: 'p', date: '2026-06-03', type: 'walk', minutes: 30, loggedAt: at(3, 7), updatedAt: at(3, 7),
    }
    const done = buildToday(data({
      foods: [{
        id: 'f', profileId: 'p', date: '2026-06-03', meal: 'dinner', name: 'Plate',
        calories: 700, protein: 120, carbs: 40, fat: 20, loggedAt: at(3, 18), updatedAt: at(3, 18),
      }],
      drinks: [{
        id: 'water', profileId: 'p', date: '2026-06-03', kind: 'water', name: 'Water',
        amountMl: 2000, calories: 0, loggedAt: at(3, 16), updatedAt: at(3, 16),
      }],
      workouts: [workout],
      steps: [{ id: 's', profileId: 'p', date: '2026-06-03', steps: 9000, updatedAt: at(3, 20) }],
      sleep: [{ id: 'sl', profileId: 'p', date: '2026-06-03', bedtime: '22:00', loggedAt: at(3, 22), updatedAt: at(3, 22) }],
      weights: [
        { id: 'w1', profileId: 'p', date: '2026-06-01', weightKg: lbToKg(160), loggedAt: at(1, 8), updatedAt: at(1, 8) },
        { id: 'w2', profileId: 'p', date: '2026-06-03', weightKg: lbToKg(158), loggedAt: at(3, 8), updatedAt: at(3, 8) },
      ],
    }), '2026-06-03', now)
    expect(done.habits.find((habit) => habit.id === 'protein')?.done).toBe(true)
    expect(done.habits.find((habit) => habit.id === 'movement')?.done).toBe(true)
    expect(done.habits.find((habit) => habit.id === 'hydration')?.done).toBe(true)
    expect(done.habits.find((habit) => habit.id === 'soda')?.done).toBe(true)
    expect(done.habits.find((habit) => habit.id === 'bedtime')?.done).toBe(true)
    expect(done.habits.find((habit) => habit.id === 'night')?.done).toBe(true)
    expect(done.steps).toBe(9000)
    expect(done.weight.points).toHaveLength(2)
    expect(done.weight.changeKg).toBeLessThan(0)
    expect(done.calories.value).toBe(done.eaten.calories)
  })
})
