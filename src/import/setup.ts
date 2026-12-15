import { formatISODate, isValidISODate, isValidTime, programWeekIndex, weekStart } from '../domain/dates.ts'
import { defaultDirection, deriveWeekGoals } from '../domain/goals.ts'
import { suggestCalories, suggestProtein, suggestWaterMl } from '../domain/nutrition.ts'
import type {
  ActivityLevel,
  Direction,
  Goal,
  GoalKind,
  MealPlan,
  MealType,
  MeasurementEntry,
  Profile,
  ProfileSettings,
  Program,
  Sex,
  ThemeMode,
  Units,
  WeekGoal,
  WeekPlan,
  WeightEntry,
} from '../domain/types.ts'
import { displayWaterToMl, ftInToCm, inToCm, lbToKg } from '../domain/units.ts'
import { decodePayload, encodePayload } from './payload.ts'

export { decodePayload, encodePayload }

const SEXES: Sex[] = ['female', 'male', 'other']
const ACTIVITIES: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very']
const KINDS: GoalKind[] = [
  'weight', 'waist', 'body_fat', 'workouts_per_week', 'no_soda', 'bedtime', 'steps',
  'calories', 'protein', 'water', 'night_snacks', 'custom',
]

export interface SetupGoal {
  kind: GoalKind
  title?: string
  direction?: Direction
  target?: number
  unit?: string
  start?: number
  targetTime?: string
  nightsPerWeek?: number
  minimum?: number
  horizonWeeks?: number
  strict?: boolean
  manual?: boolean
  notes?: string
}

export interface SetupFile {
  version: 1
  profile: {
    name: string
    sex: Sex
    age: number
    heightIn?: number
    heightCm?: number
    weightLb?: number
    weightKg?: number
    activityLevel: ActivityLevel
    units?: Units
    dietaryNeeds?: string[]
    allergies?: string
    foodPreferences?: string
  }
  settings?: {
    calorieTarget?: number
    proteinTargetG?: number
    carbsTargetG?: number
    fatTargetG?: number
    waterTargetOz?: number
    waterTargetMl?: number
    bedtimeTarget?: string
    bedtimeNights?: number
    stepsTarget?: number
    nightSnackHour?: number
    weekStartsOn?: number
    checkInWeekday?: number
    strictSoda?: boolean
    theme?: ThemeMode
    workoutDays?: number
    workoutMinimum?: number
  }
  program?: {
    name?: string
    lengthWeeks?: number
    startDate?: string
  }
  goals?: SetupGoal[]
  /** Goals for the current week. Omit to build them from the overall goals. */
  weekGoals?: SetupGoal[]
  /** One imported week. Replaces only that week and leaves logs alone. */
  mealPlan?: SetupMealPlan
  /** Extra weeks in the same import. */
  mealPlans?: SetupMealPlan[]
  /** Baseline body check-in. Shown on the Body tab with the first weigh-in. */
  bodyCheckIn?: SetupBodyCheckIn
}

export interface SetupBodyCheckIn {
  date?: string
  weightLb?: number
  weightKg?: number
  waistIn?: number
  waistCm?: number
  chestIn?: number
  chestCm?: number
  hipsIn?: number
  hipsCm?: number
  neckIn?: number
  neckCm?: number
  armIn?: number
  armCm?: number
  thighIn?: number
  thighCm?: number
  note?: string
}

export interface SetupMeal {
  slot: MealType | 'snacks'
  name: string
  portion: string
  ingredients?: string[]
  calories: number
  protein?: number
  carbs?: number
  fat?: number
}

export interface SetupMealDay {
  date: string
  meals: SetupMeal[]
}

export interface SetupMealPlan {
  weekStart?: string
  notes?: string
  days: SetupMealDay[]
}

export interface MaterializedSetup {
  profile: Profile
  settings: ProfileSettings
  program: Program
  goals: Goal[]
  week: WeekPlan
  weight: WeightEntry
  measurement?: MeasurementEntry
  mealPlans: MealPlan[]
}

export function parseSetup(input: string): { ok: true; value: SetupFile } | { ok: false; error: string } {
  let text = input.trim()
  if (!text) return { ok: false, error: 'Paste a JSON setup first.' }
  if (!text.startsWith('{')) {
    try {
      text = decodePayload(text)
    } catch {
      return { ok: false, error: 'Could not read that payload. Paste the JSON, or use a base64url link.' }
    }
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That is not valid JSON.' }
  }
  const validated = validateSetup(raw)
  if (typeof validated === 'string') return { ok: false, error: validated }
  return { ok: true, value: validated }
}

