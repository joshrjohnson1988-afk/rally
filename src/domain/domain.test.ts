import { describe, expect, it } from 'vitest'
import { bedtimeMinutes, formatFriendlyDate, formatLocalDateTime, isBedtimeHit, programWeekIndex, weekStart } from './dates.ts'
import { isNightSnack, recentFoods } from './food.ts'
import { deriveWeekGoals, evaluateWeekGoal } from './goals.ts'
import { suggestCalories, suggestProtein, suggestWaterMl } from './nutrition.ts'
import { bedtimeStreak, sodaFreeStreak, workoutWeekStreak } from './streaks.ts'
import type { DrinkEntry, FoodEntry, Goal, ProfileData, SleepEntry, WeekGoal, WorkoutEntry } from './types.ts'
import { lbToKg } from './units.ts'

function at(year: number, month: number, day: number, hour: number, minute = 0): string {
  return new Date(year, month - 1, day, hour, minute).toISOString()
}

function emptyData(overrides: Partial<ProfileData> = {}): ProfileData {
  return {
    profile: {
      id: 'p',
      name: 'Alex',
      sex: 'female',
      age: 34,
      heightCm: 165,
      activityLevel: 'moderate',
      dietaryNeeds: [],
      allergies: '',
      foodPreferences: '',
      units: 'us',
      createdAt: at(2026, 12, 14, 8),
      updatedAt: at(2026, 12, 14, 8),
    },
    settings: {
      id: 'p',
      profileId: 'p',
      calorieTarget: 1800,
      proteinTargetG: 120,
      waterTargetMl: 2500,
      bedtimeTarget: '22:30',
      bedtimeNightsTarget: 5,
      stepsTarget: 8000,
      workoutDaysTarget: 4,
      nightSnackHour: 20,
      weekStartsOn: 1,
      checkInWeekday: 0,
      strictSoda: false,
      theme: 'system',
      updatedAt: at(2026, 12, 14, 8),
    },
    program: {
      id: 'prog',
      profileId: 'p',
      name: 'Challenge',
      lengthWeeks: 8,
      startDate: '2026-12-14',
      status: 'active',
      createdAt: at(2026, 12, 14, 8),
      updatedAt: at(2026, 12, 14, 8),
    },
    goals: [],
    weeks: [],
    foods: [],
    favorites: [],
    drinks: [],
    workouts: [],
    weights: [],
    measurements: [],
    sleep: [],
    steps: [],
    mealPlans: [],
    photos: [],
    ...overrides,
  }
}

describe('dates', () => {
  it('starts weeks on Monday by default and handles year boundaries', () => {
    expect(weekStart('2026-12-13', 1)).toBe('2026-12-07')
    expect(weekStart('2026-12-14', 1)).toBe('2026-12-14')
    expect(weekStart('2027-01-01', 1)).toBe('2026-12-28')
    expect(programWeekIndex('2026-12-14', '2026-12-16', 1)).toBe(1)
    expect(programWeekIndex('2026-12-14', '2026-12-21', 1)).toBe(2)
  })

  it('formats a calendar date without using an ISO string', () => {
    expect(formatFriendlyDate('2026-12-14')).toBe('Dec 14, 2026')
    expect(formatFriendlyDate('2026-12-05T12:00:00.000Z')).toBe('Dec 5, 2026')
  })

  it('formats a usage timestamp in local time, not the UTC clock', () => {
    const iso = '2026-12-14T05:06:00.000Z'
    const date = new Date(iso)
    const hour = date.getHours()
    const suffix = hour >= 12 ? 'PM' : 'AM'
    const shown = hour % 12 || 12
    const minute = String(date.getMinutes()).padStart(2, '0')
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    expect(formatLocalDateTime(iso)).toBe(`${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} ${shown}:${minute} ${suffix}`)
    if (date.getTimezoneOffset() !== 0) expect(formatLocalDateTime(iso)).not.toBe('Dec 14, 2026 5:06 AM')
  })

  it('treats after-midnight bedtimes as later than 10:30 PM', () => {
    expect(bedtimeMinutes('22:30')).toBeLessThan(bedtimeMinutes('00:30'))
    expect(isBedtimeHit('22:15', '22:30')).toBe(true)
    expect(isBedtimeHit('00:10', '22:30')).toBe(false)
  })
})

