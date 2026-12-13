import type { WorkoutType } from './types.ts'

export const WORKOUT_TYPES: { id: WorkoutType; label: string; met: number }[] = [
  { id: 'walk', label: 'Walk', met: 3.5 },
  { id: 'run', label: 'Run', met: 9.8 },
  { id: 'gym', label: 'Gym', met: 6 },
  { id: 'bike', label: 'Bike', met: 7.5 },
  { id: 'hike', label: 'Hike', met: 6 },
  { id: 'swim', label: 'Swim', met: 8 },
  { id: 'sport', label: 'Sport', met: 7 },
  { id: 'home', label: 'Home', met: 5 },
  { id: 'yoga', label: 'Yoga', met: 3 },
  { id: 'other', label: 'Other', met: 5 },
]

export function workoutLabel(type: WorkoutType): string {
  return WORKOUT_TYPES.find((item) => item.id === type)?.label ?? 'Workout'
}

/** MET × kg × hours. A rough estimate the user can edit. */
export function estimateWorkoutCalories(type: WorkoutType, minutes: number, weightKg: number): number {
  const met = WORKOUT_TYPES.find((item) => item.id === type)?.met ?? 5
  if (minutes <= 0 || weightKg <= 0) return 0
  return Math.round(met * weightKg * (minutes / 60))
}
