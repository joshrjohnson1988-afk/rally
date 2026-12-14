import { addDays, formatISODate } from './dates.ts'
import type { DrinkEntry, DrinkKind, FoodEntry, MealType } from './types.ts'

export function isNightSnack(entry: Pick<FoodEntry, 'date' | 'loggedAt' | 'meal'>, cutoffHour: number): boolean {
  const logged = new Date(entry.loggedAt)
  if (Number.isNaN(logged.getTime())) return false
  if (formatISODate(logged) !== entry.date) return false
  const hour = logged.getHours()
  if (hour >= cutoffHour) return true
  return hour < 4 && entry.meal === 'snack'
}

export function nightSnacksOn(foods: FoodEntry[], date: string, cutoffHour: number): FoodEntry[] {
  return foods.filter((food) => food.date === date && isNightSnack(food, cutoffHour))
}

export function nightSnackSeries(
  foods: FoodEntry[],
  endDate: string,
  cutoffHour: number,
  days = 7,
): { date: string; count: number }[] {
  const start = addDays(endDate, -(days - 1))
  const out: { date: string; count: number }[] = []
  let cursor = start
  while (cursor <= endDate) {
    out.push({ date: cursor, count: nightSnacksOn(foods, cursor, cutoffHour).length })
    cursor = addDays(cursor, 1)
  }
  return out
}

export function sumEaten(foods: FoodEntry[], drinks: DrinkEntry[]): {
  calories: number
  protein: number
  carbs: number
  fat: number
} {
  let calories = 0
  let protein = 0
  let carbs = 0
  let fat = 0
  for (const food of foods) {
    calories += food.calories
    protein += food.protein ?? 0
    carbs += food.carbs ?? 0
    fat += food.fat ?? 0
  }
  for (const drink of drinks) {
    calories += drink.calories
    protein += drink.protein ?? 0
    carbs += drink.carbs ?? 0
    fat += drink.fat ?? 0
  }
  return { calories, protein, carbs, fat }
}

/** Round each item, then add. Review and Today both use this so the headline matches the saved log. */
export function loggedCalories(items: { calories?: number }[]): number {
  return items.reduce((sum, item) => sum + Math.round(item.calories ?? 0), 0)
}

export function waterMl(drinks: DrinkEntry[]): number {
  return drinks.filter((drink) => drink.kind === 'water').reduce((sum, drink) => sum + drink.amountMl, 0)
}

export function countDrinks(drinks: DrinkEntry[], kind: DrinkKind): number {
  return drinks.filter((drink) => drink.kind === kind).length
}

export function dayHasFoodLog(foods: FoodEntry[], drinks: DrinkEntry[], date: string): boolean {
  if (foods.some((food) => food.date === date)) return true
  return drinks.some((drink) => drink.date === date && drink.kind !== 'water')
}

/** Logged calories are the total for quantity. Recents and favorites keep one serving. */
export function perServingFood<T extends { calories: number; protein?: number; carbs?: number; fat?: number; quantity?: number }>(food: T): T {
  const quantity = food.quantity && food.quantity > 0 ? food.quantity : 1
  const scale = (value: number) => Math.round(value / quantity)
  const maybe = (value?: number) => value == null ? undefined : scale(value)
  return {
    ...food,
    calories: scale(food.calories),
    protein: maybe(food.protein),
    carbs: maybe(food.carbs),
    fat: maybe(food.fat),
    quantity: 1,
  }
}

export function recentFoods(foods: FoodEntry[], limit = 8): FoodEntry[] {
  const sorted = [...foods].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
  const seen = new Set<string>()
  const out: FoodEntry[] = []
  for (const food of sorted) {
    const key = food.name.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(perServingFood(food))
    if (out.length >= limit) break
  }
  return out
}

export function defaultMealTime(meal: MealType): string {
  if (meal === 'breakfast') return '08:00'
  if (meal === 'lunch') return '12:30'
  if (meal === 'dinner') return '18:30'
  return '15:30'
}

export function loggedAtForMeal(date: string, meal: MealType, now = new Date()): string {
  const today = formatISODate(now)
  if (date === today) return now.toISOString()
  const [h, m] = defaultMealTime(meal).split(':').map(Number)
  const stamp = new Date(`${date}T00:00:00`)
  stamp.setHours(h ?? 12, m ?? 0, 0, 0)
  return stamp.toISOString()
}
