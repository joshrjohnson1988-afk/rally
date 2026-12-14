/* The provider and hook live together; fast refresh does not apply to this module. */
/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { backupSummary, validateBackup } from '../data/backup.ts'
import { createRepository } from '../data/repository.ts'
import type { LoadedDatabase, Repository, StoreName } from '../data/repository.ts'
import { addDays, isBedtimeHit, programWeekIndex, todayIso } from '../domain/dates.ts'
import { confirmFoodSnapshot, loggedAtForMeal, perServingFood, plannedMealSnapshot, waterMl } from '../domain/food.ts'
import { householdMealPlans } from '../nutrition/householdPlan.ts'
import { scalePlannedMeal } from '../domain/nutritionDay.ts'
import { suggestedPlanIds } from '../nutrition/planActions.ts'
import { activeTargets } from '../domain/goals.ts'
import type {
  BackupFile,
  DrinkEntry,
  DrinkKind,
  FavoriteFood,
  FoodEntry,
  Goal,
  MealPlan,
  MealType,
  ProfileData,
  MeasurementEntry,
  ProgressPhoto,
  Profile,
  ProfileSettings,
  Program,
  SleepEntry,
  StepsEntry,
  WeekGoal,
  WeekPlan,
  WeightEntry,
  WorkoutEntry,
  WorkoutType,
} from '../domain/types.ts'
import { hasScaleExtras, resolvedWeightKg } from '../capture/save.ts'
import { displayLengthToCm, displayWeightToKg } from '../domain/units.ts'
import { REGULAR_SODA_CALORIES, SODA_CAN_ML } from '../domain/nutrition.ts'
import { estimateWorkoutCalories } from '../domain/workouts.ts'
import { materializeSetup, parseSetup } from '../import/setup.ts'
import { setupTextToPayload } from '../import/url.ts'
import type { SetupFile } from '../import/setup.ts'
import { getRecipe } from '../meals/library.ts'
import { ruleBasedGenerator } from '../meals/generate.ts'
import { EMPTY_DB, profileBundle } from './select.ts'
import { clearOpenDraft, readOpenDrafts, saveOpenDrafts } from '../pwa/drafts.ts'

type StoreValue = Profile | ProfileSettings | Program | Goal | WeekPlan | FoodEntry | FavoriteFood | DrinkEntry | WorkoutEntry | WeightEntry | MeasurementEntry | SleepEntry | StepsEntry | MealPlan | ProgressPhoto

interface Write {
  store: StoreName
  value: StoreValue
}

interface RallyState {
  ready: boolean
  storageError: string | null
  db: LoadedDatabase
  viewDate: string
  celebration: { id: string; title: string } | null
  pending: SetupFile | null
  setupError: string | null
  creating: boolean
  backup: BackupFile | null
  backupError: string | null
  restoreSummary: { before: Record<string, number>; after: Record<string, number> } | null
  /** When true, show the restore counts before the app opens. */
  restoreHold: boolean
}

export interface RallyApi extends RallyState {
  bundle: ReturnType<typeof profileBundle>
  profiles: Profile[]
  setViewDate: (date: string) => void
  shiftDate: (days: number) => void
  dismissCelebration: () => void
  clearPending: () => void
  stageSetupText: (raw: string) => void
  applyPending: (mode: 'create' | 'update') => Promise<void>
  finishOnboarding: (file: SetupFile) => Promise<void>
  startAnotherProfile: () => void
  cancelAnotherProfile: () => void
  switchProfile: (id: string) => Promise<void>
  saveProfile: (patch: Partial<Profile>) => Promise<void>
  saveSettings: (patch: Partial<ProfileSettings>) => Promise<void>
  saveProgram: (patch: Partial<Program>) => Promise<void>
  saveGoal: (goal: Goal) => Promise<void>
  addGoal: (goal: Omit<Goal, 'id' | 'profileId' | 'programId' | 'createdAt' | 'updatedAt'>) => Promise<void>
  removeGoal: (id: string) => Promise<void>
  saveWeekGoals: (weekStart: string, goals: WeekGoal[]) => Promise<void>
  toggleWeekGoal: (weekId: string, goalId: string) => Promise<void>
  saveCheckIn: (weekId: string, results: WeekPlan['checkIn'], celebrate?: boolean) => Promise<void>
  addFood: (input: FoodInput) => Promise<void>
  removeFood: (id: string) => Promise<void>
  saveFavorite: (input: FoodInput) => Promise<void>
  removeFavorite: (id: string) => Promise<void>
  addDrink: (kind: DrinkKind, extra?: { id?: string; name?: string; calories?: number; amountMl?: number; protein?: number; carbs?: number; fat?: number; date?: string; occurredAt?: string; source?: 'manual' | 'ai-estimate' | 'ai-extracted' }) => Promise<void>
  removeDrink: (id: string) => Promise<void>
  setSteps: (steps: number, extra?: { date?: string; occurredAt?: string; source?: 'manual' | 'ai-estimate' | 'ai-extracted' }) => Promise<void>
  addWorkout: (input: { id?: string; type: WorkoutType; minutes: number; caloriesBurned?: number; distanceMi?: number; note?: string; date?: string; occurredAt?: string; source?: 'manual' | 'ai-estimate' | 'ai-extracted' }) => Promise<void>
  removeWorkout: (id: string) => Promise<void>
  addWeight: (input: WeightInput) => Promise<void>
  removeWeight: (id: string) => Promise<void>
  restoreSteps: (date: string, steps: number | null) => Promise<void>
  restoreWeight: (id: string, previous: WeightEntry | null) => Promise<void>
  restoreMeasurement: (id: string, previous: MeasurementEntry | null) => Promise<void>
  saveBodyCheckIn: (input: CheckInInput) => Promise<string | void>
  removePhoto: (id: string) => Promise<void>
  addMeasurement: (input: MeasurementInput) => Promise<void>
  saveSleep: (input: { id?: string; date: string; bedtime: string; wakeDate?: string; wakeTime?: string; occurredAt?: string }) => Promise<void>
  restoreSleep: (id: string, previous: SleepEntry | null) => Promise<void>
  removeSleep: (id: string) => Promise<void>
  generateMeals: (weekStart: string) => Promise<void>
  swapMeal: (planId: string, mealId: string, recipeId: string) => Promise<void>
  scalePlannedPortion: (planId: string, mealId: string, factor: number) => Promise<void>
  skipPlannedMeal: (planId: string, mealId: string) => Promise<void>
  logPlannedMeal: (planId: string, mealId: string) => Promise<void>
  saveHouseholdPlan: () => Promise<void>
  clearWeekPlan: (weekStart: string) => Promise<void>
  downloadBackup: () => Promise<void>
  stageBackupText: (raw: string) => void
  applyBackup: (mode: 'merge' | 'replace', hold?: boolean) => Promise<void>
  dismissRestore: () => void
  clearBackup: () => void
}

