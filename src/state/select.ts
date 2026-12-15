import type { LoadedDatabase } from '../data/repository.ts'
import type { ProfileData } from '../domain/types.ts'

export const EMPTY_DB: LoadedDatabase = {
  activeProfileId: null,
  profiles: [],
  settings: [],
  programs: [],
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
}

export function profileBundle(db: LoadedDatabase, profileId: string | null): ProfileData | null {
  if (!profileId) return null
  const profile = db.profiles.find((item) => item.id === profileId)
  const settings = db.settings.find((item) => item.profileId === profileId)
  if (!profile || !settings) return null
  const programs = db.programs
    .filter((item) => item.profileId === profileId && item.status === 'active')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return {
    profile,
    settings,
    program: programs[0] ?? null,
    goals: db.goals.filter((item) => item.profileId === profileId && item.programId === (programs[0]?.id ?? item.programId)),
    weeks: db.weeks.filter((item) => item.profileId === profileId),
    foods: db.foods.filter((item) => item.profileId === profileId),
    favorites: db.favorites.filter((item) => item.profileId === profileId),
    drinks: db.drinks.filter((item) => item.profileId === profileId),
    workouts: db.workouts.filter((item) => item.profileId === profileId),
    weights: db.weights.filter((item) => item.profileId === profileId),
    measurements: db.measurements.filter((item) => item.profileId === profileId),
    sleep: db.sleep.filter((item) => item.profileId === profileId),
    steps: db.steps.filter((item) => item.profileId === profileId),
    mealPlans: db.mealPlans.filter((item) => item.profileId === profileId && !item.supersededAt),
    photos: db.photos.filter((item) => item.profileId === profileId),
  }
}
