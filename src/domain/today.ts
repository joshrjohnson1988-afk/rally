import { daysBetween, formatTimeLabel, programWeekIndex } from './dates.ts'
import { isNightSnack, sumEaten, waterMl } from './food.ts'
import { activeTargets, primaryWeightGoal } from './goals.ts'
import { buildDashboard } from './dashboard.ts'
import type { DashboardModel } from './dashboard.ts'
import { isBedtimeHit } from './dates.ts'
import type { DrinkEntry, FoodEntry, MeasurementEntry, ProfileData, WorkoutEntry } from './types.ts'
import { formatWater } from './units.ts'

export interface TodayHabit {
  id: 'protein' | 'movement' | 'hydration' | 'soda' | 'bedtime' | 'night'
  label: string
  done: boolean
  detail: string
}

export interface TodayFocus {
  title: string
  detail: string
}

export interface TodayEvent {
  id: string
  at: string
  title: string
  detail: string
  kind: 'food' | 'drink' | 'workout' | 'measurement'
}

export interface TodayModel extends DashboardModel {
  eaten: { calories: number; protein: number; carbs: number; fat: number }
  remainingCalories: number
  carbCalories: number
  fatCalories: number
  challenge: {
    name: string
    started: boolean
    ended: boolean
    startsInDays: number | null
    weekIndex: number | null
    lengthWeeks: number
    dayIndex: number | null
    totalDays: number
    progress: number
    milestones: { week: number; reached: boolean }[]
  } | null
  weight: {
    currentKg: number | null
    startKg: number | null
    goalKg: number | null
    changeKg: number | null
    points: { date: string; kg: number }[]
  }
  habits: TodayHabit[]
  focus: TodayFocus[]
  timeline: TodayEvent[]
  insightSource: 'rules'
}

/** Dashboard numbers come from the same food, water, and goal functions as the rest of the app. */
export function buildToday(data: ProfileData, date: string, now = new Date()): TodayModel {
  const base = buildDashboard(data, date, now)
  const foods = data.foods.filter((food) => food.date === date)
  const drinks = data.drinks.filter((drink) => drink.date === date)
  const eaten = sumEaten(foods, drinks)
  const targets = activeTargets(data.settings, data.goals)
  const water = waterMl(drinks)
  const workouts = data.workouts.filter((workout) => workout.date === date)
  const minutes = workouts.reduce((sum, workout) => sum + workout.minutes, 0)
  const soda = drinks.filter((drink) => drink.kind === 'soda' || (targets.strictSoda && drink.kind === 'soda-zero')).length
  const sleep = data.sleep.find((entry) => entry.date === date)
  const night = foods.filter((food) => isNightSnack(food, targets.nightSnackHour)).length
  const weights = data.weights.filter((entry) => entry.date <= date && entry.weightKg > 0).sort((a, b) => a.date.localeCompare(b.date))
  const goal = primaryWeightGoal(data.goals)
  const startKg = weights[0]?.weightKg ?? goal?.startValue ?? null
  const currentKg = weights.at(-1)?.weightKg ?? null

  return {
    ...base,
    eaten,
    remainingCalories: Math.round(targets.calories - eaten.calories),
    carbCalories: Math.round((eaten.carbs) * 4),
    fatCalories: Math.round((eaten.fat) * 9),
    challenge: challengeFrom(data, date, base.ended, base.startsInDays),
    weight: {
      currentKg,
      startKg,
      goalKg: goal?.target ?? null,
      changeKg: currentKg != null && startKg != null ? currentKg - startKg : null,
      points: weights.map((entry) => ({ date: entry.date, kg: entry.weightKg })),
    },
    habits: [
      {
        id: 'protein',
        label: 'Protein',
        done: targets.protein > 0 && eaten.protein >= targets.protein,
        detail: `${Math.round(eaten.protein)} / ${Math.round(targets.protein)} g`,
      },
      {
        id: 'movement',
        label: 'Movement',
        done: workouts.length > 0,
        detail: workouts.length ? `${minutes} min logged` : 'No workout logged',
      },
      {
        id: 'hydration',
        label: 'Hydration',
        done: targets.waterMl > 0 && water >= targets.waterMl,
        detail: `${formatWater(water, data.profile.units)} / ${formatWater(targets.waterMl, data.profile.units)}`,
      },
      {
        id: 'soda',
        label: 'No soda',
        done: soda === 0,
        detail: soda === 0 ? 'No soda logged' : `${soda} logged`,
      },
      {
        id: 'bedtime',
        label: 'Bedtime',
        done: Boolean(sleep && isBedtimeHit(sleep.bedtime, targets.bedtime)),
        detail: sleep ? (isBedtimeHit(sleep.bedtime, targets.bedtime) ? `In bed by ${formatTimeLabel(targets.bedtime)}` : `Logged ${formatTimeLabel(sleep.bedtime)}`) : 'Not logged',
      },
      {
        id: 'night',
        label: 'No eating after 8 PM',
        done: foods.length > 0 && night === 0,
        detail: night > 0 ? `${night} after ${formatTimeLabel(`${String(targets.nightSnackHour).padStart(2, '0')}:00`)}` : 'None logged after the cutoff',
      },
    ],
    focus: focusFrom({
      foods,
      drinks,
      eaten,
      calorieTarget: targets.calories,
      proteinTarget: targets.protein,
      water,
      waterTarget: targets.waterMl,
      soda,
      workouts: workouts.length,
      started: Boolean(data.program && date >= data.program.startDate && !base.ended),
      startsInDays: base.startsInDays,
      hour: now.getHours(),
      units: data.profile.units,
    }),
    timeline: timelineFrom(foods, drinks, workouts, data.measurements.filter((entry) => entry.date === date)),
    insightSource: 'rules',
  }
}