interface FoodInput {
  id?: string
  name: string
  calories: number
  protein?: number
  carbs?: number
  fat?: number
  quantity?: number
  servingLabel?: string
  meal: MealType
  saveFavorite?: boolean
  recipeId?: string
  date?: string
  loggedAt?: string
  occurredAt?: string
  source?: FoodEntry['source']
  externalId?: string
  servingId?: string
}

interface WeightInput {
  weight: number
  bodyFatPct?: number
  muscle?: number
  waterPct?: number
  bone?: number
  visceralFat?: number
  note?: string
  date?: string
  source?: 'manual' | 'ai-estimate' | 'ai-extracted'
}

interface MeasurementInput {
  waist?: number
  chest?: number
  hips?: number
  neck?: number
  arm?: number
  thigh?: number
  date?: string
}

interface CheckInInput extends MeasurementInput {
  /** Display units. Omit or use a non-positive value to keep the existing weigh-in. */
  weight?: number
  bodyFatPct?: number
  muscle?: number
  waterPct?: number
  bone?: number
  visceralFat?: number
  bmi?: number
  note?: string
  photos?: { mime: string; blob: Blob }[]
  source?: 'manual' | 'ai-estimate' | 'ai-extracted'
  occurredAt?: string
  weightId?: string
  measurementId?: string
}

const RallyContext = createContext<RallyApi | null>(null)