describe('nutrition', () => {
  it('suggests a paced deficit for a weight-loss goal and maintenance otherwise', () => {
    const paced = suggestCalories({
      sex: 'male',
      weightKg: lbToKg(219),
      heightCm: 70 * 2.54,
      age: 38,
      activity: 'light',
      weightGoal: { direction: 'decrease', startKg: lbToKg(219), targetKg: lbToKg(205), weeks: 8 },
    })
    expect(paced.suggested).toBe(1760)
    expect(paced.maintenance).toBeGreaterThan(paced.suggested)

    const maintain = suggestCalories({
      sex: 'female',
      weightKg: 60,
      heightCm: 165,
      age: 30,
      activity: 'sedentary',
    })
    expect(maintain.suggested % 10).toBe(0)
    expect(Math.abs(maintain.suggested - maintain.maintenance)).toBeLessThanOrEqual(5)
    expect(suggestProtein(lbToKg(219), true)).toBe(180)
    expect(suggestWaterMl(lbToKg(219))).toBe(3500)
  })
})

describe('streaks and night snacks', () => {
  it('counts a soda-free run until a regular soda, and keeps zero-sugar when not strict', () => {
    const drinks = [
      drink('2026-12-15', 'soda'),
      drink('2026-12-16', 'soda-zero'),
    ]
    expect(sodaFreeStreak(drinks, '2026-12-14', '2026-12-16', false)).toBe(1)
    expect(sodaFreeStreak(drinks, '2026-12-14', '2026-12-16', true)).toBe(0)
    expect(sodaFreeStreak(drinks, '2026-12-14', '2026-12-14', false)).toBe(1)
  })

  it('stops a bedtime streak on a gap or a miss', () => {
    const nights: SleepEntry[] = [
      sleep('2026-12-14', '22:00'),
      sleep('2026-12-15', '22:20'),
    ]
    expect(bedtimeStreak(nights, '22:30', '2026-12-15')).toBe(2)
    expect(bedtimeStreak(nights, '22:30', '2026-12-16')).toBe(0)
    expect(bedtimeStreak([...nights, sleep('2026-12-16', '23:40')], '22:30', '2026-12-16')).toBe(0)
  })

  it('counts finished workout weeks and does not break on an open short week', () => {
    const previous: WorkoutEntry[] = [
      workout('2026-12-08'),
      workout('2026-12-10'),
      workout('2026-12-12'),
    ]
    const current = [workout('2026-12-16')]
    expect(workoutWeekStreak([...previous, ...current], 1, 3, '2026-12-16', '2026-12-07')).toBe(1)
    expect(workoutWeekStreak([...previous, workout('2026-12-14'), workout('2026-12-15'), workout('2026-12-16')], 1, 3, '2026-12-16', '2026-12-07')).toBe(2)
  })

  it('flags same-night logs after the cutoff and ignores backfills', () => {
    const late: FoodEntry = food('2026-12-16', 'dinner', at(2026, 12, 16, 21, 5))
    const backfill: FoodEntry = food('2026-12-15', 'dinner', at(2026, 12, 16, 9, 0))
    const afterMidnight: FoodEntry = food('2026-12-16', 'snack', at(2026, 12, 16, 0, 40))
    expect(isNightSnack(late, 20)).toBe(true)
    expect(isNightSnack(backfill, 20)).toBe(false)
    expect(isNightSnack(afterMidnight, 20)).toBe(true)
  })
})

