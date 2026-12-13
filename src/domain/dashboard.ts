import {
  bedtimeAnchor,
  daysBetween,
  defaultMealForHour,
  formatHourLabel,
  formatPrettyDate,
  formatTimeLabel,
  greetingForHour,
  isBedtimeHit,
  programWeekIndex,
  todayIso,
  weekDates,
  weekEnd,
  weekStart,
  weekdayShort,
} from './dates.ts'
import { countDrinks, nightSnacksOn, sumEaten, waterMl } from './food.ts'
import { activeTargets, evaluateOverall, evaluateWeekGoal, findWeek } from './goals.ts'
import type { GoalEvaluation, OverallEvaluation } from './goals.ts'
import { bedtimeStreak, sodaFreeStreak, workoutWeekStreak } from './streaks.ts'
import type { FoodEntry, Goal, MealType, ProfileData, WeekGoal, WorkoutEntry } from './types.ts'
import { MEAL_ORDER } from './types.ts'
import { formatWaterValue, waterUnit } from './units.ts'
import { workoutLabel } from './workouts.ts'

export interface RingModel {
  label: string
  value: number
  max: number
  display: string
  sub: string
  tone: 'cal' | 'pro' | 'water'
}

export interface DashboardModel {
  date: string
  greeting: string
  dateLabel: string
  programName: string | null
  weekLabel: string | null
  startsInDays: number | null
  ended: boolean
  calories: RingModel
  protein: RingModel
  water: RingModel
  sodaRegular: number
  sodaZero: number
  strictSoda: boolean
  workout: { done: boolean; label: string; minutes: number } | null
  steps: number
  stepsTarget: number
  streaks: { soda: number; workouts: number; bedtime: number }
  nightSnacks: number
  nightSnackLabel: string
  meals: { meal: MealType; items: FoodEntry[]; calories: number }[]
  weekGoals: { goal: WeekGoal; evaluation: GoalEvaluation; lockedHit: boolean | null }[]
  overall: { goal: Goal; evaluation: OverallEvaluation }[]
  hasWeekPlan: boolean
  weekStart: string
  checkInDue: boolean
  suggestedMeal: MealType
}