export function RallyProvider({ initialImport, children }: { initialImport: string | null; children: ReactNode }) {
  const repoRef = useRef<Repository | null>(null)
  const queue = useRef(Promise.resolve())
  const [state, setState] = useState<RallyState>({
    ready: false,
    storageError: null,
    db: EMPTY_DB,
    viewDate: todayIso(),
    celebration: null,
    pending: null,
    setupError: null,
    creating: false,
    backup: null,
    backupError: null,
    restoreSummary: null,
    restoreHold: false,
  })

  useEffect(() => {
    let active = true
    const repo = createRepository()
    repoRef.current = repo
    void repo
      .load()
      .then(async (db) => {
        if (!active) return
        let pending: SetupFile | null = null
        let setupError: string | null = null
        if (initialImport) {
          const parsed = parseSetup(initialImport)
          if (parsed.ok) pending = parsed.value
          else setupError = parsed.error
        } else {
          pending = readOpenDrafts().setup ?? null
        }
        const repaired = await repairZeroWeights(repo, db)
        if (!active) return
        setState((current) => ({ ...current, ready: true, db: repaired, pending, setupError, storageError: null }))
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error('rally_storage', error instanceof Error ? error.name : 'error')
        setState((current) => ({
          ...current,
          ready: true,
          storageError: 'This browser blocked on-device storage. Private mode will not keep your logs.',
        }))
      })
    return () => {
      active = false
      window.setTimeout(() => repo.close(), 0)
    }
  }, [initialImport])

  useEffect(() => {
    if (!state.ready) return
    if (state.pending) saveOpenDrafts({ setup: state.pending })
    else clearOpenDraft('setup')
  }, [state.ready, state.pending])

  useEffect(() => {
    if (!state.celebration) return
    const timer = window.setTimeout(() => setState((current) => ({ ...current, celebration: null })), 1700)
    return () => window.clearTimeout(timer)
  }, [state.celebration])

  const bundle = profileBundle(state.db, state.creating ? null : state.db.activeProfileId)

  useEffect(() => {
    const theme = bundle?.settings.theme ?? (localStorage.getItem('rally-theme') as ProfileSettings['theme'] | null) ?? 'system'
    applyTheme(theme)
  }, [bundle?.settings.theme])

  const api = useMemo<RallyApi>(() => {
    let noted: string | void
    const run = (task: (repo: Repository, db: LoadedDatabase) => Promise<string | void>) => {
      const job = queue.current.then(async () => {
        const repo = repoRef.current
        if (!repo) return
        try {
          const db = await repo.load()
          const message = await task(repo, db)
          noted = message
          const next = await repo.load()
          setState((current) => ({
            ...current,
            db: next,
            storageError: null,
            celebration: message ? { id: crypto.randomUUID(), title: message } : current.celebration,
          }))
        } catch (error) {
          noted = undefined
          setState((current) => ({
            ...current,
            storageError: error instanceof Error ? error.message : 'Could not save that.',
          }))
        }
      })
      queue.current = job.then(() => undefined, () => undefined)
      return job
    }
    const runNoted = async (task: (repo: Repository, db: LoadedDatabase) => Promise<string | void>) => {
      await run(task)
      return noted
    }

    const requireBundle = (db: LoadedDatabase) => {
      const active = db.activeProfileId
      const data = profileBundle(db, active)
      if (!data) throw new Error('Finish setup before logging.')
      return data
    }

    return {
      ...state,
      bundle,
      profiles: state.db.profiles,
      setViewDate: (date) => setState((current) => ({ ...current, viewDate: date > todayIso() ? todayIso() : date })),
      shiftDate: (days) =>
        setState((current) => {
          const next = addDays(current.viewDate, days)
          const today = todayIso()
          return { ...current, viewDate: next > today ? today : next }
        }),
      dismissCelebration: () => setState((current) => ({ ...current, celebration: null })),
      clearPending: () => setState((current) => ({ ...current, pending: null, setupError: null })),
      stageSetupText: (raw) => {
        const parsed = parseSetup(setupTextToPayload(raw))
        if (!parsed.ok) setState((current) => ({ ...current, setupError: parsed.error, pending: null }))
        else setState((current) => ({ ...current, pending: parsed.value, setupError: null }))
      },
      applyPending: (mode) =>
        run(async (repo, db) => {
          const pending = state.pending
          if (!pending) return
          if (mode === 'update') {
            const data = requireBundle(db)
            const made = materializeSetup(pending, {
              profileId: data.profile.id,
              createdAt: data.profile.createdAt,
            })
            const writes: Write[] = [write('profiles', made.profile)]
            if (pending.settings) writes.push(write('settings', made.settings))
            if (pending.goals !== undefined || pending.program !== undefined) {
              for (const goal of data.goals) await repo.softDelete('goals', goal.id)
              for (const program of db.programs.filter((item) => item.profileId === data.profile.id && item.status === 'active')) {
                await repo.softDelete('programs', program.id)
              }
              const existingWeek = data.weeks.find((week) => week.weekStart === made.week.weekStart)
              if (existingWeek) await repo.softDelete('weeks', existingWeek.id)
              writes.push(write('programs', made.program), write('weeks', made.week), ...made.goals.map((goal) => write('goals', goal)))
            }
            await repo.putMany(writes)
            if (data.weights.length === 0) await repo.put('weights', made.weight)
            if (made.measurement && !data.measurements.some((entry) => entry.date === made.measurement?.date)) {
              await repo.put('measurements', made.measurement)
            }
            await upsertMealPlans(repo, data.mealPlans, made.mealPlans)
          } else {
            const made = materializeSetup(pending)
            await repo.putMany([
              write('profiles', made.profile),
              write('settings', made.settings),
              write('programs', made.program),
              ...made.goals.map((goal) => write('goals', goal)),
              write('weeks', made.week),
              write('weights', made.weight),
              ...(made.measurement ? [write('measurements', made.measurement)] : []),
              ...made.mealPlans.map((plan) => write('mealPlans', plan)),
            ])
            await repo.setActiveProfile(made.profile.id)
          }
          setState((current) => ({ ...current, pending: null, creating: false, setupError: null }))
          const weeks = pending.mealPlan || pending.mealPlans?.length ? ' Meal plan saved.' : ''
          return `Saved for ${pending.profile.name}.${weeks}`
        }),
      finishOnboarding: (file) =>
        run(async (repo) => {
          const made = materializeSetup(file)
          await repo.putMany([
            write('profiles', made.profile),
            write('settings', made.settings),
            write('programs', made.program),
            ...made.goals.map((goal) => write('goals', goal)),
            write('weeks', made.week),
            write('weights', made.weight),
            ...(made.measurement ? [write('measurements', made.measurement)] : []),
            ...made.mealPlans.map((plan) => write('mealPlans', plan)),
          ])
          await repo.setActiveProfile(made.profile.id)
          setState((current) => ({ ...current, creating: false, viewDate: todayIso() }))
          return `You're set, ${made.profile.name}`
        }),
      startAnotherProfile: () => setState((current) => ({ ...current, creating: true })),
      cancelAnotherProfile: () => setState((current) => ({ ...current, creating: false })),
      switchProfile: (id) =>
        run(async (repo) => {
          await repo.setActiveProfile(id)
          setState((current) => ({ ...current, creating: false, viewDate: todayIso() }))
        }),
      saveProfile: (patch) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          await repo.put('profiles', { ...data.profile, ...patch, updatedAt: new Date().toISOString() })
        }),
      saveSettings: (patch) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const settings = { ...data.settings, ...patch, updatedAt: iso }
          await repo.put('settings', settings)
          localStorage.setItem('rally-theme', settings.theme)
          const goals = alignGoals(data.goals, settings, iso)
          if (goals.length) await repo.putMany(goals.map((goal) => write('goals', goal)))
        }),
      saveProgram: (patch) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          if (!data.program) return
          await repo.put('programs', { ...data.program, ...patch, updatedAt: new Date().toISOString() })
        }),
      saveGoal: (goal) => run(async (repo) => { await repo.put('goals', { ...goal, updatedAt: new Date().toISOString() }) }),
      addGoal: (goal) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          if (!data.program) throw new Error('Add a program before adding goals.')
          const iso = new Date().toISOString()
          await repo.put('goals', {
            ...goal,
            id: crypto.randomUUID(),
            profileId: data.profile.id,
            programId: data.program.id,
            createdAt: iso,
            updatedAt: iso,
          })
        }),
      removeGoal: (id) => run(async (repo) => { await repo.softDelete('goals', id) }),
      saveWeekGoals: (weekStart, goals) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          if (!data.program) return
          const iso = new Date().toISOString()
          const existing = data.weeks.find((week) => week.weekStart === weekStart)
          const week: WeekPlan = existing
            ? { ...existing, goals, updatedAt: iso }
            : {
                id: crypto.randomUUID(),
                profileId: data.profile.id,
                programId: data.program.id,
                weekStart,
                weekIndex: Math.max(1, programWeekIndex(data.program.startDate, weekStart, data.settings.weekStartsOn)),
                goals,
                createdAt: iso,
                updatedAt: iso,
              }
          await repo.put('weeks', week)
          return 'Week goals saved'
        }),
      toggleWeekGoal: (weekId, goalId) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const week = data.weeks.find((item) => item.id === weekId)
          if (!week) return
          const goals = week.goals.map((goal) => (goal.id === goalId ? { ...goal, checked: !goal.checked } : goal))
          await repo.put('weeks', { ...week, goals, updatedAt: new Date().toISOString() })
          const goal = goals.find((item) => item.id === goalId)
          if (goal?.checked) return `${goal.title} checked`
        }),
      saveCheckIn: (weekId, checkIn) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const week = data.weeks.find((item) => item.id === weekId)
          if (!week || !checkIn) return
          const goals = week.goals.map((goal) => {
            const result = checkIn.results.find((item) => item.goalId === goal.id)
            return goal.manual && result ? { ...goal, checked: result.hit } : goal
          })
          await repo.put('weeks', { ...week, goals, checkIn, updatedAt: new Date().toISOString() })
          return 'Week checked in'
        }),
      addFood: (input) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const date = input.date ?? state.viewDate
          const existing = input.id ? data.foods.find((food) => food.id === input.id) : undefined
          const entry: FoodEntry = {
            id: input.id ?? existing?.id ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            meal: input.meal,
            name: input.name.trim(),
            calories: Math.round(input.calories),
            protein: input.protein,
            carbs: input.carbs,
            fat: input.fat,
            quantity: input.quantity ?? existing?.quantity,
            servingLabel: input.servingLabel ?? existing?.servingLabel,
            loggedAt: input.loggedAt ?? existing?.loggedAt ?? iso,
            occurredAt: input.occurredAt ?? existing?.occurredAt,
            recipeId: input.recipeId ?? existing?.recipeId,
            source: input.source ?? existing?.source,
            externalId: input.externalId ?? existing?.externalId,
            servingId: input.servingId ?? existing?.servingId,
            nutritionSnapshot: confirmFoodSnapshot({
              calories: Math.round(input.calories),
              protein: input.protein,
              carbs: input.carbs,
              fat: input.fat,
              quantity: input.quantity ?? existing?.quantity,
              servingLabel: input.servingLabel ?? existing?.servingLabel,
              source: input.source ?? existing?.source,
              externalId: input.externalId ?? existing?.externalId,
              servingId: input.servingId ?? existing?.servingId,
            }),
            updatedAt: iso,
          }
          const writes: Write[] = [write('foods', entry)]
          const favorite = data.favorites.find((item) => item.name.toLowerCase() === entry.name.toLowerCase())
          const base = perServingFood(entry)
          if (favorite) {
            writes.push(write('favorites', { ...favorite, useCount: favorite.useCount + 1, lastUsedAt: iso, calories: base.calories, protein: base.protein, carbs: base.carbs, fat: base.fat, source: entry.source ?? favorite.source, externalId: entry.externalId ?? favorite.externalId, servingId: entry.servingId ?? favorite.servingId, updatedAt: iso }))
          } else if (input.saveFavorite) {
            writes.push(write('favorites', favoriteFrom(data.profile.id, base, iso)))
          }
          await repo.putMany(writes)
          const before = data.foods.filter((food) => food.date === date).reduce((sum, food) => sum + (food.protein ?? 0), 0)
          const after = before + (existing ? (entry.protein ?? 0) - (existing.protein ?? 0) : entry.protein ?? 0)
          if ((existing?.protein ?? 0) < data.settings.proteinTargetG && after >= data.settings.proteinTargetG) return 'Protein goal hit'
        }),
      removeFood: (id) => run(async (repo) => { await repo.softDelete('foods', id) }),
      saveFavorite: (input) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const existing = data.favorites.find((item) => item.name.toLowerCase() === input.name.trim().toLowerCase())
          const base = perServingFood({ calories: Math.round(input.calories), protein: input.protein, carbs: input.carbs, fat: input.fat, quantity: input.quantity })
          if (existing) {
            await repo.put('favorites', { ...existing, calories: base.calories, protein: base.protein, carbs: base.carbs, fat: base.fat, source: input.source ?? existing.source, externalId: input.externalId ?? existing.externalId, servingId: input.servingId ?? existing.servingId, updatedAt: iso })
            return
          }
          await repo.put('favorites', favoriteFrom(data.profile.id, {
            name: input.name.trim(),
            calories: base.calories,
            protein: base.protein,
            carbs: base.carbs,
            fat: base.fat,
            quantity: 1,
            source: input.source,
            externalId: input.externalId,
            servingId: input.servingId,
          }, iso))
        }),
      removeFavorite: (id) => run(async (repo) => { await repo.softDelete('favorites', id) }),
      addDrink: (kind, extra) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const amount = extra?.amountMl ?? (kind === 'water' ? 0 : SODA_CAN_ML)
          const calories = extra?.calories ?? (kind === 'soda' ? REGULAR_SODA_CALORIES : 0)
          const date = extra?.date ?? state.viewDate
          await repo.put('drinks', {
            id: extra?.id ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            kind,
            name: extra?.name ?? (kind === 'soda' ? 'Soda' : kind === 'soda-zero' ? 'Zero soda' : kind === 'water' ? 'Water' : 'Drink'),
            amountMl: amount,
            calories,
            protein: extra?.protein,
            carbs: extra?.carbs,
            fat: extra?.fat,
            loggedAt: iso,
            occurredAt: extra?.occurredAt,
            source: extra?.source,
            updatedAt: iso,
          })
          if (kind === 'water') {
            const before = waterMl(data.drinks.filter((drink) => drink.date === date))
            const after = before + amount
            if (before < data.settings.waterTargetMl && after >= data.settings.waterTargetMl) return 'Water goal hit'
          }
        }),
      removeDrink: (id) => run(async (repo) => { await repo.softDelete('drinks', id) }),
      setSteps: (steps, extra) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const date = extra?.date ?? state.viewDate
          const existing = data.steps.find((entry) => entry.date === date)
          const entry: StepsEntry = {
            id: existing?.id ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            steps: Math.max(0, Math.round(steps)),
            loggedAt: existing?.loggedAt ?? iso,
            occurredAt: extra?.occurredAt ?? existing?.occurredAt,
            source: extra?.source ?? existing?.source,
            updatedAt: iso,
          }
          await repo.put('steps', entry)
        }),
      addWorkout: (input) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const date = input.date ?? state.viewDate
          const already = data.workouts.some((workout) => workout.date === date)
          const weight = data.weights.slice().sort((a, b) => b.date.localeCompare(a.date))[0]?.weightKg ?? 70
          await repo.put('workouts', {
            id: input.id ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            type: input.type,
            minutes: Math.round(input.minutes),
            caloriesBurned: input.caloriesBurned ?? estimateWorkoutCalories(input.type, input.minutes, weight),
            distanceMi: input.distanceMi,
            note: input.note,
            loggedAt: iso,
            occurredAt: input.occurredAt,
            source: input.source,
            updatedAt: iso,
          })
          if (!already) return 'Workout logged'
        }),
      removeWorkout: (id) => run(async (repo) => { await repo.softDelete('workouts', id) }),
      addWeight: (input) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          if (!(input.weight > 0)) return
          const iso = new Date().toISOString()
          const units = data.profile.units
          const entry: WeightEntry = {
            id: crypto.randomUUID(),
            profileId: data.profile.id,
            date: input.date ?? state.viewDate,
            weightKg: displayWeightToKg(input.weight, units),
            bodyFatPct: input.bodyFatPct,
            muscleKg: input.muscle != null ? displayWeightToKg(input.muscle, units) : undefined,
            waterPct: input.waterPct,
            boneKg: input.bone != null ? displayWeightToKg(input.bone, units) : undefined,
            visceralFat: input.visceralFat,
            note: input.note,
            loggedAt: iso,
            source: input.source,
            updatedAt: iso,
          }
          await repo.put('weights', entry)
          return 'Weight logged'
        }),
      removeWeight: (id) => run(async (repo) => { await repo.softDelete('weights', id) }),
      saveBodyCheckIn: (input) =>
        runNoted(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const units = data.profile.units
          const date = input.date ?? state.viewDate
          const toCm = (value?: number) => (value == null ? undefined : displayLengthToCm(value, units))
          const existingWeight = data.weights.find((entry) => entry.date === date && entry.weightKg > 0)
            ?? data.weights.find((entry) => entry.date === date)
          const weightKg = resolvedWeightKg(existingWeight?.weightKg, input.weight, units)
          const kept = existingWeight && existingWeight.weightKg > 0 ? existingWeight : undefined
          const weight: WeightEntry | null = weightKg == null ? null : {
            id: kept?.id ?? input.weightId ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            weightKg,
            bodyFatPct: input.bodyFatPct ?? kept?.bodyFatPct,
            muscleKg: input.muscle != null ? displayWeightToKg(input.muscle, units) : kept?.muscleKg,
            waterPct: input.waterPct ?? kept?.waterPct,
            boneKg: input.bone != null ? displayWeightToKg(input.bone, units) : kept?.boneKg,
            visceralFat: input.visceralFat ?? kept?.visceralFat,
            bmi: input.bmi ?? kept?.bmi,
            note: input.note ?? kept?.note,
            loggedAt: kept?.loggedAt ?? iso,
            occurredAt: input.occurredAt ?? kept?.occurredAt,
            source: input.source ?? kept?.source,
            updatedAt: iso,
          }
          const existingMeasure = data.measurements.find((entry) => entry.date === date)
          const measurement: MeasurementEntry = {
            id: existingMeasure?.id ?? input.measurementId ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            waistCm: toCm(input.waist),
            chestCm: toCm(input.chest),
            hipsCm: toCm(input.hips),
            neckCm: toCm(input.neck),
            armCm: toCm(input.arm),
            thighCm: toCm(input.thigh),
            loggedAt: existingMeasure?.loggedAt ?? iso,
            occurredAt: input.occurredAt ?? existingMeasure?.occurredAt,
            source: input.source ?? existingMeasure?.source,
            updatedAt: iso,
          }
          const photos: ProgressPhoto[] = (input.photos ?? []).map((photo) => ({
            id: crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            mime: photo.mime,
            blob: photo.blob,
            updatedAt: iso,
          }))
          const hasMeasure = [input.waist, input.chest, input.hips, input.neck, input.arm, input.thigh].some((value) => value != null)
          const writes: Write[] = []
          if (weight) writes.push(write('weights', weight))
          if (hasMeasure || existingMeasure) writes.push(write('measurements', measurement))
          if (writes.length) await repo.putMany(writes)
          if (!photos.length) return 'Check-in saved'
          try {
            await repo.putMany(photos.map((photo) => write('photos', photo)))
          } catch {
            return weight || hasMeasure
              ? 'The photo couldn’t be stored. The weight was saved.'
              : 'The photo couldn’t be stored.'
          }
          return 'Check-in saved'
        }),
      restoreSteps: (date, steps) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const existing = data.steps.find((entry) => entry.date === date)
          if (steps == null) {
            if (existing) await repo.softDelete('steps', existing.id)
            return
          }
          await repo.put('steps', {
            id: existing?.id ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date,
            steps: Math.max(0, Math.round(steps)),
            source: existing?.source,
            updatedAt: new Date().toISOString(),
          })
        }),
      restoreWeight: (id, previous) =>
        run(async (repo) => {
          if (previous) await repo.put('weights', previous)
          else await repo.softDelete('weights', id)
        }),
      restoreMeasurement: (id, previous) =>
        run(async (repo) => {
          if (previous) await repo.put('measurements', previous)
          else await repo.softDelete('measurements', id)
        }),
      removePhoto: (id) => run(async (repo) => { await repo.softDelete('photos', id) }),
      addMeasurement: (input) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const units = data.profile.units
          const toCm = (value?: number) => (value == null ? undefined : displayLengthToCm(value, units))
          const entry: MeasurementEntry = {
            id: crypto.randomUUID(),
            profileId: data.profile.id,
            date: input.date ?? state.viewDate,
            waistCm: toCm(input.waist),
            chestCm: toCm(input.chest),
            hipsCm: toCm(input.hips),
            neckCm: toCm(input.neck),
            armCm: toCm(input.arm),
            thighCm: toCm(input.thigh),
            loggedAt: iso,
            updatedAt: iso,
          }
          await repo.put('measurements', entry)
          return 'Measurements saved'
        }),
      saveSleep: (input) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const iso = new Date().toISOString()
          const existing = data.sleep.find((entry) => entry.date === input.date)
          const entry: SleepEntry = {
            id: input.id ?? existing?.id ?? crypto.randomUUID(),
            profileId: data.profile.id,
            date: input.date,
            bedtime: input.bedtime,
            wakeDate: input.wakeDate,
            wakeTime: input.wakeTime,
            loggedAt: existing?.loggedAt ?? iso,
            occurredAt: input.occurredAt ?? existing?.occurredAt,
            updatedAt: iso,
          }
          await repo.put('sleep', entry)
          const targets = activeTargets(data.settings, data.goals)
          if (isBedtimeHit(input.bedtime, targets.bedtime)) return 'In bed on time'
        }),
      removeSleep: (id) => run(async (repo) => { await repo.softDelete('sleep', id) }),
      restoreSleep: (id, previous) =>
        run(async (repo) => {
          if (previous) await repo.put('sleep', previous)
          else await repo.softDelete('sleep', id)
        }),
      generateMeals: (weekStart) =>
        run(async (repo, db) => {
          await writeSuggestedWeek(repo, requireBundle(db), weekStart)
          return 'Meal plan ready'
        }),
      swapMeal: (planId, mealId, recipeId) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const plan = data.mealPlans.find((item) => item.id === planId)
          const recipe = getRecipe(recipeId)
          if (!plan || !recipe) return
          const days = plan.days.map((day) => ({
            ...day,
            meals: day.meals.map((meal) =>
              meal.id === mealId
                ? { ...meal, recipeId: recipe.id, name: recipe.name, portion: recipe.ingredients.join(', '), calories: recipe.calories, protein: recipe.protein, carbs: recipe.carbs, fat: recipe.fat, tags: recipe.tags, ingredients: recipe.ingredients, note: recipe.note, substituted: true, originalName: meal.originalName ?? meal.name, scale: 1 }
                : meal,
            ),
          }))
          await repo.put('mealPlans', { ...plan, days, updatedAt: new Date().toISOString() })
        }),
      scalePlannedPortion: (planId, mealId, factor) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const plan = data.mealPlans.find((item) => item.id === planId && item.profileId === data.profile.id)
          if (!plan) return
          const days = plan.days.map((day) => ({
            ...day,
            meals: day.meals.map((meal) => meal.id === mealId ? scalePlannedMeal(meal, factor) : meal),
          }))
          await repo.put('mealPlans', { ...plan, days, updatedAt: new Date().toISOString() })
          return 'Portion updated on this profile'
        }),
      skipPlannedMeal: (planId, mealId) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const plan = data.mealPlans.find((item) => item.id === planId)
          if (!plan) return
          const days = plan.days.map((day) => ({
            ...day,
            meals: day.meals.map((meal) => meal.id === mealId ? { ...meal, skipped: !meal.skipped } : meal),
          }))
          await repo.put('mealPlans', { ...plan, days, updatedAt: new Date().toISOString() })
          return 'Planned meal updated'
        }),
      saveHouseholdPlan: () =>
        run(async (repo, db) => {
          await writeHouseholdPlan(repo, requireBundle(db))
          return 'Household plan saved on this profile'
        }),
      clearWeekPlan: (weekStart) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          for (const plan of data.mealPlans) {
            if (plan.weekStart === weekStart && plan.profileId === data.profile.id) await repo.softDelete('mealPlans', plan.id)
          }
          return 'This week’s plan was cleared'
        }),
      logPlannedMeal: (planId, mealId) =>
        run(async (repo, db) => {
          const data = requireBundle(db)
          const plan = data.mealPlans.find((item) => item.id === planId)
          const found = plan?.days.flatMap((day) => day.meals.map((meal) => ({ date: day.date, meal }))).find((item) => item.meal.id === mealId)
          if (!found || found.meal.skipped) return
          if (data.foods.some((food) => food.date === found.date && food.name === found.meal.name && !food.deletedAt)) return `${found.meal.name} is already logged`
          const iso = new Date().toISOString()
          const snapshot = plannedMealSnapshot(found.meal)
          await repo.put('foods', {
            id: crypto.randomUUID(),
            profileId: data.profile.id,
            date: found.date,
            meal: found.meal.slot,
            name: found.meal.name,
            calories: snapshot.calories,
            protein: snapshot.protein,
            carbs: snapshot.carbs,
            fat: snapshot.fat,
            quantity: snapshot.quantity,
            servingLabel: snapshot.servingLabel,
            source: 'manual',
            nutritionSnapshot: snapshot,
            recipeId: found.meal.recipeId,
            loggedAt: loggedAtForMeal(found.date, found.meal.slot),
            updatedAt: iso,
          })
          return `${found.meal.name} logged`
        }),
      downloadBackup: async () => {
        const repo = repoRef.current
        if (!repo) return
        const file = await repo.exportBackup()
        const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `rally-backup-${todayIso()}.json`
        link.click()
        URL.revokeObjectURL(url)
      },
      stageBackupText: (raw) => {
        try {
          const validated = validateBackup(JSON.parse(raw))
          if (!validated.ok) {
            setState((current) => ({ ...current, backupError: validated.error, backup: null }))
            return
          }
          setState((current) => ({ ...current, backup: validated.value, backupError: null, restoreSummary: null }))
        } catch {
          setState((current) => ({ ...current, backupError: 'Could not read that backup file.', backup: null }))
        }
      },
      applyBackup: (mode, hold = false) =>
        run(async (repo) => {
          if (!state.backup) return
          const before = state.backup.summary ?? backupSummary(state.backup)
          const imported = await repo.importBackup(state.backup, mode)
          const after = backupSummary(await repo.exportBackup())
          setState((current) => ({ ...current, backup: null, backupError: imported.photosFailed ? 'The photos couldn’t be stored. The rest of the backup was restored.' : null, creating: false, restoreSummary: { before, after }, restoreHold: hold }))
          if (imported.photosFailed) return 'Backup restored. The photos couldn’t be stored.'
          return mode === 'replace' ? 'Backup restored' : 'Backup merged'
        }),
      dismissRestore: () => setState((current) => ({ ...current, restoreHold: false })),
      clearBackup: () => setState((current) => ({ ...current, backup: null, backupError: null })),
    }
  }, [state, bundle])

  return <RallyContext.Provider value={api}>{children}</RallyContext.Provider>
}