function challengeFrom(data: ProfileData, date: string, ended: boolean, startsInDays: number | null): TodayModel['challenge'] {
  const program = data.program
  if (!program) return null
  const totalDays = program.lengthWeeks * 7
  const started = date >= program.startDate
  const dayIndex = started ? Math.min(totalDays, daysBetween(program.startDate, date) + 1) : null
  const weekIndex = started ? Math.min(program.lengthWeeks, programWeekIndex(program.startDate, date, data.settings.weekStartsOn)) : null
  return {
    name: program.name,
    started: started && !ended,
    ended,
    startsInDays,
    weekIndex,
    lengthWeeks: program.lengthWeeks,
    dayIndex,
    totalDays,
    progress: dayIndex == null ? 0 : dayIndex / totalDays,
    milestones: Array.from({ length: program.lengthWeeks }, (_, index) => ({
      week: index + 1,
      reached: ended || (weekIndex != null && weekIndex >= index + 1),
    })),
  }
}

function focusFrom(input: {
  foods: FoodEntry[]
  drinks: DrinkEntry[]
  eaten: { calories: number; protein: number }
  calorieTarget: number
  proteinTarget: number
  water: number
  waterTarget: number
  soda: number
  workouts: number
  started: boolean
  startsInDays: number | null
  hour: number
  units: ProfileData['profile']['units']
}): TodayFocus[] {
  const lines: TodayFocus[] = []
  if (!input.started && input.startsInDays != null) {
    lines.push({
      title: 'Challenge has not started',
      detail: input.startsInDays === 0 ? 'It starts today.' : `It starts in ${input.startsInDays} day${input.startsInDays === 1 ? '' : 's'}.`,
    })
  }
  const loggedFood = input.foods.length > 0 || input.drinks.some((drink) => drink.kind !== 'water')
  if (!loggedFood) {
    lines.push({ title: 'No meals logged', detail: 'Log food to see calories and protein against the saved targets.' })
  } else if (input.eaten.calories > input.calorieTarget) {
    lines.push({
      title: 'Over the calorie target',
      detail: `${Math.round(input.eaten.calories - input.calorieTarget).toLocaleString()} cal over the saved target.`,
    })
  } else if (input.hour >= 14 && input.eaten.protein < input.proteinTarget * 0.5) {
    lines.push({
      title: 'Protein is behind',
      detail: `${Math.round(input.eaten.protein)} g logged of ${Math.round(input.proteinTarget)} g.`,
    })
  }
  if (input.hour >= 12 && input.water < input.waterTarget * 0.5) {
    lines.push({
      title: 'Water is behind',
      detail: `${formatWater(input.water, input.units)} of ${formatWater(input.waterTarget, input.units)}.`,
    })
  }
  if (input.soda > 0) lines.push({ title: 'Soda logged', detail: 'A soda counts against the no-soda goal.' })
  if (input.workouts === 0 && input.started) lines.push({ title: 'No workout yet', detail: 'A logged walk counts toward this week.' })
  if (!lines.length) lines.push({ title: 'Inside today’s targets', detail: 'Logged food, water, and movement are within the saved numbers.' })
  return lines.slice(0, 3)
}

function timelineFrom(foods: FoodEntry[], drinks: DrinkEntry[], workouts: WorkoutEntry[], measurements: MeasurementEntry[]): TodayEvent[] {
  const events: TodayEvent[] = [
    ...foods.map((food) => ({
      id: food.id,
      at: food.loggedAt,
      title: food.name,
      detail: `${food.meal} · ${Math.round(food.calories)} cal`,
      kind: 'food' as const,
    })),
    ...drinks.map((drink) => ({
      id: drink.id,
      at: drink.loggedAt,
      title: drink.name,
      detail: `${Math.round(drink.calories)} cal`,
      kind: 'drink' as const,
    })),
    ...workouts.map((workout) => ({
      id: workout.id,
      at: workout.loggedAt,
      title: workout.type,
      detail: `${workout.minutes} min`,
      kind: 'workout' as const,
    })),
    ...measurements.map((entry) => ({
      id: entry.id,
      at: entry.loggedAt,
      title: 'Measurements',
      detail: entry.date,
      kind: 'measurement' as const,
    })),
  ]
  return events.sort((a, b) => b.at.localeCompare(a.at))
}
