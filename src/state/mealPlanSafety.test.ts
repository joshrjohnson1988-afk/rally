import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createRepository } from '../data/repository.ts'
import type { Repository } from '../data/repository.ts'
import { todayIso, weekStart } from '../domain/dates.ts'
import type { MealPlan, Profile, ProfileSettings } from '../domain/types.ts'
import { profileBundle } from './select.ts'
import { upsertMealPlans, writeHouseholdPlan, writeSuggestedWeek } from './store.tsx'

function profile(id: string): Profile {
  const iso = '2026-12-14T00:00:00.000Z'
  return {
    id,
    name: 'Demo',
    sex: 'other',
    age: 30,
    heightCm: 170,
    activityLevel: 'light',
    dietaryNeeds: [],
    allergies: '',
    foodPreferences: '',
    units: 'us',
    createdAt: iso,
    updatedAt: iso,
  }
}

function settings(id: string): ProfileSettings {
  return {
    id,
    profileId: id,
    calorieTarget: 2050,
    proteinTargetG: 170,
    waterTargetMl: 2000,
    bedtimeTarget: '22:30',
    bedtimeNightsTarget: 5,
    stepsTarget: 8000,
    workoutDaysTarget: 4,
    nightSnackHour: 21,
    weekStartsOn: 1,
    checkInWeekday: 0,
    strictSoda: false,
    theme: 'system',
    updatedAt: '2026-12-14T00:00:00.000Z',
  }
}

function mealPlan(partial: Pick<MealPlan, 'id' | 'profileId' | 'weekStart' | 'generatorId'> & Partial<MealPlan>): MealPlan {
  return {
    calorieTarget: 2050,
    proteinTarget: 170,
    notes: [],
    days: [{ date: partial.weekStart, meals: [{ id: `${partial.id}-meal`, slot: 'lunch', name: 'Imported chili', portion: '1 bowl', ingredients: [], calories: 500, protein: 30 }] }],
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
    ...partial,
  }
}

async function openProfile(profileId = 'p') {
  const repo = createRepository(`rally-plan-${crypto.randomUUID()}`)
  await repo.put('profiles', profile(profileId))
  await repo.put('settings', settings(profileId))
  await repo.setActiveProfile(profileId)
  return repo
}

async function bundleFor(repo: Repository, profileId = 'p') {
  const data = profileBundle(await repo.load(), profileId)
  if (!data) throw new Error('Profile was not stored.')
  return data
}

describe('meal plan safety', () => {
  it('gives suggestions their own id and restores the household plan', async () => {
    const repo = await openProfile()
    const week = weekStart(todayIso(), 1)
    await writeHouseholdPlan(repo, await bundleFor(repo))
    const imported = mealPlan({ id: 'import-1', profileId: 'p', weekStart: week, generatorId: 'import' })
    await repo.put('mealPlans', imported)
    const before = await bundleFor(repo)
    const household = before.mealPlans.find((plan) => plan.generatorId === 'household-dec-2026' && plan.weekStart === week)
    if (!household) throw new Error('Household plan was not saved for this week.')

    await writeSuggestedWeek(repo, before, week)
    const after = await repo.load()
    const kept = after.mealPlans.find((plan) => plan.id === household.id)
    const suggestion = after.mealPlans.find((plan) => plan.profileId === 'p' && plan.weekStart === week && plan.generatorId === 'rules-v1' && !plan.deletedAt)
    expect(kept?.generatorId).toBe('household-dec-2026')
    expect(kept?.days).toEqual(household.days)
    expect(kept?.supersededAt).toBeTruthy()
    expect(suggestion?.id).toBeTruthy()
    expect(suggestion?.id).not.toBe(household.id)
    expect(after.mealPlans.find((plan) => plan.id === 'import-1')?.days).toEqual(imported.days)
    const visible = await bundleFor(repo)
    expect(visible.mealPlans.some((plan) => plan.id === household.id)).toBe(false)
    expect(visible.mealPlans.some((plan) => plan.id === suggestion?.id)).toBe(true)

    await writeSuggestedWeek(repo, visible, week)
    const replaced = (await repo.load()).mealPlans.filter((plan) => plan.profileId === 'p' && plan.weekStart === week && plan.generatorId === 'rules-v1' && !plan.deletedAt)
    expect(replaced.map((plan) => plan.id)).toEqual([suggestion?.id])

    await writeHouseholdPlan(repo, await bundleFor(repo))
    const restored = await repo.load()
    const back = restored.mealPlans.find((plan) => plan.id === household.id && !plan.deletedAt)
    expect(back?.generatorId).toBe('household-dec-2026')
    expect(back?.supersededAt).toBeUndefined()
    expect(back?.days).toEqual(household.days)
    expect(restored.mealPlans.some((plan) => plan.id === suggestion?.id && !plan.deletedAt)).toBe(false)
    repo.close()
  })

  it('keeps the household plan for the active profile and week after a reload', async () => {
    const name = `rally-plan-${crypto.randomUUID()}`
    const repo = createRepository(name)
    await repo.put('profiles', profile('p'))
    await repo.put('settings', settings('p'))
    await repo.setActiveProfile('p')
    const week = weekStart(todayIso(), 1)
    await writeHouseholdPlan(repo, await bundleFor(repo))
    repo.close()

    const loaded = await createRepository(name).load()
    const plan = loaded.mealPlans.find((item) => item.profileId === loaded.activeProfileId && item.weekStart === week && !item.deletedAt)
    expect(loaded.activeProfileId).toBe('p')
    expect(plan?.generatorId).toBe('household-dec-2026')
    expect(plan?.days.length).toBeGreaterThan(0)
  })

  it('replaces an imported week without deleting the household plan or another profile', async () => {
    const week = '2026-12-14'
    const household = mealPlan({ id: 'household', profileId: 'p', weekStart: week, generatorId: 'household-dec-2026' })
    const previous = mealPlan({ id: 'old-import', profileId: 'p', weekStart: week, generatorId: 'import' })
    const suggestion = mealPlan({ id: 'suggestion', profileId: 'p', weekStart: week, generatorId: 'rules-v1' })
    const other = mealPlan({ id: 'other-import', profileId: 'someone-else', weekStart: week, generatorId: 'import' })
    const incoming = mealPlan({ id: 'new-import', profileId: 'p', weekStart: week, generatorId: 'import', notes: ['New week'] })
    const deleted: string[] = []
    const saved: string[] = []
    const repo = {
      async softDelete(_store: 'mealPlans', id: string) { deleted.push(id) },
      async put(_store: 'mealPlans', value: MealPlan) { saved.push(value.id) },
    }
    await upsertMealPlans(repo, [household, previous, suggestion, other], [incoming])
    expect(deleted).toEqual(['old-import'])
    expect(saved).toEqual(['new-import'])
  })
})