export function useRally(): RallyApi {
  const api = useContext(RallyContext)
  if (!api) throw new Error('Rally is not ready.')
  return api
}

function write<T extends StoreValue>(store: StoreName, value: T): Write {
  return { store, value }
}

function favoriteFrom(profileId: string, food: Pick<FoodEntry, 'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'quantity' | 'source' | 'externalId' | 'servingId'>, iso: string): FavoriteFood {
  const base = perServingFood(food)
  return {
    id: crypto.randomUUID(),
    profileId,
    name: food.name,
    calories: base.calories,
    protein: base.protein,
    carbs: base.carbs,
    fat: base.fat,
    source: food.source,
    externalId: food.externalId,
    servingId: food.servingId,
    useCount: 1,
    lastUsedAt: iso,
    updatedAt: iso,
  }
}

function alignGoals(goals: Goal[], settings: ProfileSettings, iso: string): Goal[] {
  return goals.map((goal) => {
    if (goal.kind === 'bedtime') return { ...goal, targetTime: settings.bedtimeTarget, perWeek: settings.bedtimeNightsTarget, updatedAt: iso }
    if (goal.kind === 'steps') return { ...goal, target: settings.stepsTarget, updatedAt: iso }
    if (goal.kind === 'workouts_per_week') return { ...goal, target: settings.workoutDaysTarget, minimum: settings.workoutDaysMinimum, updatedAt: iso }
    if (goal.kind === 'no_soda') return { ...goal, strict: settings.strictSoda, updatedAt: iso }
    if (goal.kind === 'calories') return { ...goal, target: settings.calorieTarget, updatedAt: iso }
    if (goal.kind === 'protein') return { ...goal, target: settings.proteinTargetG, updatedAt: iso }
    if (goal.kind === 'water') return { ...goal, target: settings.waterTargetMl, updatedAt: iso }
    return goal
  })
}

