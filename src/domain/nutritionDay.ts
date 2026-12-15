import { sumEaten, waterMl } from './food.ts'
import { activeTargets } from './goals.ts'
import type { DrinkEntry, FoodEntry, MealType, ProfileData } from './types.ts'
import { MEAL_LABEL, MEAL_ORDER } from './types.ts'

export interface PlannedDayTotals {
  calories: number
  protein: number
  carbs: number
  fat: number
  meals: number
}

export interface NutritionDay {
  /** None means the day has no food or caloric drink. Zero is not a confirmed intake. */
  consumption: 'none' | 'logged'
  eaten: { calories: number; protein: number; carbs: number; fat: number }
  targetCalories: number
  targetProtein: number
  remainingCalories: number
  over: boolean
  planned: PlannedDayTotals | null
  waterMl: number
  soda: number
}

export function plannedTotals(data: ProfileData, date: string): PlannedDayTotals | null {
  const imported = data.mealPlans.find((plan) => plan.generatorId === 'import' && plan.days.some((day) => day.date === date))
  const plan = imported ?? data.mealPlans.find((item) => item.days.some((day) => day.date === date))
  const meals = plan?.days.find((day) => day.date === date)?.meals ?? []
  const active = meals.filter((meal) => !meal.skipped)
  if (!active.length) return null
  return {
    calories: active.reduce((sum, meal) => sum + meal.calories, 0),
    protein: active.reduce((sum, meal) => sum + meal.protein, 0),
    carbs: active.reduce((sum, meal) => sum + (meal.carbs ?? 0), 0),
    fat: active.reduce((sum, meal) => sum + (meal.fat ?? 0), 0),
    meals: active.length,
  }
}

export function buildNutritionDay(data: ProfileData, date: string): NutritionDay {
  const foods = data.foods.filter((food) => food.date === date)
  const drinks = data.drinks.filter((drink) => drink.date === date)
  const eaten = sumEaten(foods, drinks)
  const caloric = foods.length > 0 || drinks.some((drink) => drink.kind !== 'water')
  const targets = activeTargets(data.settings, data.goals)
  const targetCalories = targets.calories
  const remainingCalories = Math.round(targetCalories - eaten.calories)
  return {
    consumption: caloric ? 'logged' : 'none',
    eaten,
    targetCalories,
    targetProtein: targets.protein,
    remainingCalories,
    over: caloric && eaten.calories > targetCalories,
    planned: plannedTotals(data, date),
    waterMl: waterMl(drinks),
    soda: drinks.filter((drink) => drink.kind === 'soda' || drink.kind === 'soda-zero').length,
  }
}

export function foodsByMeal(foods: FoodEntry[]): { slot: MealType; label: string; items: FoodEntry[] }[] {
  return MEAL_ORDER.map((slot) => ({
    slot,
    label: MEAL_LABEL[slot],
    items: foods.filter((food) => food.meal === slot).sort((a, b) => a.loggedAt.localeCompare(b.loggedAt)),
  })).filter((group) => group.items.length > 0)
}

/** Calories and protein still available after meals that are planned and not yet eaten or skipped. */
export function afterUnconsumedPlan(
  targetCalories: number,
  targetProtein: number,
  eatenCalories: number,
  eatenProtein: number,
  planned: { name: string; calories: number; protein: number; skipped?: boolean }[],
  eatenNames: string[],
): { calories: number; protein: number } {
  const eaten = new Set(eatenNames.map((name) => name.toLowerCase()))
  const ahead = planned.filter((meal) => !meal.skipped && !eaten.has(meal.name.toLowerCase()))
  return {
    calories: Math.round(targetCalories - eatenCalories - ahead.reduce((sum, meal) => sum + meal.calories, 0)),
    protein: Math.round((targetProtein - eatenProtein - ahead.reduce((sum, meal) => sum + meal.protein, 0)) * 10) / 10,
  }
}

export interface DayNutritionStates {
  planned: { calories: number; protein: number }
  consumed: { calories: number; protein: number }
  remaining: { calories: number; protein: number; meals: { name: string; calories: number; protein: number }[] }
  projected: { calories: number; protein: number }
}

/** Planned, eaten, still-to-come, and the day after those remaining meals. They are not the same number. */
export function dayNutritionStates(
  targetCalories: number,
  targetProtein: number,
  eatenCalories: number,
  eatenProtein: number,
  meals: { name: string; calories: number; protein: number; skipped?: boolean }[],
  eatenNames: string[],
): DayNutritionStates {
  const eaten = new Set(eatenNames.map((name) => name.toLowerCase()))
  const active = meals.filter((meal) => !meal.skipped)
  const remainingMeals = active.filter((meal) => !eaten.has(meal.name.toLowerCase()))
  const planned = {
    calories: active.reduce((sum, meal) => sum + meal.calories, 0),
    protein: active.reduce((sum, meal) => sum + meal.protein, 0),
  }
  const remaining = {
    calories: remainingMeals.reduce((sum, meal) => sum + meal.calories, 0),
    protein: remainingMeals.reduce((sum, meal) => sum + meal.protein, 0),
    meals: remainingMeals.map((meal) => ({ name: meal.name, calories: meal.calories, protein: meal.protein })),
  }
  const projected = afterUnconsumedPlan(targetCalories, targetProtein, eatenCalories, eatenProtein, meals, eatenNames)
  return {
    planned,
    consumed: { calories: eatenCalories, protein: eatenProtein },
    remaining,
    projected,
  }
}

/** This profile's portion. The input meal is not changed. */
export function scalePlannedMeal<T extends { calories: number; protein: number; carbs?: number; fat?: number; portion: string; scale?: number }>(meal: T, factor: number): T {
  const next = factor > 0 ? factor : 1
  const current = meal.scale && meal.scale > 0 ? meal.scale : 1
  const ratio = next / current
  const round = (value: number) => Math.round(value * ratio * 10) / 10
  const portion = meal.portion.replace(/^\d+(?:\.\d+)?× /, '')
  return {
    ...meal,
    scale: next,
    calories: Math.round(meal.calories * ratio),
    protein: round(meal.protein),
    carbs: meal.carbs != null ? round(meal.carbs) : undefined,
    fat: meal.fat != null ? round(meal.fat) : undefined,
    portion: next === 1 ? portion : `${next}× ${portion}`,
  }
}

/** Whole numbers. A negative remainder is over the calorie target or short on protein. */
export function aheadText(calories: number, protein: number): string {
  const cal = Math.round(Math.abs(calories))
  const pro = Math.round(Math.abs(protein))
  const calText = calories < 0 ? `${cal.toLocaleString()} cal over` : `${cal.toLocaleString()} cal left`
  const proText = protein < 0 ? `${pro} g protein short` : `${pro} g protein left`
  return `After planned meals still ahead: ${calText}, ${proText}.`
}

export function drinksForDay(drinks: DrinkEntry[]): DrinkEntry[] {
  return [...drinks].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))
}

/** Moving a food changes its slot. The day’s calorie total stays the same. */
export function moveFoodMeal(foods: FoodEntry[], id: string, meal: MealType): FoodEntry[] {
  return foods.map((food) => food.id === id ? { ...food, meal } : food)
}

/** Copies are new rows. The caller saves them only after the user confirms. */
export function copyFoods(foods: FoodEntry[], ids: string[], date: string, id: () => string, now: string): FoodEntry[] {
  return foods.filter((food) => ids.includes(food.id)).map((food) => ({
    ...food,
    id: id(),
    date,
    loggedAt: now,
    updatedAt: now,
    nutritionSnapshot: food.nutritionSnapshot,
  }))
}
