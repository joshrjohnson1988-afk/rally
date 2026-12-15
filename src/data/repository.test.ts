import 'fake-indexeddb/auto'
import { deleteDB, openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import type { FoodEntry, Profile, ProgressPhoto } from '../domain/types.ts'
import { checksumBackup, validateBackup } from './backup.ts'
import { createRepository, upgradeRallyDatabase } from './repository.ts'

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

    const merged = {
      ...backup,
      foods: [{ ...food, name: 'Rice bowl', updatedAt: '2026-12-02T00:00:00.000Z' }],
    }
    merged.checksum = await checksumBackup(merged)
    await repo.importBackup(merged, 'merge')
    expect((await repo.load()).foods[0]?.name).toBe('Rice bowl')
    repo.close()
  })

  it('round-trips progress photos in a version 2 backup and rejects a bad file', async () => {
    const name = `rally-photo-${crypto.randomUUID()}`
    const repo = createRepository(name)
    const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 4, 5, 6])
    const photo: ProgressPhoto = {
      id: 'photo-1',
      profileId: 'p1',
      date: '2026-12-13',
      mime: 'image/png',
      blob: new Blob([bytes], { type: 'image/png' }),
      updatedAt: '2026-12-13T12:00:00.000Z',
    }
    await repo.put('profiles', profile())
    await repo.put('photos', photo)
    const backup = await repo.exportBackup()
    expect(backup.version).toBe(3)
    expect(backup.photos).toHaveLength(1)
    expect(backup.photos?.[0]?.dataBase64).toBeTruthy()
    expect(JSON.parse(JSON.stringify(backup)).photos[0].dataBase64).toBe(backup.photos?.[0]?.dataBase64)

    const restored = createRepository(`rally-photo-restore-${crypto.randomUUID()}`)
    await restored.importBackup(JSON.parse(JSON.stringify(backup)), 'replace')
    const loaded = await restored.load()
    expect(loaded.profiles).toHaveLength(1)
    expect(loaded.photos).toHaveLength(1)
    const roundTrip = new Uint8Array(await loaded.photos[0]!.blob.arrayBuffer())
    expect(Array.from(roundTrip)).toEqual(Array.from(bytes))
    expect(loaded.photos[0]?.mime).toBe('image/png')

    const broken = {
      ...backup,
      photos: [{ ...backup.photos![0], mime: 'text/plain' }],
    }
    broken.checksum = await checksumBackup(broken)
    await expect(restored.importBackup(broken, 'merge')).rejects.toThrow(/jpeg, png/)
    expect((await restored.load()).photos).toHaveLength(1)

    const versionOne = { ...backup, version: 1 as const, photos: undefined }
    await restored.importBackup(versionOne, 'merge')
    expect((await restored.load()).photos).toHaveLength(1)
    expect(validateBackup({ format: 'rally-backup', version: 3 }).ok).toBe(false)

    repo.close()
    restored.close()
  })

  it('upgrades from the version 2 schema without dropping records', async () => {
    const name = `rally-mig-${crypto.randomUUID()}`
    const seeded = await openDB(name, 2, { upgrade: upgradeRallyDatabase })
    const bytes = Uint8Array.from([1, 2, 3, 9])
    await seeded.put('profiles', profile())
    await seeded.put('foods', food())
    await seeded.put('photos', {
      id: 'photo-1',
      profileId: 'p1',
      date: '2026-12-13',
      mime: 'image/jpeg',
      blob: new Blob([bytes], { type: 'image/jpeg' }),
      updatedAt: '2026-12-13T12:00:00.000Z',
    })
    await seeded.put('mealPlans', {
      id: 'plan-1',
      profileId: 'p1',
      weekStart: '2026-12-14',
      generatorId: 'import',
      calorieTarget: 2050,
      proteinTarget: 170,
      notes: [],
      days: [],
      createdAt: '2026-12-13T00:00:00.000Z',
      updatedAt: '2026-12-13T00:00:00.000Z',
    })
    seeded.close()

    const repo = createRepository(name)
    const loaded = await repo.load()
    expect(loaded.profiles[0]?.name).toBe('Alex')
    expect(loaded.foods[0]?.name).toBe('Rice')
    expect(loaded.mealPlans).toHaveLength(1)
    expect(loaded.photos).toHaveLength(1)
    expect(Array.from(new Uint8Array(await loaded.photos[0]!.blob.arrayBuffer()))).toEqual(Array.from(bytes))
    repo.close()
    await deleteDB(name)
  })

  it('upgrades a version 1 database by adding photos and keeping logs', async () => {
    const name = `rally-v1-${crypto.randomUUID()}`
    const legacy = await openDB(name, 1, {
      upgrade(database) {
        database.createObjectStore('profiles', { keyPath: 'id' })
        database.createObjectStore('meta', { keyPath: 'key' })
        for (const store of ['settings', 'programs', 'goals', 'weeks', 'foods', 'favorites', 'drinks', 'workouts', 'weights', 'measurements', 'sleep', 'steps', 'mealPlans']) {
          const objectStore = database.createObjectStore(store, { keyPath: 'id' })
          objectStore.createIndex('by-profile', 'profileId')
        }
      },
    })
    await legacy.put('profiles', profile())
    await legacy.put('goals', {
      id: 'g1',
      profileId: 'p1',
      programId: 'prog',
      kind: 'weight',
      title: 'Lose 12-15 lb',
      direction: 'decrease',
      manual: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })
    expect(legacy.objectStoreNames.contains('photos')).toBe(false)
    legacy.close()

    const repo = createRepository(name)
    const loaded = await repo.load()
    expect(loaded.profiles[0]?.dietaryNeeds).toEqual(['gluten-free'])
    expect(loaded.goals[0]?.title).toBe('Lose 12-15 lb')
    expect(loaded.photos).toEqual([])
    repo.close()
    await deleteDB(name)
  })

  it('round-trips a version 3 backup with a photo and a matching checksum', async () => {
    const sourceName = `rally-test-${crypto.randomUUID()}`
    const targetName = `rally-test-${crypto.randomUUID()}`
    const source = createRepository(sourceName)
    await source.load()
    await source.put('profiles', profile())
    await source.put('photos', {
      id: 'photo-1',
      profileId: 'p1',
      date: '2026-12-14',
      mime: 'image/png',
      blob: new Blob([Uint8Array.from([1, 2, 3, 4])], { type: 'image/png' }),
      updatedAt: '2026-12-14T00:00:00.000Z',
    })
    const file = await source.exportBackup()
    expect(file.version).toBe(3)
    expect(file.checksum).toMatch(/^[a-f0-9]{64}$/)
    expect(file.summary?.photos).toBe(1)
    expect(file.summary?.profiles).toBe(1)
    source.close()

    const target = createRepository(targetName)
    await target.load()
    await target.importBackup(file, 'replace')
    const loaded = await target.load()
    expect(loaded.profiles).toHaveLength(1)
    expect(loaded.photos).toHaveLength(1)
    expect(loaded.photos[0]?.id).toBe('photo-1')
    const again = await target.exportBackup()
    expect(again.summary?.photos).toBe(file.summary?.photos)
    expect(again.summary?.profiles).toBe(file.summary?.profiles)
    target.close()
    await deleteDB(sourceName)
    await deleteDB(targetName)
  })
})

function profile(): Profile {
  return {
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
}

function food(): FoodEntry {
  return {
    id: 'f1',
    profileId: 'p1',
    date: '2026-12-01',
    meal: 'lunch',
    name: 'Rice',
    calories: 200,
    loggedAt: '2026-12-01T18:00:00.000Z',
    updatedAt: '2026-12-01T18:00:00.000Z',
  }
}