export function materializeSetup(
  file: SetupFile,
  options: { now?: Date; id?: () => string; profileId?: string; createdAt?: string } = {},
): MaterializedSetup {
  const now = options.now ?? new Date()
  const id = options.id ?? (() => crypto.randomUUID())
  const iso = now.toISOString()
  const today = formatISODate(now)
  const units = file.profile.units ?? ((file.profile.heightCm != null || file.profile.weightKg != null) && file.profile.heightIn == null && file.profile.weightLb == null ? 'metric' : 'us')
  const heightCm = file.profile.heightCm ?? ftInToCm(Math.floor((file.profile.heightIn ?? 0) / 12), (file.profile.heightIn ?? 0) % 12)
  const weightKg = file.profile.weightKg ?? lbToKg(file.profile.weightLb ?? 0)
  const profileId = options.profileId ?? id()
  const profile: Profile = {
    id: profileId,
    name: file.profile.name.trim(),
    sex: file.profile.sex,
    age: file.profile.age,
    heightCm,
    activityLevel: file.profile.activityLevel,
    dietaryNeeds: file.profile.dietaryNeeds ?? [],
    allergies: file.profile.allergies?.trim() ?? '',
    foodPreferences: file.profile.foodPreferences?.trim() ?? '',
    units,
    createdAt: options.createdAt ?? iso,
    updatedAt: iso,
  }

  const programId = id()
  const program: Program = {
    id: programId,
    profileId,
    name: file.program?.name?.trim() || 'My challenge',
    lengthWeeks: file.program?.lengthWeeks ?? 8,
    startDate: file.program?.startDate ?? today,
    status: 'active',
    createdAt: iso,
    updatedAt: iso,
  }

  const goals = (file.goals ?? []).map((raw) => toGoal(raw, profile, weightKg, profileId, programId, id, iso))
  const loss = goals.find((goal) => goal.kind === 'weight' && goal.direction !== 'increase' && goal.target != null && goal.startValue != null)
  const suggestion = suggestCalories({
    sex: profile.sex,
    weightKg,
    heightCm,
    age: profile.age,
    activity: profile.activityLevel,
    weightGoal: loss && loss.target != null && loss.startValue != null
      ? { direction: loss.direction, startKg: loss.startValue, targetKg: loss.target, weeks: loss.horizonWeeks ?? program.lengthWeeks }
      : undefined,
  })
  const cutting = goals.some((goal) => goal.kind === 'weight' && goal.direction === 'decrease')
  const settingsInput = file.settings ?? {}
  const bedtimeGoal = goals.find((goal) => goal.kind === 'bedtime')
  const workoutGoal = goals.find((goal) => goal.kind === 'workouts_per_week')
  const sodaGoal = goals.find((goal) => goal.kind === 'no_soda')
  const stepsGoal = goals.find((goal) => goal.kind === 'steps')
  const settings: ProfileSettings = {
    id: profileId,
    profileId,
    calorieTarget: settingsInput.calorieTarget ?? suggestion.suggested,
    proteinTargetG: settingsInput.proteinTargetG ?? suggestProtein(weightKg, cutting),
    carbsTargetG: settingsInput.carbsTargetG,
    fatTargetG: settingsInput.fatTargetG,
    waterTargetMl: settingsInput.waterTargetMl ?? (settingsInput.waterTargetOz != null ? displayWaterToMl(settingsInput.waterTargetOz, 'us') : suggestWaterMl(weightKg)),
    bedtimeTarget: settingsInput.bedtimeTarget ?? bedtimeGoal?.targetTime ?? '22:30',
    bedtimeNightsTarget: settingsInput.bedtimeNights ?? bedtimeGoal?.perWeek ?? 5,
    stepsTarget: settingsInput.stepsTarget ?? stepsGoal?.target ?? 8000,
    workoutDaysTarget: settingsInput.workoutDays ?? workoutGoal?.target ?? 3,
    workoutDaysMinimum: settingsInput.workoutMinimum ?? workoutGoal?.minimum,
    nightSnackHour: settingsInput.nightSnackHour ?? 20,
    weekStartsOn: settingsInput.weekStartsOn ?? 1,
    checkInWeekday: settingsInput.checkInWeekday ?? 0,
    strictSoda: settingsInput.strictSoda ?? sodaGoal?.strict ?? false,
    theme: settingsInput.theme ?? 'system',
    updatedAt: iso,
  }

  const startsOn = settings.weekStartsOn
  const firstWeek = weekStart(program.startDate, startsOn)
  const currentWeek = weekStart(today, startsOn)
  const weekStartDate = currentWeek < firstWeek ? firstWeek : currentWeek
  const weekIndex = Math.max(1, programWeekIndex(program.startDate, weekStartDate, startsOn))
  const weekGoals: WeekGoal[] = file.weekGoals?.length
    ? file.weekGoals.map((raw) => {
        const full = toGoal(raw, profile, weightKg, profileId, programId, id, iso)
        return {
          id: id(),
          sourceGoalId: undefined,
          kind: full.kind,
          title: full.title,
          direction: full.direction,
          target: full.target,
          unit: full.unit,
          startValue: full.startValue,
          targetTime: full.targetTime,
          perWeek: full.perWeek,
          minimum: full.minimum,
          strict: full.strict,
          manual: full.manual,
          checked: false,
          notes: full.notes,
        }
      })
    : deriveWeekGoals(goals, weekIndex, program.lengthWeeks, id)

  const week: WeekPlan = {
    id: id(),
    profileId,
    programId,
    weekStart: weekStartDate,
    weekIndex,
    goals: weekGoals,
    createdAt: iso,
    updatedAt: iso,
  }
  const checkIn = file.bodyCheckIn
  const checkWeightKg = checkInWeightKg(checkIn)
  const measurement = measurementFromCheckIn(checkIn, profileId, id, iso, today)
  const weight: WeightEntry = {
    id: id(),
    profileId,
    date: measurement || checkWeightKg != null ? (checkIn?.date ?? today) : today,
    weightKg: checkWeightKg ?? weightKg,
    note: checkIn?.note,
    loggedAt: iso,
    updatedAt: iso,
  }
  return { profile, settings, program, goals, week, weight, measurement, mealPlans: mealPlansFromSetup(file, profileId, id, now) }
}