type MealPlanWriter = {
  put(store: 'mealPlans', value: MealPlan): Promise<void>
  softDelete(store: 'mealPlans', id: string): Promise<void>
}

/** A suggestion gets its own id. Household and imported plans for that week stay, marked superseded. */
export async function writeSuggestedWeek(repo: MealPlanWriter, data: ProfileData, weekStart: string): Promise<void> {
  const generated = await ruleBasedGenerator.generate({
    weekStart,
    calorieTarget: data.settings.calorieTarget,
    proteinTarget: data.settings.proteinTargetG,
    dietaryNeeds: data.profile.dietaryNeeds,
    allergies: data.profile.allergies,
    preferences: data.profile.foodPreferences,
  })
  const iso = new Date().toISOString()
  const suggestionIds = suggestedPlanIds(data.mealPlans, weekStart, data.profile.id)
  const previous = data.mealPlans.find((plan) => plan.id === suggestionIds[0])
  const plan: MealPlan = {
    id: previous?.id ?? crypto.randomUUID(),
    profileId: data.profile.id,
    weekStart,
    generatorId: ruleBasedGenerator.id,
    calorieTarget: data.settings.calorieTarget,
    proteinTarget: data.settings.proteinTargetG,
    notes: generated.notes,
    days: generated.days,
    createdAt: previous?.createdAt ?? iso,
    updatedAt: iso,
  }
  await repo.put('mealPlans', plan)
  for (const id of suggestionIds) {
    if (id !== plan.id) await repo.softDelete('mealPlans', id)
  }
  for (const kept of data.mealPlans) {
    if (kept.profileId !== data.profile.id || kept.weekStart !== weekStart) continue
    if (kept.generatorId !== 'household-dec-2026' && kept.generatorId !== 'import') continue
    await repo.put('mealPlans', { ...kept, supersededAt: iso, updatedAt: iso })
  }
}

