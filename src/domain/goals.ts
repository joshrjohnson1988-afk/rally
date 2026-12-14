import { addDays, eachDate, isBedtimeHit, programWeekIndex, weekDates, weekEnd, weekStart } from './dates.ts'
import { dayHasFoodLog, isNightSnack, waterMl } from './food.ts'
import { countsAsSoda } from './streaks.ts'
import type {
  Direction,
  DrinkEntry,
  FoodEntry,
  Goal,
  GoalKind,
  MeasurementEntry,
  ProfileData,
  ProfileSettings,
  SleepEntry,
  StepsEntry,
  WeekGoal,
  WeekPlan,
  WeightEntry,
  WorkoutEntry,
} from './types.ts'
import { formatLength, formatWater, formatWeight, round1 } from './units.ts'

export type GoalStatus = 'hit' | 'on_track' | 'behind' | 'miss' | 'pending'

export interface GoalEvaluation {
  status: GoalStatus
  actual: number
  target: number
  progress: number
  detail: string
}

export interface OverallEvaluation {
  progress: number
  detail: string
  currentLabel: string
  targetLabel: string
}

export const GOAL_PRESETS: { kind: GoalKind; label: string; hint: string }[] = [
  { kind: 'weight', label: 'Weight', hint: 'A number to move toward' },
  { kind: 'waist', label: 'Waist', hint: 'Inches or centimeters' },
  { kind: 'body_fat', label: 'Body fat', hint: 'Percent from a scale or calipers' },
  { kind: 'workouts_per_week', label: 'Workouts', hint: 'Days you train each week' },
  { kind: 'no_soda', label: 'No soda', hint: 'A clean streak, regular or strict' },
  { kind: 'bedtime', label: 'Bedtime', hint: 'Lights out by a set time' },
  { kind: 'steps', label: 'Steps', hint: 'A daily step count' },
  { kind: 'calories', label: 'Calories', hint: 'Stay near your daily target' },
  { kind: 'protein', label: 'Protein', hint: 'Hit a daily protein number' },
  { kind: 'water', label: 'Water', hint: 'Drink to a daily target' },
  { kind: 'night_snacks', label: 'Night snacks', hint: 'Cap late-night eating' },
  { kind: 'custom', label: 'Custom', hint: 'Anything you can check off' },
]

export function defaultDirection(kind: GoalKind): Direction {
  if (kind === 'weight' || kind === 'waist' || kind === 'body_fat') return 'decrease'
  if (kind === 'calories' || kind === 'night_snacks') return 'at_most'
  if (kind === 'no_soda') return 'avoid'
  return 'at_least'
}

export function goalKindLabel(kind: GoalKind): string {
  return GOAL_PRESETS.find((item) => item.kind === kind)?.label ?? 'Goal'
}

export interface ActiveTargets {
  calories: number
  protein: number
  waterMl: number
  steps: number
  bedtime: string
  bedtimeNights: number
  workoutDays: number
  workoutMinimum: number
  strictSoda: boolean
  nightSnackHour: number
}

export function activeTargets(settings: ProfileSettings, goals: Goal[]): ActiveTargets {
  const steps = goals.find((goal) => goal.kind === 'steps' && goal.target != null)
  const bedtime = goals.find((goal) => goal.kind === 'bedtime')
  const workouts = goals.find((goal) => goal.kind === 'workouts_per_week')
  const soda = goals.find((goal) => goal.kind === 'no_soda')
  const workoutDays = workouts?.target ?? settings.workoutDaysTarget
  return {
    calories: settings.calorieTarget,
    protein: settings.proteinTargetG,
    waterMl: settings.waterTargetMl,
    steps: steps?.target ?? settings.stepsTarget,
    bedtime: bedtime?.targetTime ?? settings.bedtimeTarget,
    bedtimeNights: bedtime?.perWeek ?? settings.bedtimeNightsTarget,
    workoutDays,
    workoutMinimum: workouts?.minimum ?? workoutDays,
    strictSoda: soda?.strict ?? settings.strictSoda,
    nightSnackHour: settings.nightSnackHour,
  }
}