export function buildDashboard(data: ProfileData, date: string, now = new Date()): DashboardModel {
  const targets = activeTargets(data.settings, data.goals)
  const foods = data.foods.filter((food) => food.date === date)
  const drinks = data.drinks.filter((drink) => drink.date === date)
  const eaten = sumEaten(foods, drinks)
  const water = waterMl(drinks)
  const workouts = data.workouts.filter((workout) => workout.date === date)
  const steps = data.steps.find((entry) => entry.date === date)?.steps ?? 0
  const program = data.program
  const startsOn = data.settings.weekStartsOn
  const currentWeek = weekStart(date, startsOn)
  const plan = findWeek(data.weeks, currentWeek)
  let weekLabel: string | null = null
  let startsInDays: number | null = null
  let ended = false
  if (program) {
    const index = programWeekIndex(program.startDate, date, startsOn)
    if (date < program.startDate) {
      startsInDays = daysBetween(date, program.startDate)
      weekLabel = `${program.name} starts ${program.startDate === date ? 'today' : `in ${startsInDays} day${startsInDays === 1 ? '' : 's'}`}`
    } else if (index > program.lengthWeeks) {
      ended = true
      weekLabel = `${program.name} is complete`
    } else {
      weekLabel = `Week ${index} of ${program.lengthWeeks}`
    }
  }

  const streakFrom = program && program.startDate <= date ? program.startDate : date
  const sleepToday = data.sleep.some((entry) => entry.date === todayIso(now))
  const anchor = bedtimeAnchor(now, sleepToday)
  const workoutNeed = targets.workoutMinimum || targets.workoutDays

  const weekGoals = (plan?.goals ?? []).map((goal) => {
    const evaluation = evaluateWeekGoal(goal, data, currentWeek, date)
    const locked = plan?.checkIn?.results.find((result) => result.goalId === goal.id)
    return { goal, evaluation, lockedHit: locked ? locked.hit : null }
  })

  return {
    date,
    greeting: greetingForHour(now.getHours()),
    dateLabel: formatPrettyDate(date),
    programName: program?.name ?? null,
    weekLabel,
    startsInDays,
    ended,
    calories: ring('Calories', eaten.calories, targets.calories, Math.round(eaten.calories).toLocaleString(), `/ ${Math.round(targets.calories).toLocaleString()}`, 'cal'),
    protein: ring('Protein', eaten.protein, targets.protein, `${Math.round(eaten.protein)}g`, `/ ${Math.round(targets.protein)}g`, 'pro'),
    water: ring('Water', water, targets.waterMl, formatWaterValue(water, data.profile.units), `/ ${formatWaterValue(targets.waterMl, data.profile.units)} ${waterUnit(data.profile.units)}`, 'water'),
    sodaRegular: countDrinks(drinks, 'soda'),
    sodaZero: countDrinks(drinks, 'soda-zero'),
    strictSoda: targets.strictSoda,
    workout: workouts.length
      ? {
          done: true,
          label: workouts.map((workout) => workoutLabel(workout.type)).join(', '),
          minutes: workouts.reduce((sum, workout) => sum + workout.minutes, 0),
        }
      : { done: false, label: 'Not yet', minutes: 0 },
    steps,
    stepsTarget: targets.steps,
    streaks: {
      soda: sodaFreeStreak(data.drinks, streakFrom, date, targets.strictSoda),
      workouts: program ? workoutWeekStreak(data.workouts, startsOn, workoutNeed, date, program.startDate) : 0,
      bedtime: bedtimeStreak(data.sleep, targets.bedtime, date === todayIso(now) ? anchor : date),
    },
    nightSnacks: nightSnacksOn(foods, date, targets.nightSnackHour).length,
    nightSnackLabel: `After ${formatHourLabel(targets.nightSnackHour)}`,
    meals: MEAL_ORDER.map((meal) => {
      const items = foods.filter((food) => food.meal === meal)
      return { meal, items, calories: items.reduce((sum, item) => sum + item.calories, 0) }
    }),
    weekGoals,
    overall: data.goals.map((goal) => ({ goal, evaluation: evaluateOverall(goal, data, date) })),
    hasWeekPlan: Boolean(plan),
    weekStart: currentWeek,
    checkInDue: isCheckInDue(data, date, currentWeek),
    suggestedMeal: defaultMealForHour(now.getHours()),
  }
}

function ring(label: string, value: number, max: number, display: string, sub: string, tone: RingModel['tone']): RingModel {
  return { label, value, max, display, sub, tone }
}

export function isCheckInDue(data: ProfileData, date: string, weekStartDate: string): boolean {
  if (!data.program || date <= data.program.startDate) return false
  const weekday = new Date(date + 'T12:00:00').getDay()
  if (weekday !== data.settings.checkInWeekday) return false
  const plan = findWeek(data.weeks, weekStartDate)
  if (!plan || plan.checkIn) return false
  return date <= weekEnd(weekStartDate)
}

export interface WeekDot {
  date: string
  label: string
  isToday: boolean
  workout: boolean
  soda: boolean
  bedtime: 'hit' | 'miss' | 'none'
}

export function weekDots(data: ProfileData, weekStartDate: string, today: string): WeekDot[] {
  const targets = activeTargets(data.settings, data.goals)
  return weekDates(weekStartDate).map((date) => {
    const sleep = data.sleep.find((entry) => entry.date === date)
    let bedtime: WeekDot['bedtime'] = 'none'
    if (sleep) bedtime = isBedtimeHit(sleep.bedtime, targets.bedtime) ? 'hit' : 'miss'
    return {
      date,
      label: weekdayShort(date),
      isToday: date === today,
      workout: data.workouts.some((workout) => workout.date === date),
      soda: data.drinks.some((drink) => drink.date === date && (drink.kind === 'soda' || (targets.strictSoda && drink.kind === 'soda-zero'))),
      bedtime,
    }
  })
}

export function workoutSummary(workouts: WorkoutEntry[]): string {
  if (!workouts.length) return 'No workout yet'
  return workouts.map((workout) => `${workoutLabel(workout.type)} · ${workout.minutes}m`).join(', ')
}

export function bedtimeTargetLabel(target: string): string {
  return formatTimeLabel(target)
}
