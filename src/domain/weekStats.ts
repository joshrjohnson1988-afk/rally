import { isBedtimeHit, weekDates, weekEnd } from './dates.ts'
import { dayHasFoodLog, isNightSnack, nightSnackSeries, waterMl } from './food.ts'
import { activeTargets } from './goals.ts'
import type { ProfileData, WeightEntry } from './types.ts'

export interface WeekStats {
  weekEnd: string
  dates: string[]
  loggedFoodDays: number
  avgCalories: number | null
  avgProtein: number | null
  totalWaterMl: number
  sodaRegular: number
  sodaZero: number
  workoutDays: number
  workoutMinutes: number
  caloriesBurned: number
  bedtimeHits: number
  bedtimeLogged: number
  nightSnacks: number
  nightBars: { date: string; count: number }[]
  avgSteps: number | null
  stepDays: number
  weightFirst: WeightEntry | null
  weightLast: WeightEntry | null
}

export function summarizeWeek(data: ProfileData, weekStartDate: string, today: string): WeekStats {
  const end = weekEnd(weekStartDate)
  const dates = weekDates(weekStartDate)
  const through = dates.filter((date) => date <= today)
  const foods = data.foods.filter((food) => food.date >= weekStartDate && food.date <= end && food.date <= today)
  const drinks = data.drinks.filter((drink) => drink.date >= weekStartDate && drink.date <= end && drink.date <= today)
  const logged = through.filter((date) => dayHasFoodLog(foods, drinks, date))
  let calories = 0
  let protein = 0
  for (const date of logged) {
    const dayFoods = foods.filter((food) => food.date === date)
    const dayDrinks = drinks.filter((drink) => drink.date === date)
    calories += dayFoods.reduce((sum, food) => sum + food.calories, 0) + dayDrinks.reduce((sum, drink) => sum + drink.calories, 0)
    protein += dayFoods.reduce((sum, food) => sum + (food.protein ?? 0), 0)
  }
  const targets = activeTargets(data.settings, data.goals)
  const workouts = data.workouts.filter((workout) => workout.date >= weekStartDate && workout.date <= end && workout.date <= today)
  const sleep = data.sleep.filter((entry) => entry.date >= weekStartDate && entry.date <= end && entry.date <= today)
  const steps = data.steps.filter((entry) => entry.date >= weekStartDate && entry.date <= end && entry.date <= today)
  const weights = data.weights
    .filter((entry) => entry.date >= weekStartDate && entry.date <= end && entry.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))
  return {
    weekEnd: end,
    dates,
    loggedFoodDays: logged.length,
    avgCalories: logged.length ? Math.round(calories / logged.length) : null,
    avgProtein: logged.length ? Math.round(protein / logged.length) : null,
    totalWaterMl: waterMl(drinks),
    sodaRegular: drinks.filter((drink) => drink.kind === 'soda').length,
    sodaZero: drinks.filter((drink) => drink.kind === 'soda-zero').length,
    workoutDays: new Set(workouts.map((workout) => workout.date)).size,
    workoutMinutes: workouts.reduce((sum, workout) => sum + workout.minutes, 0),
    caloriesBurned: workouts.reduce((sum, workout) => sum + (workout.caloriesBurned ?? 0), 0),
    bedtimeHits: sleep.filter((entry) => isBedtimeHit(entry.bedtime, targets.bedtime)).length,
    bedtimeLogged: sleep.length,
    nightSnacks: foods.filter((food) => isNightSnack(food, data.settings.nightSnackHour)).length,
    nightBars: nightSnackSeries(data.foods, today < end ? today : end, data.settings.nightSnackHour, 7),
    avgSteps: steps.length ? Math.round(steps.reduce((sum, entry) => sum + entry.steps, 0) / steps.length) : null,
    stepDays: steps.length,
    weightFirst: weights[0] ?? null,
    weightLast: weights.at(-1) ?? null,
  }
}