export function mealPlansFromSetup(file: SetupFile, profileId: string, id: () => string, now = new Date()): MealPlan[] {
  const blocks = [...(file.mealPlan ? [file.mealPlan] : []), ...(file.mealPlans ?? [])]
  const startsOn = file.settings?.weekStartsOn ?? 1
  const iso = now.toISOString()
  return blocks.map((block) => {
    const days = block.days.map((day) => ({
      date: day.date,
      meals: day.meals.map((meal) => ({
        id: id(),
        slot: meal.slot === 'snacks' ? 'snack' as const : meal.slot,
        name: meal.name.trim(),
        portion: meal.portion.trim(),
        ingredients: meal.ingredients ?? [],
        calories: Math.round(meal.calories),
        protein: Math.round(meal.protein ?? 0),
        carbs: meal.carbs,
        fat: meal.fat,
      })),
    }))
    const weekStartDate = block.weekStart ?? weekStart(days[0]?.date ?? formatISODate(now), startsOn)
    return {
      id: id(),
      profileId,
      weekStart: weekStartDate,
      generatorId: 'import',
      calorieTarget: file.settings?.calorieTarget ?? 0,
      proteinTarget: file.settings?.proteinTargetG ?? 0,
      notes: block.notes ? [block.notes] : [],
      days,
      createdAt: iso,
      updatedAt: iso,
    }
  })
}

function toGoal(raw: SetupGoal, profile: Profile, weightKg: number, profileId: string, programId: string, id: () => string, iso: string): Goal {
  const kind = raw.kind
  const direction = raw.direction ?? defaultDirection(kind)
  return {
    id: id(),
    profileId,
    programId,
    kind,
    title: raw.title?.trim() || defaultTitle(kind),
    direction,
    target: convertMeasure(kind, raw.target, raw.unit, profile.units),
    unit: canonicalUnit(kind, raw.unit),
    startValue: convertMeasure(kind, raw.start, raw.unit, profile.units) ?? (kind === 'weight' ? weightKg : undefined),
    targetTime: raw.targetTime,
    perWeek: raw.nightsPerWeek,
    minimum: raw.minimum,
    horizonWeeks: raw.horizonWeeks,
    strict: raw.strict,
    manual: kind === 'custom' || raw.manual === true,
    notes: raw.notes,
    createdAt: iso,
    updatedAt: iso,
  }
}

