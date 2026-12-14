import { describe, expect, it } from 'vitest'
import { afterUnconsumedPlan, aheadText, buildNutritionDay, copyFoods, dayNutritionStates, foodsByMeal, moveFoodMeal, plannedTotals, scalePlannedMeal } from './nutritionDay.ts'
import { sumEaten } from './food.ts'
import type { DrinkEntry, FoodEntry, MealPlan, ProfileData } from './types.ts'

const iso = '2026-12-14T12:00:00.000Z'

function data(overrides: Partial<ProfileData> = {}): ProfileData {
  return {
    profile: {
      id: 'p', name: 'Demo', sex: 'other', age: 30, heightCm: 170, activityLevel: 'light',
      dietaryNeeds: [], allergies: '', foodPreferences: '', units: 'us', createdAt: iso, updatedAt: iso,
    },
    settings: {
      id: 's', profileId: 'p', calorieTarget: 2000, proteinTargetG: 150, waterTargetMl: 2000,
      bedtimeTarget: '22:30', bedtimeNightsTarget: 5, stepsTarget: 8000, workoutDaysTarget: 3,
      nightSnackHour: 21, weekStartsOn: 1, checkInWeekday: 0, strictSoda: false, theme: 'system', updatedAt: iso,
    },
    program: null, goals: [], weeks: [], foods: [], favorites: [], drinks: [], workouts: [],
    weights: [], measurements: [], sleep: [], steps: [], mealPlans: [], photos: [],
    ...overrides,
  }
}

function food(partial: Partial<FoodEntry> & { id: string; meal: FoodEntry['meal'] }): FoodEntry {
  return {
    profileId: 'p', date: '2026-12-14', name: partial.id, calories: 100, protein: 10, carbs: 8, fat: 4,
    loggedAt: iso, updatedAt: iso, ...partial,
  }
}

function drink(partial: Partial<DrinkEntry>): DrinkEntry {
  return {
    id: 'd', profileId: 'p', date: '2026-12-14', kind: 'water', name: 'Water', amountMl: 250, calories: 0,
    loggedAt: iso, updatedAt: iso, ...partial,
  }
}

describe('nutrition day', () => {
  it('does not treat an empty day as confirmed zero intake', () => {
    const day = buildNutritionDay(data(), '2026-12-14')
    expect(day.consumption).toBe('none')
    expect(day.eaten.calories).toBe(0)
    expect(day.over).toBe(false)
    expect(day.planned).toBeNull()
  })

  it('keeps planned meals out of the eaten total and counts a drink', () => {
    const plan: MealPlan = {
      id: 'plan', profileId: 'p', weekStart: '2026-12-14', generatorId: 'household-dec-2026',
      calorieTarget: 2050, proteinTarget: 170, notes: [], createdAt: iso, updatedAt: iso,
      days: [{ date: '2026-12-14', meals: [{ id: 'm', slot: 'lunch', name: 'Bowl', portion: '1', ingredients: [], calories: 600, protein: 40 }] }],
    }
    const foods = [food({ id: 'f', meal: 'lunch', calories: 400, protein: 30 })]
    const drinks = [drink({ id: 'shake', kind: 'other', name: 'Shake', calories: 150, protein: 20, carbs: 6, fat: 3 })]
    const day = buildNutritionDay(data({ foods, drinks, mealPlans: [plan] }), '2026-12-14')
    expect(day.consumption).toBe('logged')
    expect(day.eaten).toEqual(sumEaten(foods, drinks))
    expect(day.eaten.calories).toBe(550)
    expect(day.targetProtein).toBe(150)
    expect(day.planned?.calories).toBe(600)
    expect(day.eaten.calories).not.toBe(day.planned?.calories)
    expect(day.remainingCalories).toBe(2000 - 550)
    const otherDay = buildNutritionDay(data({ foods, drinks, mealPlans: [plan] }), '2026-12-15')
    expect(otherDay.consumption).toBe('none')
    expect(otherDay.eaten.calories).toBe(0)
  })

  it('marks a logged day that is over the saved target', () => {
    const day = buildNutritionDay(data({ foods: [food({ id: 'f', meal: 'dinner', calories: 2400 })] }), '2026-12-14')
    expect(day.over).toBe(true)
    expect(day.remainingCalories).toBe(-400)
    expect(plannedTotals(data(), '2026-12-14')).toBeNull()
  })

  it('moves a food between meals without changing the day total', () => {
    const foods = [food({ id: 'a', meal: 'breakfast', calories: 300 }), food({ id: 'b', meal: 'lunch', calories: 500 })]
    const moved = moveFoodMeal(foods, 'a', 'dinner')
    expect(moved.find((item) => item.id === 'a')?.meal).toBe('dinner')
    expect(sumEaten(moved, []).calories).toBe(sumEaten(foods, []).calories)
    expect(foodsByMeal(moved).map((group) => group.slot)).toEqual(['lunch', 'dinner'])
  })

  it('copies a meal into new rows only as a draft the caller can confirm', () => {
    const original = food({
      id: 'a', meal: 'breakfast', calories: 165, protein: 31,
      nutritionSnapshot: { calories: 165, protein: 31, status: 'verified', source: 'usda', externalId: '171077' },
    })
    let n = 0
    const copies = copyFoods([original], ['a'], '2026-12-15', () => `copy-${n++}`, '2026-12-15T08:00:00.000Z')
    expect(copies).toHaveLength(1)
    expect(copies[0]?.id).not.toBe('a')
    expect(copies[0]?.date).toBe('2026-12-15')
    expect(copies[0]?.nutritionSnapshot?.calories).toBe(165)
    expect(sumEaten([original], []).calories).toBe(165)
  })

  it('counts only planned meals that are not eaten or skipped', () => {
    const left = afterUnconsumedPlan(2000, 150, 400, 30, [
      { name: 'Bowl', calories: 600, protein: 40 },
      { name: 'Snack', calories: 200, protein: 10, skipped: true },
    ], ['Bowl'])
    expect(left).toEqual({ calories: 1600, protein: 120 })
    expect(aheadText(-401, -33.5)).toBe('After planned meals still ahead: 401 cal over, 34 g protein short.')
    expect(aheadText(120, 15.2)).toBe('After planned meals still ahead: 120 cal left, 15 g protein left.')
  })

  it('keeps planned, eaten, remaining, and projected as separate totals', () => {
    const states = dayNutritionStates(2000, 150, 400, 30, [
      { name: 'Lunch', calories: 600, protein: 40 },
      { name: 'Dinner', calories: 700, protein: 45 },
      { name: 'Snack', calories: 200, protein: 10, skipped: true },
    ], ['Lunch'])
    expect(states.planned).toEqual({ calories: 1300, protein: 85 })
    expect(states.consumed).toEqual({ calories: 400, protein: 30 })
    expect(states.remaining.calories).toBe(700)
    expect(states.remaining.meals.map((meal) => meal.name)).toEqual(['Dinner'])
    expect(states.projected.calories).toBe(900)
    expect(states.consumed.calories).not.toBe(states.planned.calories)
  })

  it('scales one profile portion without changing the original meal', () => {
    const meal = { calories: 600, protein: 40, carbs: 50, fat: 20, portion: '6 oz chicken', scale: 1 }
    const half = scalePlannedMeal(meal, 0.5)
    expect(meal.calories).toBe(600)
    expect(half.calories).toBe(300)
    expect(half.protein).toBe(20)
    expect(half.portion).toBe('0.5× 6 oz chicken')
    expect(scalePlannedMeal(half, 1).calories).toBe(600)
  })
})
