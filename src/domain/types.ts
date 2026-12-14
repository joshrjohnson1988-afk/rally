/** On-device records. Every row has an id plus updatedAt, and deletes are
 * tombstones (deletedAt) so a sync backend can be added later without a rewrite.
 * Profile-scoped rows carry profileId. One device can hold many profiles.
 */

export type Sex = 'female' | 'male' | 'other'
export type Units = 'us' | 'metric'
export type ThemeMode = 'system' | 'dark' | 'light'
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very'
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type DrinkKind = 'soda' | 'soda-zero' | 'water' | 'other'
export type WorkoutType =
  | 'walk'
  | 'run'
  | 'gym'
  | 'bike'
  | 'hike'
  | 'swim'
  | 'sport'
  | 'home'
  | 'yoga'
  | 'other'

export type GoalKind =
  | 'weight'
  | 'waist'
  | 'body_fat'
  | 'workouts_per_week'
  | 'no_soda'
  | 'bedtime'
  | 'steps'
  | 'calories'
  | 'protein'
  | 'water'
  | 'night_snacks'
  | 'custom'

export type Direction = 'decrease' | 'increase' | 'at_least' | 'at_most' | 'avoid'
export type RecordSource = 'manual' | 'ai-estimate' | 'ai-extracted' | 'usda' | 'fatsecret' | 'open-food-facts'
export type ProgramStatus = 'active' | 'completed' | 'archived'