export function milestone(start: number, end: number, weekIndex: number, horizonWeeks: number): number {
  if (horizonWeeks <= 0) return end
  const fraction = Math.min(1, Math.max(0, weekIndex / horizonWeeks))
  return start + (end - start) * fraction
}

export function deriveWeekGoals(
  goals: Goal[],
  weekIndex: number,
  programWeeks: number,
  id: () => string,
): WeekGoal[] {
  return goals.map((goal) => {
    const base: WeekGoal = {
      id: id(),
      sourceGoalId: goal.id,
      kind: goal.kind,
      title: goal.title,
      direction: goal.direction,
      target: goal.target,
      unit: goal.unit,
      startValue: goal.startValue,
      targetTime: goal.targetTime,
      perWeek: goal.perWeek,
      minimum: goal.minimum,
      strict: goal.strict,
      manual: goal.manual || goal.kind === 'custom',
      checked: false,
      notes: goal.notes,
    }
    if (
      (goal.kind === 'weight' || goal.kind === 'waist' || goal.kind === 'body_fat') &&
      goal.startValue != null &&
      goal.target != null
    ) {
      const horizon = goal.horizonWeeks ?? programWeeks
      base.target = milestone(goal.startValue, goal.target, Math.max(1, weekIndex), horizon)
    }
    if (goal.kind === 'no_soda') base.target = 0
    return base
  })
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

function meets(direction: Direction, actual: number, target: number, continuous: boolean): boolean {
  const eps = continuous ? Math.max(0.05, Math.abs(target) * 0.002) : 0
  if (direction === 'decrease' || direction === 'at_most' || direction === 'avoid') return actual <= target + eps
  return actual >= target - eps
}

interface WeekSlice {
  today: string
  weekStart: string
  weekEnd: string
  weekComplete: boolean
  elapsed: string[]
  foods: FoodEntry[]
  drinks: DrinkEntry[]
  workouts: WorkoutEntry[]
  weights: WeightEntry[]
  measurements: MeasurementEntry[]
  sleep: SleepEntry[]
  steps: StepsEntry[]
  nightSnackHour: number
  units: ProfileData['profile']['units']
  programStart: string
}

function sliceWeek(data: ProfileData, weekStartDate: string, today: string): WeekSlice {
  const end = weekEnd(weekStartDate)
  const programStart = data.program?.startDate && data.program.startDate > weekStartDate ? data.program.startDate : weekStartDate
  const through = today < end ? today : end
  const inWeek = (date: string) => date >= programStart && date <= end
  return {
    today,
    weekStart: weekStartDate,
    weekEnd: end,
    weekComplete: today > end,
    elapsed: eachDate(programStart, through),
    foods: data.foods.filter((row) => inWeek(row.date)),
    drinks: data.drinks.filter((row) => inWeek(row.date)),
    workouts: data.workouts.filter((row) => inWeek(row.date)),
    weights: data.weights.filter((row) => inWeek(row.date)),
    measurements: data.measurements.filter((row) => inWeek(row.date)),
    sleep: data.sleep.filter((row) => inWeek(row.date)),
    steps: data.steps.filter((row) => inWeek(row.date)),
    nightSnackHour: data.settings.nightSnackHour,
    units: data.profile.units,
    programStart,
  }
}

function openStatus(hit: boolean, broken: boolean, weekComplete: boolean, hasData: boolean, paceOk: boolean): GoalStatus {
  if (hit) return 'hit'
  if (broken) return 'miss'
  if (!hasData) return weekComplete ? 'miss' : 'pending'
  if (weekComplete) return 'miss'
  return paceOk ? 'on_track' : 'behind'
}

export function evaluateWeekGoal(goal: WeekGoal, data: ProfileData, weekStartDate: string, today: string): GoalEvaluation {
  const slice = sliceWeek(data, weekStartDate, today)
  if (goal.manual || goal.kind === 'custom') {
    const hit = goal.checked
    return {
      status: hit ? 'hit' : slice.weekComplete ? 'miss' : 'pending',
      actual: hit ? 1 : 0,
      target: goal.target ?? 1,
      progress: hit ? 1 : 0,
      detail: hit ? 'Checked off' : 'Check it off when you hit it',
    }
  }

  switch (goal.kind) {
    case 'no_soda':
      return evalSoda(goal, slice)
    case 'bedtime':
      return evalBedtime(goal, slice)
    case 'workouts_per_week':
      return evalWorkouts(goal, slice)
    case 'steps':
      return evalSteps(goal, slice)
    case 'calories':
      return evalAverage(goal, slice, 'calories')
    case 'protein':
      return evalAverage(goal, slice, 'protein')
    case 'water':
      return evalWater(goal, slice)
    case 'night_snacks':
      return evalNightSnacks(goal, slice)
    case 'weight':
      return evalBestNumber(goal, slice, bestWeight(goal, slice), 'weigh-in', (value) => formatWeight(value, slice.units))
    case 'waist':
      return evalBestNumber(goal, slice, bestMeasure(goal, slice, 'waistCm'), 'measurement', (value) => formatLength(value, slice.units))
    case 'body_fat':
      return evalBestNumber(goal, slice, bestBodyFat(goal, slice), 'body-fat reading', (value) => `${round1(value)}%`)
    default:
      return {
        status: 'pending',
        actual: 0,
        target: goal.target ?? 0,
        progress: 0,
        detail: 'No automatic check for this goal',
      }
  }
}

function evalSoda(goal: WeekGoal, slice: WeekSlice): GoalEvaluation {
  const strict = goal.strict ?? false
  const regular = slice.drinks.filter((drink) => drink.kind === 'soda').length
  const zero = slice.drinks.filter((drink) => drink.kind === 'soda-zero').length
  const actual = slice.drinks.filter((drink) => countsAsSoda(drink.kind, strict)).length
  const broken = actual > 0
  const hit = slice.weekComplete && !broken
  const detail = strict
    ? actual === 0
      ? 'No soda'
      : `${actual} soda${actual === 1 ? '' : 's'}`
    : regular === 0
      ? zero > 0
        ? `No regular soda · ${zero} zero`
        : 'No regular soda'
      : `${regular} regular${zero ? ` · ${zero} zero` : ''}`
  return {
    status: openStatus(hit, broken, slice.weekComplete, true, !broken),
    actual,
    target: 0,
    progress: actual === 0 ? 1 : 0,
    detail,
  }
}

function eligibleDates(slice: WeekSlice): string[] {
  return weekDates(slice.weekStart).filter((date) => date >= slice.programStart && date <= slice.weekEnd)
}

function evalBedtime(goal: WeekGoal, slice: WeekSlice): GoalEvaluation {
  const targetTime = goal.targetTime ?? '22:30'
  const eligible = eligibleDates(slice)
  const need = Math.min(goal.perWeek ?? goal.target ?? 5, Math.max(1, eligible.length))
  let hits = 0
  for (const date of slice.elapsed) {
    const entry = slice.sleep.find((item) => item.date === date)
    if (entry && isBedtimeHit(entry.bedtime, targetTime)) hits += 1
  }
  const todayEntry = slice.sleep.find((item) => item.date === slice.today)
  const tonightStillOpen = eligible.includes(slice.today) && !todayEntry
  const future = eligible.filter((date) => date > slice.today).length
  const maxPossible = hits + future + (tonightStillOpen ? 1 : 0)
  const hit = hits >= need
  const broken = !hit && maxPossible < need
  return {
    status: openStatus(hit, broken, slice.weekComplete, true, !broken),
    actual: hits,
    target: need,
    progress: clamp01(hits / Math.max(1, need)),
    detail: `${hits} of ${need} nights`,
  }
}

function evalWorkouts(goal: WeekGoal, slice: WeekSlice): GoalEvaluation {
  const stretch = goal.target ?? 3
  const eligible = eligibleDates(slice)
  const requested = goal.minimum ?? stretch
  const need = Math.min(requested, Math.max(1, eligible.length))
  const days = new Set(slice.workouts.filter((row) => row.date <= slice.today).map((row) => row.date))
  const count = days.size
  const future = eligible.filter((date) => date > slice.today).length
  const todayStillOpen = eligible.includes(slice.today) && !days.has(slice.today)
  const hit = count >= need
  const broken = !hit && count + future + (todayStillOpen ? 1 : 0) < need
  const stretchNote = need < stretch && count >= need && count < stretch
  const shortWeek = need < requested
  return {
    status: openStatus(hit, broken, slice.weekComplete, true, !broken),
    actual: count,
    target: stretch,
    progress: clamp01(count / Math.max(1, stretch)),
    detail: shortWeek
      ? `${count} of ${stretch} workouts · ${need} counts this short week`
      : stretchNote
        ? `${count} of ${stretch} workouts · minimum met`
        : `${count} of ${stretch} workouts`,
  }
}

function evalSteps(goal: WeekGoal, slice: WeekSlice): GoalEvaluation {
  const target = goal.target ?? 8000
  const past = slice.elapsed.filter((date) => date < slice.today)
  const todayEntry = slice.steps.find((row) => row.date === slice.today)
  const closed = [...past, ...(todayEntry ? [slice.today] : [])]
  const openDays = 7 - closed.length
  if (closed.length === 0) {
    return {
      status: slice.weekComplete ? 'miss' : 'pending',
      actual: 0,
      target,
      progress: 0,
      detail: 'No steps logged yet',
    }
  }
  const sum = closed.reduce((total, date) => total + (slice.steps.find((row) => row.date === date)?.steps ?? 0), 0)
  const avg = sum / closed.length
  const projected = (sum + target * openDays) / 7
  const good = avg >= target
  const hit = slice.weekComplete && good
  return {
    status: openStatus(hit, false, slice.weekComplete, true, projected >= target || good),
    actual: Math.round(avg),
    target,
    progress: clamp01(avg / Math.max(1, target)),
    detail: `Avg ${Math.round(avg).toLocaleString()} steps`,
  }
}

function evalAverage(goal: WeekGoal, slice: WeekSlice, mode: 'calories' | 'protein'): GoalEvaluation {
  const target = goal.target ?? (mode === 'calories' ? 2000 : 100)
  const logged = slice.elapsed.filter((date) => date <= slice.today && dayHasFoodLog(slice.foods, slice.drinks, date))
  if (logged.length === 0) {
    return {
      status: slice.weekComplete ? 'miss' : 'pending',
      actual: 0,
      target,
      progress: 0,
      detail: 'Nothing logged yet',
    }
  }
  let total = 0
  for (const date of logged) {
    const foods = slice.foods.filter((food) => food.date === date)
    const drinks = slice.drinks.filter((drink) => drink.date === date)
    if (mode === 'calories') {
      total += foods.reduce((sum, food) => sum + food.calories, 0) + drinks.reduce((sum, drink) => sum + drink.calories, 0)
    } else {
      total += foods.reduce((sum, food) => sum + (food.protein ?? 0), 0)
    }
  }
  const avg = total / logged.length
  const enough = !slice.weekComplete || logged.length >= Math.min(4, 7)
  const good = mode === 'calories' ? avg <= target : avg >= target
  const hit = slice.weekComplete && good && enough
  const unit = mode === 'calories' ? 'cal' : 'g'
  const detail = !enough && slice.weekComplete ? 'Not enough days logged' : `Avg ${Math.round(avg).toLocaleString()} ${unit}`
  return {
    status: openStatus(hit, false, slice.weekComplete, enough, good),
    actual: Math.round(avg),
    target,
    progress: mode === 'calories' ? (avg <= target ? 1 : clamp01(target / Math.max(1, avg))) : clamp01(avg / Math.max(1, target)),
    detail,
  }
}

function evalWater(goal: WeekGoal, slice: WeekSlice): GoalEvaluation {
  const target = goal.target ?? 2500
  const dates = slice.elapsed.filter((date) => date < slice.today || slice.drinks.some((drink) => drink.date === date && drink.kind === 'water'))
  const counted = dates.filter((date) => date <= slice.today)
  if (counted.length === 0) {
    return {
      status: slice.weekComplete ? 'miss' : 'pending',
      actual: 0,
      target,
      progress: 0,
      detail: 'No water logged yet',
    }
  }
  const sum = counted.reduce((total, date) => total + waterMl(slice.drinks.filter((drink) => drink.date === date)), 0)
  const avg = sum / counted.length
  const openDays = 7 - counted.length
  const projected = (sum + target * openDays) / 7
  const good = avg >= target
  const hit = slice.weekComplete && good
  return {
    status: openStatus(hit, false, slice.weekComplete, true, projected >= target || good),
    actual: Math.round(avg),
    target,
    progress: clamp01(avg / Math.max(1, target)),
    detail: `Avg ${formatWater(avg, slice.units)}`,
  }
}

function evalNightSnacks(goal: WeekGoal, slice: WeekSlice): GoalEvaluation {
  const target = goal.target ?? 0
  const actual = slice.foods.filter((food) => food.date <= slice.today && isNightSnack(food, slice.nightSnackHour)).length
  const broken = actual > target
  const hit = slice.weekComplete && !broken
  return {
    status: openStatus(hit, broken, slice.weekComplete, true, !broken),
    actual,
    target,
    progress: actual <= target ? 1 : clamp01(target / Math.max(1, actual)),
    detail: `${actual} night snack${actual === 1 ? '' : 's'} · max ${target}`,
  }
}

function bestWeight(goal: WeekGoal, slice: WeekSlice): number | null {
  const values = slice.weights.filter((row) => row.date <= slice.today && row.weightKg > 0).map((row) => row.weightKg)
  if (!values.length) return null
  return goal.direction === 'increase' ? Math.max(...values) : Math.min(...values)
}

function bestMeasure(goal: WeekGoal, slice: WeekSlice, key: 'waistCm' | 'chestCm' | 'hipsCm' | 'neckCm'): number | null {
  const values = slice.measurements
    .filter((row) => row.date <= slice.today && row[key] != null)
    .map((row) => row[key] as number)
  if (!values.length) return null
  return goal.direction === 'increase' ? Math.max(...values) : Math.min(...values)
}

function bestBodyFat(goal: WeekGoal, slice: WeekSlice): number | null {
  const values = slice.weights
    .filter((row) => row.date <= slice.today && row.bodyFatPct != null)
    .map((row) => row.bodyFatPct as number)
  if (!values.length) return null
  return goal.direction === 'increase' ? Math.max(...values) : Math.min(...values)
}

function evalBestNumber(
  goal: WeekGoal,
  slice: WeekSlice,
  actual: number | null,
  noun: string,
  format: (value: number) => string,
): GoalEvaluation {
  if (actual == null || goal.target == null) {
    return {
      status: slice.weekComplete ? 'miss' : 'pending',
      actual: actual ?? 0,
      target: goal.target ?? 0,
      progress: 0,
      detail: slice.weekComplete ? `No ${noun}` : `Log a ${noun}`,
    }
  }
  const continuous = goal.kind === 'weight' || goal.kind === 'waist' || goal.kind === 'body_fat'
  const good = meets(goal.direction, actual, goal.target, continuous)
  return {
    status: openStatus(good, false, slice.weekComplete, true, true),
    actual,
    target: goal.target,
    progress: good ? 1 : progressBetween(goal.startValue, actual, goal.target, goal.direction),
    detail: `${format(actual)} · aim ${format(goal.target)}`,
  }
}

function progressBetween(start: number | undefined, current: number, target: number, direction: Direction): number {
  if (start == null || start === target) {
    if (direction === 'decrease' || direction === 'at_most') return current <= target ? 1 : clamp01(target / Math.max(current, 0.0001))
    return clamp01(current / Math.max(target, 0.0001))
  }
  if (direction === 'decrease' || direction === 'at_most') return clamp01((start - current) / (start - target))
  return clamp01((current - start) / (target - start))
}

export function evaluateOverall(goal: Goal, data: ProfileData, today: string): OverallEvaluation {
  const units = data.profile.units
  if (goal.kind === 'weight') return overallWeight(goal, data.weights, units)
  if (goal.kind === 'waist') return overallMeasure(goal, data.measurements, 'waistCm', units)
  if (goal.kind === 'body_fat') return overallBodyFat(goal, data.weights)
  if (goal.kind === 'workouts_per_week') return overallWorkouts(goal, data, today)
  if (goal.kind === 'no_soda') return overallSoda(goal, data, today)
  if (goal.kind === 'bedtime') return overallBedtime(goal, data, today)
  if (goal.kind === 'steps') return overallDailyHit(goal, data, today, 'steps')
  if (goal.kind === 'calories') return overallDailyHit(goal, data, today, 'calories')
  if (goal.kind === 'protein') return overallDailyHit(goal, data, today, 'protein')
  if (goal.kind === 'water') return overallDailyHit(goal, data, today, 'water')
  if (goal.kind === 'night_snacks') return overallNightSnacks(goal, data, today)
  return overallCustom(goal, data, today)
}

function overallWeight(goal: Goal, weights: WeightEntry[], units: ProfileData['profile']['units']): OverallEvaluation {
  const latest = [...weights].filter((entry) => entry.weightKg > 0).sort((a, b) => a.date.localeCompare(b.date)).at(-1)
  if (!latest || goal.target == null) {
    return { progress: 0, detail: 'Log a weight to see progress', currentLabel: '—', targetLabel: goal.target != null ? formatWeight(goal.target, units) : '—' }
  }
  const start = goal.startValue ?? weights.slice().sort((a, b) => a.date.localeCompare(b.date))[0]?.weightKg ?? latest.weightKg
  return {
    progress: progressBetween(start, latest.weightKg, goal.target, goal.direction),
    detail: `${formatWeight(latest.weightKg, units)} · from ${formatWeight(start, units)}`,
    currentLabel: formatWeight(latest.weightKg, units),
    targetLabel: formatWeight(goal.target, units),
  }
}

function overallMeasure(
  goal: Goal,
  rows: MeasurementEntry[],
  key: 'waistCm',
  units: ProfileData['profile']['units'],
): OverallEvaluation {
  const withValue = rows.filter((row) => row[key] != null).sort((a, b) => a.date.localeCompare(b.date))
  const latest = withValue.at(-1)
  if (!latest || goal.target == null) {
    return { progress: 0, detail: 'Log a measurement to see progress', currentLabel: '—', targetLabel: goal.target != null ? formatLength(goal.target, units) : '—' }
  }
  const current = latest[key] as number
  const start = goal.startValue ?? (withValue[0]?.[key] as number)
  return {
    progress: progressBetween(start, current, goal.target, goal.direction),
    detail: `${formatLength(current, units)} · from ${formatLength(start, units)}`,
    currentLabel: formatLength(current, units),
    targetLabel: formatLength(goal.target, units),
  }
}

function overallBodyFat(goal: Goal, weights: WeightEntry[]): OverallEvaluation {
  const withValue = weights.filter((row) => row.bodyFatPct != null).sort((a, b) => a.date.localeCompare(b.date))
  const latest = withValue.at(-1)
  if (!latest || goal.target == null || latest.bodyFatPct == null) {
    return { progress: 0, detail: 'Log body fat to see progress', currentLabel: '—', targetLabel: goal.target != null ? `${round1(goal.target)}%` : '—' }
  }
  const start = goal.startValue ?? withValue[0]?.bodyFatPct ?? latest.bodyFatPct
  return {
    progress: progressBetween(start, latest.bodyFatPct, goal.target, goal.direction),
    detail: `${round1(latest.bodyFatPct)}% · from ${round1(start)}%`,
    currentLabel: `${round1(latest.bodyFatPct)}%`,
    targetLabel: `${round1(goal.target)}%`,
  }
}

function overallWorkouts(goal: Goal, data: ProfileData, today: string): OverallEvaluation {
  if (!data.program) return { progress: 0, detail: 'No program yet', currentLabel: '—', targetLabel: '—' }
  const startsOn = data.settings.weekStartsOn
  const first = weekStart(data.program.startDate, startsOn)
  const current = weekStart(today, startsOn)
  const need = goal.minimum ?? goal.target ?? data.settings.workoutDaysTarget
  let done = 0
  let hit = 0
  let cursor = first
  while (cursor < current) {
    const end = weekEnd(cursor)
    const days = new Set(data.workouts.filter((row) => row.date >= cursor && row.date <= end).map((row) => row.date))
    done += 1
    if (days.size >= need) hit += 1
    cursor = addDays(cursor, 7)
  }
  if (done === 0) {
    const days = new Set(data.workouts.filter((row) => row.date >= current && row.date <= today).map((row) => row.date))
    const stretch = goal.target ?? need
    return {
      progress: clamp01(days.size / Math.max(1, stretch)),
      detail: `${days.size} workouts this week`,
      currentLabel: `${days.size}`,
      targetLabel: `${stretch}/week`,
    }
  }
  return {
    progress: hit / done,
    detail: `${hit} of ${done} finished weeks hit`,
    currentLabel: `${hit}`,
    targetLabel: `${done} weeks`,
  }
}

function overallSoda(goal: Goal, data: ProfileData, today: string): OverallEvaluation {
  if (!data.program) return { progress: 0, detail: 'No program yet', currentLabel: '—', targetLabel: '—' }
  const from = data.program.startDate > today ? today : data.program.startDate
  if (data.program.startDate > today) {
    return { progress: 0, detail: 'Starts with the program', currentLabel: '0', targetLabel: 'clean days' }
  }
  const dates = eachDate(from, today)
  const strict = goal.strict ?? false
  const clean = dates.filter((date) => !data.drinks.some((drink) => drink.date === date && countsAsSoda(drink.kind, strict))).length
  return {
    progress: dates.length ? clean / dates.length : 0,
    detail: `${clean} of ${dates.length} days soda-free`,
    currentLabel: `${clean}`,
    targetLabel: `${dates.length} days`,
  }
}

function overallBedtime(goal: Goal, data: ProfileData, today: string): OverallEvaluation {
  const targetTime = goal.targetTime ?? data.settings.bedtimeTarget
  const logged = data.sleep.filter((entry) => !data.program || entry.date >= data.program.startDate)
  const relevant = logged.filter((entry) => entry.date <= today)
  if (!relevant.length) return { progress: 0, detail: 'No bedtimes logged', currentLabel: '0', targetLabel: 'nights' }
  const hits = relevant.filter((entry) => isBedtimeHit(entry.bedtime, targetTime)).length
  return {
    progress: hits / relevant.length,
    detail: `${hits} of ${relevant.length} logged nights on time`,
    currentLabel: `${hits}`,
    targetLabel: `${relevant.length} logged`,
  }
}

function overallDailyHit(goal: Goal, data: ProfileData, today: string, mode: 'steps' | 'calories' | 'protein' | 'water'): OverallEvaluation {
  const from = data.program && data.program.startDate <= today ? data.program.startDate : addDays(today, -6)
  const dates = eachDate(from, today)
  let met = 0
  let considered = 0
  for (const date of dates) {
    if (mode === 'steps') {
      const entry = data.steps.find((row) => row.date === date)
      if (!entry) continue
      considered += 1
      if ((goal.target ?? data.settings.stepsTarget) <= entry.steps) met += 1
    } else if (mode === 'water') {
      const amount = waterMl(data.drinks.filter((drink) => drink.date === date))
      if (amount <= 0 && date === today) continue
      if (amount <= 0) continue
      considered += 1
      if (amount >= (goal.target ?? data.settings.waterTargetMl)) met += 1
    } else if (dayHasFoodLog(data.foods, data.drinks, date)) {
      considered += 1
      const foods = data.foods.filter((food) => food.date === date)
      const drinks = data.drinks.filter((drink) => drink.date === date)
      if (mode === 'calories') {
        const calories = foods.reduce((sum, food) => sum + food.calories, 0) + drinks.reduce((sum, drink) => sum + drink.calories, 0)
        if (calories <= (goal.target ?? data.settings.calorieTarget)) met += 1
      } else {
        const protein = foods.reduce((sum, food) => sum + (food.protein ?? 0), 0)
        if (protein >= (goal.target ?? data.settings.proteinTargetG)) met += 1
      }
    }
  }
  if (!considered) return { progress: 0, detail: 'Nothing logged yet', currentLabel: '0', targetLabel: 'days' }
  return {
    progress: met / considered,
    detail: `${met} of ${considered} logged days on target`,
    currentLabel: `${met}`,
    targetLabel: `${considered} days`,
  }
}

function overallNightSnacks(goal: Goal, data: ProfileData, today: string): OverallEvaluation {
  if (!data.program || data.program.startDate > today) {
    return { progress: 0, detail: 'Starts with the program', currentLabel: '0', targetLabel: 'per week' }
  }
  const weeks = Math.max(1, programWeekIndex(data.program.startDate, today, data.settings.weekStartsOn))
  const count = data.foods.filter((food) => food.date >= data.program!.startDate && food.date <= today && isNightSnack(food, data.settings.nightSnackHour)).length
  const allowed = (goal.target ?? 0) * weeks
  return {
    progress: count <= allowed ? 1 : clamp01(allowed / Math.max(1, count)),
    detail: `${count} night snacks · room for about ${allowed}`,
    currentLabel: `${count}`,
    targetLabel: `${allowed} total`,
  }
}

function overallCustom(goal: Goal, data: ProfileData, today: string): OverallEvaluation {
  if (goal.manualCurrent != null && goal.target != null && goal.target > 0) {
    return {
      progress: clamp01(goal.manualCurrent / goal.target),
      detail: `${goal.manualCurrent} of ${goal.target}${goal.unit ? ` ${goal.unit}` : ''}`,
      currentLabel: `${goal.manualCurrent}`,
      targetLabel: `${goal.target}`,
    }
  }
  const weeks = data.weeks.filter((week) => week.weekStart <= weekStart(today, data.settings.weekStartsOn))
  const checked = weeks.filter((week) => week.goals.some((item) => item.sourceGoalId === goal.id && item.checked)).length
  return {
    progress: weeks.length ? checked / weeks.length : 0,
    detail: weeks.length ? `${checked} of ${weeks.length} weeks checked` : 'Check it off each week',
    currentLabel: `${checked}`,
    targetLabel: weeks.length ? `${weeks.length} weeks` : '—',
  }
}

export function findWeek(weeks: WeekPlan[], weekStartDate: string): WeekPlan | undefined {
  return weeks.find((week) => week.weekStart === weekStartDate)
}

export function primaryWeightGoal(goals: Goal[]): Goal | undefined {
  return (
    goals.find((goal) => goal.kind === 'weight' && (goal.horizonWeeks == null || goal.horizonWeeks <= 16)) ??
    goals.find((goal) => goal.kind === 'weight')
  )
}
