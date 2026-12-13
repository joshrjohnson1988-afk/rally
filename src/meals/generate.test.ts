import { describe, expect, it } from 'vitest'
import { generateRulePlan, mealAlternatives } from './generate.ts'
import type { Recipe } from './types.ts'

const gfRequest = {
  weekStart: '2026-12-14',
  calorieTarget: 1800,
  proteinTarget: 140,
  dietaryNeeds: ['gluten-free'],
  allergies: '',
  preferences: 'home-cooked chicken',
}

describe('meal plans', () => {
  it('keeps a gluten-free week inside the diet', () => {
    const plan = generateRulePlan(gfRequest)
    const meals = plan.days.flatMap((day) => day.meals)
    expect(plan.days).toHaveLength(7)
    expect(meals.length).toBe(28)
    expect(meals.every((meal) => meal.tags?.includes('gluten-free'))).toBe(true)
    expect(meals.some((meal) => meal.name === 'Bagel with cream cheese')).toBe(false)
  })

  it('drops peanut recipes and prefers a named ingredient when calories match', () => {
    const allergic = generateRulePlan({ ...gfRequest, allergies: 'peanuts', preferences: '' })
    const names = allergic.days.flatMap((day) => day.meals.map((meal) => meal.name))
    expect(names.some((name) => name.toLowerCase().includes('peanut'))).toBe(false)

    const library: Recipe[] = [
      { id: 'chicken', name: 'Chicken plate', slot: 'lunch', calories: 600, protein: 40, carbs: 50, fat: 18, tags: ['gluten-free'], ingredients: ['chicken', 'rice'] },
      { id: 'tofu', name: 'Tofu plate', slot: 'lunch', calories: 600, protein: 40, carbs: 50, fat: 18, tags: ['gluten-free'], ingredients: ['tofu', 'rice'] },
    ]
    const plan = generateRulePlan({ ...gfRequest, preferences: 'chicken bowls' }, library)
    expect(plan.days[0]?.meals.find((meal) => meal.slot === 'lunch')?.recipeId).toBe('chicken')
  })

  it('picks the closer calorie match from a tiny library', () => {
    const library: Recipe[] = [
      { id: 'low', name: 'Small plate', slot: 'breakfast', calories: 180, protein: 10, carbs: 20, fat: 5, tags: ['gluten-free'], ingredients: ['egg'] },
      { id: 'fit', name: 'Bigger plate', slot: 'breakfast', calories: 480, protein: 25, carbs: 40, fat: 18, tags: ['gluten-free'], ingredients: ['egg', 'potato'] },
    ]
    const plan = generateRulePlan({ ...gfRequest, calorieTarget: 2000, dietaryNeeds: [] }, library)
    expect(plan.days[0]?.meals[0]?.recipeId).toBe('fit')
  })

  it('offers swaps that stay gluten-free', () => {
    const swaps = mealAlternatives(gfRequest, 'dinner', 'di-salmon-potato')
    expect(swaps.length).toBeGreaterThan(0)
    expect(swaps.every((recipe) => recipe.tags.includes('gluten-free'))).toBe(true)
    expect(swaps.some((recipe) => recipe.id === 'di-spaghetti')).toBe(false)
  })
})