describe('week goals', () => {
  it('paces a weight milestone and fails soda immediately', () => {
    const start = lbToKg(219)
    const end = lbToKg(205)
    const goals: Goal[] = [
      goal('weight', { target: end, startValue: start, direction: 'decrease', unit: 'kg' }),
      goal('no_soda', { target: 0, direction: 'avoid', strict: false }),
      goal('workouts_per_week', { target: 4, minimum: 3 }),
      goal('night_snacks', { target: 2, direction: 'at_most' }),
    ]
    const weekGoals = deriveWeekGoals(goals, 1, 8, sequence())
    const weight = weekGoals[0]
    expect(weight?.target).toBeCloseTo(start + (end - start) / 8, 5)

    const data = emptyData({
      goals,
      drinks: [drink('2026-12-15', 'soda')],
      workouts: [workout('2026-12-14'), workout('2026-12-16')],
      foods: [food('2026-12-16', 'snack', at(2026, 12, 16, 21, 0)), food('2026-12-16', 'snack', at(2026, 12, 16, 21, 30))],
    })
    const week = '2026-12-14'
    expect(evaluateWeekGoal(weekGoals[1] as WeekGoal, data, week, '2026-12-16').status).toBe('miss')
    expect(evaluateWeekGoal(weekGoals[2] as WeekGoal, data, week, '2026-12-16').status).toBe('on_track')
    expect(evaluateWeekGoal(weekGoals[3] as WeekGoal, data, week, '2026-12-16').status).toBe('on_track')
    const over = evaluateWeekGoal(
      { ...(weekGoals[3] as WeekGoal), target: 1 },
      data,
      week,
      '2026-12-16',
    )
    expect(over.status).toBe('miss')
  })

  it('prorates habit goals when the program starts late in the week', () => {
    const data = emptyData({
      program: {
        id: 'prog',
        profileId: 'p',
        name: 'Challenge',
        lengthWeeks: 8,
        startDate: '2026-12-13',
        status: 'active',
        createdAt: at(2026, 12, 13, 8),
        updatedAt: at(2026, 12, 13, 8),
      },
      workouts: [workout('2026-12-13')],
    })
    const workouts = deriveWeekGoals([goal('workouts_per_week', { target: 4, minimum: 3 })], 1, 8, sequence())[0] as WeekGoal
    const bedtime = deriveWeekGoals([goal('bedtime', { targetTime: '22:30', perWeek: 5, direction: 'at_least' })], 1, 8, sequence())[0] as WeekGoal
    expect(evaluateWeekGoal(workouts, data, '2026-12-07', '2026-12-13').status).toBe('hit')
    expect(evaluateWeekGoal(bedtime, data, '2026-12-07', '2026-12-13').status).toBe('on_track')
    expect(evaluateWeekGoal(bedtime, data, '2026-12-07', '2026-12-13').target).toBe(1)
  })

  it('keeps tonight available for a bedtime goal', () => {
    const bedtime = deriveWeekGoals(
      [goal('bedtime', { targetTime: '22:30', perWeek: 5, direction: 'at_least' })],
      1,
      8,
      sequence(),
    )[0] as WeekGoal
    const data = emptyData({
      sleep: [
        sleep('2026-12-14', '22:00'),
        sleep('2026-12-15', '22:10'),
        sleep('2026-12-16', '22:20'),
        sleep('2026-12-17', '22:05'),
      ],
    })
    const evaluation = evaluateWeekGoal(bedtime, data, '2026-12-14', '2026-12-20')
    expect(evaluation.actual).toBe(4)
    expect(evaluation.status).toBe('on_track')
    const loggedLate = emptyData({
      sleep: [...data.sleep, sleep('2026-12-20', '23:50')],
    })
    expect(evaluateWeekGoal(bedtime, loggedLate, '2026-12-14', '2026-12-20').status).toBe('miss')
  })
})

function sequence(): () => string {
  let n = 0
  return () => `id-${n++}`
}

function goal(kind: Goal['kind'], extra: Partial<Goal>): Goal {
  return {
    id: kind,
    profileId: 'p',
    programId: 'prog',
    kind,
    title: kind,
    direction: 'at_least',
    manual: false,
    createdAt: at(2026, 12, 14, 8),
    updatedAt: at(2026, 12, 14, 8),
    ...extra,
  }
}

function drink(date: string, kind: DrinkEntry['kind']): DrinkEntry {
  return {
    id: `${date}-${kind}`,
    profileId: 'p',
    date,
    kind,
    name: kind,
    amountMl: kind === 'water' ? 250 : 355,
    calories: kind === 'soda' ? 140 : 0,
    loggedAt: at(2026, 12, 14, 12),
    updatedAt: at(2026, 12, 14, 12),
  }
}

function workout(date: string): WorkoutEntry {
  return {
    id: date,
    profileId: 'p',
    date,
    type: 'walk',
    minutes: 30,
    loggedAt: at(2026, 12, 14, 12),
    updatedAt: at(2026, 12, 14, 12),
  }
}

function sleep(date: string, bedtime: string): SleepEntry {
  return {
    id: date,
    profileId: 'p',
    date,
    bedtime,
    loggedAt: at(2026, 12, 14, 22),
    updatedAt: at(2026, 12, 14, 22),
  }
}

describe('recent foods', () => {
  it('keeps the per-serving base after a quantity edit', () => {
    const logged = food('2026-12-14', 'lunch', at(2026, 12, 14, 12))
    logged.name = 'Chicken Burrito Bowl'
    logged.calories = 1140
    logged.protein = 62
    logged.quantity = 2
    logged.servingLabel = '1 serving'
    const recent = recentFoods([logged])
    expect(recent).toHaveLength(1)
    expect(recent[0]?.calories).toBe(570)
    expect(recent[0]?.protein).toBe(31)
    expect(recent[0]?.quantity).toBe(1)
    expect(recent[0]?.servingLabel).toBe('1 serving')
    expect(recent[0]?.calories).not.toBe(1140)
  })
})

function food(date: string, meal: FoodEntry['meal'], loggedAt: string): FoodEntry {
  return {
    id: `${date}-${loggedAt}`,
    profileId: 'p',
    date,
    meal,
    name: 'Something',
    calories: 200,
    loggedAt,
    updatedAt: loggedAt,
  }
}