function convertMeasure(kind: GoalKind, value: number | undefined, unit: string | undefined, units: Units): number | undefined {
  if (value == null) return undefined
  const label = unit?.toLowerCase().trim()
  if (kind === 'weight') {
    if (label === 'kg' || label === 'kilogram' || label === 'kilograms') return value
    if (label === 'lb' || label === 'lbs' || label === 'pound' || label === 'pounds' || (!label && units === 'us')) return lbToKg(value)
    return value
  }
  if (kind === 'waist') {
    if (label === 'cm') return value
    if (label === 'in' || label === 'inch' || label === 'inches' || (!label && units === 'us')) return inToCm(value)
    return value
  }
  if (kind === 'water') {
    if (label === 'ml') return value
    if (label === 'oz' || label === 'fl oz' || (!label && units === 'us')) return displayWaterToMl(value, 'us')
    return value
  }
  return value
}

function canonicalUnit(kind: GoalKind, unit?: string): string | undefined {
  if (kind === 'weight') return 'kg'
  if (kind === 'waist') return 'cm'
  if (kind === 'water') return 'ml'
  if (kind === 'body_fat') return '%'
  if (kind === 'calories') return 'kcal'
  if (kind === 'protein') return 'g'
  if (kind === 'custom') return unit
  return unit
}

function defaultTitle(kind: GoalKind): string {
  const titles: Record<GoalKind, string> = {
    weight: 'Weight',
    waist: 'Waist',
    body_fat: 'Body fat',
    workouts_per_week: 'Workouts',
    no_soda: 'No soda',
    bedtime: 'Bedtime',
    steps: 'Steps',
    calories: 'Calories',
    protein: 'Protein',
    water: 'Water',
    night_snacks: 'Night snacks',
    custom: 'Custom goal',
  }
  return titles[kind]
}

function checkInWeightKg(checkIn?: SetupBodyCheckIn): number | undefined {
  if (!checkIn) return undefined
  if (checkIn.weightKg != null) return checkIn.weightKg
  if (checkIn.weightLb != null) return lbToKg(checkIn.weightLb)
  return undefined
}

function lengthToCm(inches?: number, cm?: number): number | undefined {
  if (cm != null) return cm
  if (inches != null) return inToCm(inches)
  return undefined
}

function measurementFromCheckIn(
  checkIn: SetupBodyCheckIn | undefined,
  profileId: string,
  id: () => string,
  iso: string,
  today: string,
): MeasurementEntry | undefined {
  if (!checkIn) return undefined
  const waistCm = lengthToCm(checkIn.waistIn, checkIn.waistCm)
  const chestCm = lengthToCm(checkIn.chestIn, checkIn.chestCm)
  const hipsCm = lengthToCm(checkIn.hipsIn, checkIn.hipsCm)
  const neckCm = lengthToCm(checkIn.neckIn, checkIn.neckCm)
  const armCm = lengthToCm(checkIn.armIn, checkIn.armCm)
  const thighCm = lengthToCm(checkIn.thighIn, checkIn.thighCm)
  if ([waistCm, chestCm, hipsCm, neckCm, armCm, thighCm].every((value) => value == null)) return undefined
  return {
    id: id(),
    profileId,
    date: checkIn.date ?? today,
    waistCm,
    chestCm,
    hipsCm,
    neckCm,
    armCm,
    thighCm,
    loggedAt: iso,
    updatedAt: iso,
  }
}

