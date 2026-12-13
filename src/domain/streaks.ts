import { addDays, eachDate, isBedtimeHit, weekEnd, weekStart } from './dates.ts'
import type { DrinkEntry, DrinkKind, SleepEntry, WorkoutEntry } from './types.ts'

export function countsAsSoda(kind: DrinkKind, strict: boolean): boolean {
  if (kind === 'soda') return true
  return strict && kind === 'soda-zero'
}

export function sodaFreeStreak(drinks: DrinkEntry[], fromDate: string, toDate: string, strict: boolean): number {
  if (!fromDate || !toDate || toDate < fromDate) return 0
  let streak = 0
  let cursor = toDate
  while (cursor >= fromDate) {
    const broken = drinks.some((drink) => drink.date === cursor && countsAsSoda(drink.kind, strict))
    if (broken) break
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

/**
 * Consecutive logged nights on time, walking backward from the anchor.
 * A logged miss or a night with no entry stops the streak.
 */
export function bedtimeStreak(entries: SleepEntry[], targetTime: string, anchorDate: string): number {
  let streak = 0
  let cursor = anchorDate
  for (let i = 0; i < 370; i += 1) {
    const entry = entries.find((item) => item.date === cursor)
    if (!entry) break
    if (!isBedtimeHit(entry.bedtime, targetTime)) break
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

/**
 * Consecutive finished weeks that met the workout minimum.
 * The open week counts only once it has already been met, and a short open week does not break the run.
 */
export function workoutWeekStreak(
  workouts: WorkoutEntry[],
  weekStartsOn: number,
  need: number,
  today: string,
  programStart: string,
): number {
  if (need <= 0) return 0
  const programWeek = weekStart(programStart, weekStartsOn)
  let cursor = weekStart(today, weekStartsOn)
  let streak = 0
  let openWeek = true
  for (let i = 0; i < 104; i += 1) {
    if (cursor < programWeek) break
    const end = weekEnd(cursor)
    const days = new Set(
      workouts.filter((workout) => workout.date >= cursor && workout.date <= end).map((workout) => workout.date),
    )
    const met = days.size >= need
    if (openWeek) {
      openWeek = false
      if (met) streak += 1
      cursor = addDays(cursor, -7)
      continue
    }
    if (!met) break
    streak += 1
    cursor = addDays(cursor, -7)
  }
  return streak
}

export function datesWith(rows: { date: string }[], from: string, to: string): string[] {
  return eachDate(from, to).filter((date) => rows.some((row) => row.date === date))
}
