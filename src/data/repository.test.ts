import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import type { FoodEntry, Profile } from '../domain/types.ts'
import { createRepository } from './repository.ts'

describe('repository', () => {
  it('stores a profile, hides tombstones, and exports them for a future sync', async () => {
    const repo = createRepository(`rally-test-${crypto.randomUUID()}`)
    const profile: Profile = {
      id: 'p1',
      name: 'Alex',
      sex: 'other',
      age: 30,
      heightCm: 170,
      activityLevel: 'light',
      dietaryNeeds: ['gluten-free'],
      allergies: '',
      foodPreferences: '',
      units: 'metric',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }
    const food: FoodEntry = {
      id: 'f1',
      profileId: 'p1',
      date: '2026-12-01',
      meal: 'lunch',
      name: 'Rice',
      calories: 200,
      loggedAt: '2026-12-01T18:00:00.000Z',
      updatedAt: '2026-12-01T18:00:00.000Z',
    }
    await repo.put('profiles', profile)
    await repo.put('foods', food)
    await repo.setActiveProfile('p1')
    const loaded = await repo.load()
    expect(loaded.activeProfileId).toBe('p1')
    expect(loaded.foods).toHaveLength(1)

    await repo.softDelete('foods', 'f1')
    expect((await repo.load()).foods).toHaveLength(0)
    const changes = await repo.exportChangesSince('2026-12-01T00:00:00.000Z')
    expect(changes.foods.some((row) => row.id === 'f1' && row.deletedAt)).toBe(true)
    const backup = await repo.exportBackup()
    expect(backup.format).toBe('rally-backup')
    expect(backup.foods).toHaveLength(0)
    expect(backup.profiles).toHaveLength(1)

    await repo.importBackup(
      {
        ...backup,
        foods: [{ ...food, name: 'Rice bowl', updatedAt: '2026-12-02T00:00:00.000Z' }],
      },
      'merge',
    )
    expect((await repo.load()).foods[0]?.name).toBe('Rice bowl')
    repo.close()
  })
})