function validateSetup(raw: unknown): SetupFile | string {
  if (!raw || typeof raw !== 'object') return 'The setup needs to be a JSON object.'
  const record = raw as Record<string, unknown>
  if (record.version !== 1) return 'Set "version" to 1.'
  if (!record.profile || typeof record.profile !== 'object') return 'Add a profile object.'
  const profile = record.profile as Record<string, unknown>
  if (typeof profile.name !== 'string' || !profile.name.trim()) return 'Profile name is required.'
  if (!SEXES.includes(profile.sex as Sex)) return 'Profile sex must be female, male, or other.'
  if (!Number.isInteger(profile.age) || (profile.age as number) < 13 || (profile.age as number) > 100) return 'Age needs to be a whole number from 13 to 100.'
  if (!ACTIVITIES.includes(profile.activityLevel as ActivityLevel)) return 'Activity level must be sedentary, light, moderate, active, or very.'
  const units = profile.units
  if (units != null && units !== 'us' && units !== 'metric') return 'Units must be us or metric.'
  if (profile.heightIn == null && profile.heightCm == null) return 'Add heightIn or heightCm.'
  if (profile.weightLb == null && profile.weightKg == null) return 'Add weightLb or weightKg.'
  if (profile.heightIn != null && !inRange(profile.heightIn, 48, 90)) return 'heightIn looks out of range.'
  if (profile.heightCm != null && !inRange(profile.heightCm, 120, 230)) return 'heightCm looks out of range.'
  if (profile.weightLb != null && !inRange(profile.weightLb, 70, 700)) return 'weightLb looks out of range.'
  if (profile.weightKg != null && !inRange(profile.weightKg, 30, 320)) return 'weightKg looks out of range.'
  if (profile.dietaryNeeds != null && !stringArray(profile.dietaryNeeds)) return 'dietaryNeeds must be a list of strings.'
  if (profile.allergies != null && typeof profile.allergies !== 'string') return 'allergies must be a string.'
  if (profile.foodPreferences != null && typeof profile.foodPreferences !== 'string') return 'foodPreferences must be a string.'

  const settings = record.settings
  if (settings != null) {
    const error = validateSettings(settings)
    if (error) return error
  }
  const program = record.program
  if (program != null) {
    const error = validateProgram(program)
    if (error) return error
  }
  for (const key of ['goals', 'weekGoals'] as const) {
    const list = record[key]
    if (list == null) continue
    if (!Array.isArray(list)) return `${key} must be a list.`
    for (const item of list) {
      const error = validateGoal(item)
      if (error) return error
    }
  }
  if (record.mealPlan != null) {
    const error = validateMealPlan(record.mealPlan)
    if (error) return error
  }
  if (record.mealPlans != null) {
    if (!Array.isArray(record.mealPlans)) return 'mealPlans must be a list.'
    for (const plan of record.mealPlans) {
      const error = validateMealPlan(plan)
      if (error) return error
    }
  }
  if (record.bodyCheckIn != null) {
    const error = validateBodyCheckIn(record.bodyCheckIn)
    if (error) return error
  }

  return raw as SetupFile
}

function validateBodyCheckIn(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'bodyCheckIn must be an object.'
  const checkIn = value as Record<string, unknown>
  if (typeof checkIn.date !== 'string' || !isValidISODate(checkIn.date)) return 'bodyCheckIn.date must be YYYY-MM-DD.'
  if (checkIn.note != null && typeof checkIn.note !== 'string') return 'bodyCheckIn.note must be a string.'
  const error =
    optionalRange(checkIn.weightLb, 'bodyCheckIn.weightLb', 70, 700) ??
    optionalRange(checkIn.weightKg, 'bodyCheckIn.weightKg', 30, 320) ??
    optionalRange(checkIn.waistIn, 'bodyCheckIn.waistIn', 8, 80) ??
    optionalRange(checkIn.waistCm, 'bodyCheckIn.waistCm', 20, 200) ??
    optionalRange(checkIn.chestIn, 'bodyCheckIn.chestIn', 8, 80) ??
    optionalRange(checkIn.chestCm, 'bodyCheckIn.chestCm', 20, 200) ??
    optionalRange(checkIn.hipsIn, 'bodyCheckIn.hipsIn', 8, 80) ??
    optionalRange(checkIn.hipsCm, 'bodyCheckIn.hipsCm', 20, 200) ??
    optionalRange(checkIn.neckIn, 'bodyCheckIn.neckIn', 8, 30) ??
    optionalRange(checkIn.neckCm, 'bodyCheckIn.neckCm', 20, 80) ??
    optionalRange(checkIn.armIn, 'bodyCheckIn.armIn', 8, 40) ??
    optionalRange(checkIn.armCm, 'bodyCheckIn.armCm', 20, 100) ??
    optionalRange(checkIn.thighIn, 'bodyCheckIn.thighIn', 8, 50) ??
    optionalRange(checkIn.thighCm, 'bodyCheckIn.thighCm', 20, 130)
  return error
}

function optionalRange(value: unknown, label: string, min: number, max: number): string | null {
  if (value == null) return null
  if (!inRange(value, min, max)) return `${label} looks out of range.`
  return null
}

