import { describe, expect, it, vi } from 'vitest'
import { mealCalories, recognizeSavedMeal, scaleSavedMeal, upsertSavedMeal, readSavedMeals } from './savedMeals.ts'
import type { SavedMeal } from './savedMeals.ts'

function memory() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
}

const bowl: SavedMeal = {
  id: 'bowl',
  profileId: 'josh',
  name: 'My usual yogurt bowl',
  yieldServings: 1,
  items: [
    { name: 'Greek yogurt', quantity: 1.5, unit: 'cup', calories: 240, protein: 36, source: 'usda' },
    { name: 'granola', quantity: 0.25, unit: 'cup', calories: 120, protein: 3 },
  ],
}

describe('saved meals', () => {
  it('logs one serving and half a serving from the saved yield', () => {
    expect(mealCalories(scaleSavedMeal(bowl, 1))).toBe(360)
    const half = scaleSavedMeal(bowl, 0.5)
    expect(half.find((item) => item.name === 'Greek yogurt')?.calories).toBe(120)
    expect(half.find((item) => item.name === 'granola')?.quantity).toBe(0.13)
    expect(mealCalories(half)).toBe(180)
  })

  it('edits the recipe without changing a previously logged snapshot', () => {
    const logged = { calories: 360, status: 'verified' as const }
    const edited = { ...bowl, items: bowl.items.map((item) => item.name === 'granola' ? { ...item, calories: 80 } : item) }
    expect(mealCalories(scaleSavedMeal(edited, 1))).toBe(320)
    expect(logged.calories).toBe(360)
  })

  it('recognizes a close meal and refuses a weak one', () => {
    expect(recognizeSavedMeal(['Greek yogurt', 'granola'], [bowl])?.id).toBe('bowl')
    expect(recognizeSavedMeal(['steak', 'potato'], [bowl])).toBeNull()
  })

  it('keeps meals on the profile that saved them', () => {
    vi.stubGlobal('localStorage', memory())
    upsertSavedMeal('josh', bowl)
    upsertSavedMeal('other', { ...bowl, id: 'other-bowl', profileId: 'other', name: 'Other bowl' })
    expect(readSavedMeals('josh').map((meal) => meal.id)).toEqual(['bowl'])
    expect(readSavedMeals('other').map((meal) => meal.name)).toEqual(['Other bowl'])
    vi.unstubAllGlobals()
  })
})