export interface Profile {
  id: string
  name: string
  sex: Sex
  age: number
  heightCm: number
  activityLevel: ActivityLevel
  dietaryNeeds: string[]
  allergies: string
  foodPreferences: string
  units: Units
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export interface ProfileSettings {
  id: string
  profileId: string
  calorieTarget: number
  proteinTargetG: number
  carbsTargetG?: number
  fatTargetG?: number
  waterTargetMl: number
  bedtimeTarget: string
  bedtimeNightsTarget: number
  stepsTarget: number
  workoutDaysTarget: number
  workoutDaysMinimum?: number
  nightSnackHour: number
  weekStartsOn: number
  checkInWeekday: number
  strictSoda: boolean
  theme: ThemeMode
  updatedAt: string
  deletedAt?: string
}

export interface Program {
  id: string
  profileId: string
  name: string
  lengthWeeks: number
  startDate: string
  status: ProgramStatus
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

/** Targets are stored in canonical units: kg, cm, ml, kcal, g, percent, or a count. */
export interface Goal {
  id: string
  profileId: string
  programId: string
  kind: GoalKind
  title: string
  direction: Direction
  target?: number
  /** Canonical unit, or a free-text unit for custom goals ("dinners"). */
  unit?: string
  startValue?: number
  targetTime?: string
  perWeek?: number
  minimum?: number
  /** Weeks to pace a numeric body goal. Defaults to the program length. */
  horizonWeeks?: number
  strict?: boolean
  manual: boolean
  manualCurrent?: number
  notes?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export interface WeekGoal {
  id: string
  sourceGoalId?: string
  kind: GoalKind
  title: string
  direction: Direction
  target?: number
  unit?: string
  startValue?: number
  targetTime?: string
  perWeek?: number
  minimum?: number
  strict?: boolean
  manual: boolean
  checked: boolean
  notes?: string
}

export interface WeekCheckIn {
  completedAt: string
  notes: string
  results: WeekCheckResult[]
}

export interface WeekCheckResult {
  goalId: string
  hit: boolean
  actual?: number
  detail: string
}

export interface WeekPlan {
  id: string
  profileId: string
  programId: string
  weekStart: string
  weekIndex: number
  goals: WeekGoal[]
  checkIn?: WeekCheckIn
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

export interface FoodEntry {
  id: string
  profileId: string
  date: string
  meal: MealType
  name: string
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  quantity?: number
  servingLabel?: string
  loggedAt: string
  /** When the meal was eaten, if known. loggedAt is when it was entered. */
  occurredAt?: string
  favoriteId?: string
  recipeId?: string
  /** Upstream food id. FatSecret allows this to be kept. */
  externalId?: string
  /** Upstream serving id. FatSecret allows this to be kept. */
  servingId?: string
  source?: RecordSource
  /** Numbers confirmed when this row was logged. A later database change does not rewrite them. */
  nutritionSnapshot?: NutritionSnapshot
  updatedAt: string
  deletedAt?: string
}

export interface NutritionSnapshot {
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  quantity?: number
  servingLabel?: string
  source?: RecordSource
  externalId?: string
  servingId?: string
  status: 'verified' | 'estimate'
}

export interface FavoriteFood {
  id: string
  profileId: string
  name: string
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  useCount: number
  lastUsedAt: string
  source?: RecordSource
  externalId?: string
  servingId?: string
  updatedAt: string
  deletedAt?: string
}

export interface DrinkEntry {
  id: string
  profileId: string
  date: string
  kind: DrinkKind
  name: string
  amountMl: number
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  loggedAt: string
  occurredAt?: string
  source?: RecordSource
  updatedAt: string
  deletedAt?: string
}

export interface WorkoutEntry {
  id: string
  profileId: string
  date: string
  type: WorkoutType
  minutes: number
  caloriesBurned?: number
  distanceMi?: number
  note?: string
  loggedAt: string
  occurredAt?: string
  source?: RecordSource
  updatedAt: string
  deletedAt?: string
}

export interface WeightEntry {
  id: string
  profileId: string
  date: string
  weightKg: number
  bodyFatPct?: number
  muscleKg?: number
  waterPct?: number
  boneKg?: number
  visceralFat?: number
  /** Optional reading from a smart scale. Calculated BMI is shown separately. */
  bmi?: number
  note?: string
  loggedAt: string
  /** When the weigh-in happened. loggedAt is when it was entered. */
  occurredAt?: string
  source?: RecordSource
  updatedAt: string
  deletedAt?: string
}

export interface MeasurementEntry {
  id: string
  profileId: string
  date: string
  waistCm?: number
  chestCm?: number
  hipsCm?: number
  neckCm?: number
  armCm?: number
  thighCm?: number
  loggedAt: string
  occurredAt?: string
  source?: RecordSource
  updatedAt: string
  deletedAt?: string
}

export interface SleepEntry {
  id: string
  profileId: string
  /** Calendar date of the night you went to bed. */
  date: string
  bedtime: string
  wakeDate?: string
  wakeTime?: string
  loggedAt: string
  occurredAt?: string
  updatedAt: string
  deletedAt?: string
}

export interface StepsEntry {
  id: string
  profileId: string
  date: string
  steps: number
  loggedAt?: string
  occurredAt?: string
  source?: RecordSource
  updatedAt: string
  deletedAt?: string
}

export interface PlannedMeal {
  id: string
  slot: MealType
  name: string
  /** Portion for this person, for example "6 oz chicken, 1 cup rice". */
  portion: string
  ingredients: string[]
  calories: number
  protein: number
  carbs?: number
  fat?: number
  recipeId?: string
  tags?: string[]
  note?: string
  /** Set when this planned meal was skipped. It is not eaten. */
  skipped?: boolean
  /** Portion multiplier for this profile only. 1 is the saved plan. */
  scale?: number
  /** Set when this meal replaced the one originally on the plan. */
  substituted?: boolean
  originalName?: string
}

export interface ProgressPhoto {
  id: string
  profileId: string
  date: string
  mime: string
  blob: Blob
  updatedAt: string
  deletedAt?: string
}

export interface PlannedDay {
  date: string
  meals: PlannedMeal[]
}

export interface MealPlan {
  id: string
  profileId: string
  weekStart: string
  generatorId: string
  calorieTarget: number
  proteinTarget: number
  notes: string[]
  days: PlannedDay[]
  createdAt: string
  updatedAt: string
  deletedAt?: string
  /** Set when a suggestion replaced this week. The meals stay so the plan can be restored. */
  supersededAt?: string
}

/** Progress photo as stored in a backup file. Blobs cannot live in JSON. */
export interface BackupPhoto {
  id: string
  profileId: string
  date: string
  mime: string
  /** Raw base64 of the image bytes. No data: prefix. */
  dataBase64: string
  updatedAt: string
  deletedAt?: string
}

export interface BackupFile {
  format: 'rally-backup'
  /** 1 is the original log export. 2 adds progress photos. */
  version: 1 | 2 | 3
  /** SHA-256 of the file with checksum removed. Present on version 3. */
  checksum?: string
  /** Counts per collection. Present on version 3. */
  summary?: Record<string, number>
  exportedAt: string
  profiles: Profile[]
  settings: ProfileSettings[]
  programs: Program[]
  goals: Goal[]
  weeks: WeekPlan[]
  foods: FoodEntry[]
  favorites: FavoriteFood[]
  drinks: DrinkEntry[]
  workouts: WorkoutEntry[]
  weights: WeightEntry[]
  measurements: MeasurementEntry[]
  sleep: SleepEntry[]
  steps: StepsEntry[]
  mealPlans: MealPlan[]
  /** Required on version 2. Absent on version 1. */
  photos?: BackupPhoto[]
}

export interface ProfileData {
  profile: Profile
  settings: ProfileSettings
  program: Program | null
  goals: Goal[]
  weeks: WeekPlan[]
  foods: FoodEntry[]
  favorites: FavoriteFood[]
  drinks: DrinkEntry[]
  workouts: WorkoutEntry[]
  weights: WeightEntry[]
  measurements: MeasurementEntry[]
  sleep: SleepEntry[]
  steps: StepsEntry[]
  mealPlans: MealPlan[]
  photos: ProgressPhoto[]
}

export const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack']

export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
}
