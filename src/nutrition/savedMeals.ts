import type { MealType, RecordSource } from '../domain/types.ts'

export interface SavedIngredient {
  name: string
  quantity: number
  unit: string
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  source?: RecordSource
  externalId?: string
}

export interface SavedMeal {
  id: string
  profileId: string
  name: string
  yieldServings: number
  items: SavedIngredient[]
}

const key = (profileId: string) => `rally-meals:${profileId}`

export function readSavedMeals(profileId: string): SavedMeal[] {
  try {
    const raw = localStorage.getItem(key(profileId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as SavedMeal[]
    return Array.isArray(parsed) ? parsed.filter((meal) => meal.profileId === profileId) : []
  } catch {
    return []
  }
}

export function writeSavedMeals(profileId: string, meals: SavedMeal[]): void {
  localStorage.setItem(key(profileId), JSON.stringify(meals.filter((meal) => meal.profileId === profileId)))
}

export function upsertSavedMeal(profileId: string, meal: SavedMeal): SavedMeal[] {
  const meals = readSavedMeals(profileId).filter((item) => item.id !== meal.id)
  const next = [...meals, { ...meal, profileId }]
  writeSavedMeals(profileId, next)
  return next
}

/** A later edit of the recipe does not receive the historical log. The log keeps its own snapshot. */
export function scaleSavedMeal(meal: SavedMeal, servings: number): SavedIngredient[] {
  const yieldServings = meal.yieldServings > 0 ? meal.yieldServings : 1
  const factor = servings / yieldServings
  return meal.items.map((item) => ({
    ...item,
    quantity: Math.round(item.quantity * factor * 100) / 100,
    calories: Math.round(item.calories * factor),
    protein: item.protein == null ? undefined : Math.round(item.protein * factor * 10) / 10,
    carbs: item.carbs == null ? undefined : Math.round(item.carbs * factor * 10) / 10,
    fat: item.fat == null ? undefined : Math.round(item.fat * factor * 10) / 10,
  }))
}

export function mealCalories(items: SavedIngredient[]): number {
  return items.reduce((sum, item) => sum + item.calories, 0)
}

/** Suggest a saved meal only when the names clearly overlap. A weak match is refused. */
export function recognizeSavedMeal(names: string[], meals: SavedMeal[]): SavedMeal | null {
  let best: { meal: SavedMeal; score: number } | null = null
  const hay = names.map((name) => name.toLowerCase())
  for (const meal of meals) {
    const tokens = meal.items.map((item) => item.name.toLowerCase()).filter((name) => name.length > 2)
    if (!tokens.length) continue
    const hits = tokens.filter((token) => hay.some((name) => name.includes(token) || token.includes(name))).length
    const score = hits / tokens.length
    if (!best || score > best.score) best = { meal, score }
  }
  if (!best || best.score < 0.6) return null
  return best.meal
}

export function logSlotForMeal(meal: SavedMeal): MealType {
  return meal.name.toLowerCase().includes('breakfast') ? 'breakfast' : 'lunch'
}