/** Writes the Dec 14–24 plan for this profile and drops library suggestions for those weeks. */
export async function writeHouseholdPlan(repo: MealPlanWriter, data: ProfileData): Promise<void> {
  const iso = new Date().toISOString()
  const plans = householdMealPlans(data.profile.id, data.settings.weekStartsOn, iso)
  for (const plan of plans) {
    const existing = data.mealPlans.find((item) => item.generatorId === 'household-dec-2026' && item.weekStart === plan.weekStart && item.profileId === data.profile.id)
    for (const id of suggestedPlanIds(data.mealPlans, plan.weekStart, data.profile.id)) {
      if (id !== existing?.id) await repo.softDelete('mealPlans', id)
    }
    await repo.put('mealPlans', { ...plan, id: existing?.id ?? plan.id, createdAt: existing?.createdAt ?? iso })
  }
}

/** An imported week replaces imported plans for that profile and week. Household and other profiles stay. */
export async function upsertMealPlans(repo: MealPlanWriter, existing: MealPlan[], incoming: MealPlan[]) {
  for (const plan of incoming) {
    const previous = existing.filter((item) => item.profileId === plan.profileId && item.weekStart === plan.weekStart && item.generatorId === 'import' && item.id !== plan.id)
    for (const old of previous) await repo.softDelete('mealPlans', old.id)
    await repo.put('mealPlans', plan)
  }
}

/** Tombstone weigh-ins that are only a non-positive number. Scale extras on the same row stay. */
async function repairZeroWeights(repo: Repository, db: LoadedDatabase): Promise<LoadedDatabase> {
  const drop = db.weights.filter((entry) => entry.weightKg <= 0 && !hasScaleExtras(entry))
  if (!drop.length) return db
  for (const entry of drop) await repo.softDelete('weights', entry.id)
  return repo.load()
}

let stopThemeListener: (() => void) | null = null

function applyTheme(theme: ProfileSettings['theme']) {
  stopThemeListener?.()
  stopThemeListener = null
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const paint = () => {
    const dark = theme === 'dark' || (theme !== 'light' && media.matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101410' : '#f3efe4')
  }
  paint()
  localStorage.setItem('rally-theme', theme)
  media.addEventListener('change', paint)
  stopThemeListener = () => media.removeEventListener('change', paint)
}