const MEAL_SLOTS = new Set(['breakfast', 'lunch', 'dinner', 'snack', 'snacks'])

function validateMealPlan(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'mealPlan must be an object.'
  const plan = value as Record<string, unknown>
  if (plan.weekStart != null && (typeof plan.weekStart !== 'string' || !isValidISODate(plan.weekStart))) return 'mealPlan.weekStart must be YYYY-MM-DD.'
  if (plan.notes != null && typeof plan.notes !== 'string') return 'mealPlan.notes must be a string.'
  if (!Array.isArray(plan.days) || plan.days.length === 0) return 'mealPlan.days needs at least one day.'
  for (const day of plan.days) {
    if (!day || typeof day !== 'object') return 'Each meal-plan day must be an object.'
    const record = day as Record<string, unknown>
    if (typeof record.date !== 'string' || !isValidISODate(record.date)) return 'Each meal-plan day needs a YYYY-MM-DD date.'
    if (!Array.isArray(record.meals) || record.meals.length === 0) return `Add at least one meal on ${record.date}.`
    for (const meal of record.meals) {
      if (!meal || typeof meal !== 'object') return 'Each meal must be an object.'
      const item = meal as Record<string, unknown>
      if (typeof item.slot !== 'string' || !MEAL_SLOTS.has(item.slot)) return 'Meal slot must be breakfast, lunch, dinner, or snack.'
      if (typeof item.name !== 'string' || !item.name.trim()) return 'Each meal needs a name.'
      if (typeof item.portion !== 'string' || !item.portion.trim()) return `Add a portion for ${item.name}.`
      if (typeof item.calories !== 'number' || item.calories < 0) return `Calories for ${item.name} must be a number.`
      if (item.protein != null && typeof item.protein !== 'number') return `Protein for ${item.name} must be a number.`
      if (item.ingredients != null && !stringArray(item.ingredients)) return `Ingredients for ${item.name} must be a list of strings.`
    }
  }
  return null
}

function validateSettings(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'Settings must be an object.'
  const settings = value as Record<string, unknown>
  if (settings.calorieTarget != null && !inRange(settings.calorieTarget, 800, 6000)) return 'calorieTarget looks out of range.'
  if (settings.proteinTargetG != null && !inRange(settings.proteinTargetG, 20, 400)) return 'proteinTargetG looks out of range.'
  if (settings.bedtimeTarget != null && (typeof settings.bedtimeTarget !== 'string' || !isValidTime(settings.bedtimeTarget))) return 'bedtimeTarget must be HH:MM.'
  if (settings.weekStartsOn != null && !inRange(settings.weekStartsOn, 0, 6)) return 'weekStartsOn must be 0–6.'
  if (settings.checkInWeekday != null && !inRange(settings.checkInWeekday, 0, 6)) return 'checkInWeekday must be 0–6.'
  if (settings.nightSnackHour != null && !inRange(settings.nightSnackHour, 0, 23)) return 'nightSnackHour must be 0–23.'
  if (settings.theme != null && !['system', 'dark', 'light'].includes(settings.theme as string)) return 'theme must be system, dark, or light.'
  return null
}

function validateProgram(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'Program must be an object.'
  const program = value as Record<string, unknown>
  if (program.lengthWeeks != null && (!Number.isInteger(program.lengthWeeks) || (program.lengthWeeks as number) < 1 || (program.lengthWeeks as number) > 104)) {
    return 'lengthWeeks must be a whole number from 1 to 104.'
  }
  if (program.startDate != null && (typeof program.startDate !== 'string' || !isValidISODate(program.startDate))) return 'startDate must be YYYY-MM-DD.'
  if (program.name != null && typeof program.name !== 'string') return 'Program name must be a string.'
  return null
}

function validateGoal(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'Each goal must be an object.'
  const goal = value as Record<string, unknown>
  if (!KINDS.includes(goal.kind as GoalKind)) return `Unknown goal kind "${String(goal.kind)}".`
  if (goal.targetTime != null && (typeof goal.targetTime !== 'string' || !isValidTime(goal.targetTime))) return 'targetTime must be HH:MM.'
  if (goal.target != null && typeof goal.target !== 'number') return 'Goal target must be a number.'
  if (goal.nightsPerWeek != null && !inRange(goal.nightsPerWeek, 1, 7)) return 'nightsPerWeek must be 1–7.'
  return null
}

function inRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}
