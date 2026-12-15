import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import { BACKUP_FORMAT, BACKUP_VERSION, backupSummary, checksumBackup, photosFromBackup, photosToBackup, validateBackup } from './backup.ts'
import type {
  BackupFile,
  DrinkEntry,
  FavoriteFood,
  FoodEntry,
  Goal,
  MealPlan,
  MeasurementEntry,
  ProgressPhoto,
  Profile,
  ProfileSettings,
  Program,
  SleepEntry,
  StepsEntry,
  WeekPlan,
  WeightEntry,
  WorkoutEntry,
} from '../domain/types.ts'

/**
 * On-device source of truth.
 * Records keep id, updatedAt, and deletedAt so a future sync client can push
 * changes without replacing this module's callers. Implement the same
 * Repository methods against a server when accounts exist.
 */
const STORE_NAMES = [
  'profiles',
  'settings',
  'programs',
  'goals',
  'weeks',
  'foods',
  'favorites',
  'drinks',
  'workouts',
  'weights',
  'measurements',
  'sleep',
  'steps',
  'mealPlans',
  'photos',
] as const

export type StoreName = (typeof STORE_NAMES)[number]

/**
 * Version 3 does not add or remove stores. Opening a version 1 or 2 database
 * only creates stores that are missing. Records are never deleted or rewritten.
 */
export const RALLY_DB_VERSION = 3

export function upgradeRallyDatabase(database: IDBPDatabase<RallyDB>, oldVersion: number): void {
  // oldVersion is part of the IndexedDB upgrade contract. Creation is based on
  // which stores are missing, so a re-run cannot delete existing records.
  void oldVersion
  ensureStore(database, 'profiles', 'id', false)
  ensureStore(database, 'meta', 'key', false)
  for (const name of STORE_NAMES) {
    if (name === 'profiles') continue
    ensureStore(database, name, 'id', true)
  }
}

function ensureStore(database: IDBPDatabase<RallyDB>, name: string, keyPath: 'id' | 'key', profileIndex: boolean): void {
  if (database.objectStoreNames.contains(name as never)) return
  // Stores are created during upgrade, before the schema type knows they exist.
  const store = (database as unknown as {
    createObjectStore: (storeName: string, options: { keyPath: string }) => { createIndex: (indexName: string, key: string) => void }
  }).createObjectStore(name, { keyPath })
  if (profileIndex) store.createIndex('by-profile', 'profileId')
}

interface RallyDB extends DBSchema {
  profiles: { key: string; value: Profile }
  settings: { key: string; value: ProfileSettings; indexes: { 'by-profile': string } }
  programs: { key: string; value: Program; indexes: { 'by-profile': string } }
  goals: { key: string; value: Goal; indexes: { 'by-profile': string } }
  weeks: { key: string; value: WeekPlan; indexes: { 'by-profile': string } }
  foods: { key: string; value: FoodEntry; indexes: { 'by-profile': string } }
  favorites: { key: string; value: FavoriteFood; indexes: { 'by-profile': string } }
  drinks: { key: string; value: DrinkEntry; indexes: { 'by-profile': string } }
  workouts: { key: string; value: WorkoutEntry; indexes: { 'by-profile': string } }
  weights: { key: string; value: WeightEntry; indexes: { 'by-profile': string } }
  measurements: { key: string; value: MeasurementEntry; indexes: { 'by-profile': string } }
  sleep: { key: string; value: SleepEntry; indexes: { 'by-profile': string } }
  steps: { key: string; value: StepsEntry; indexes: { 'by-profile': string } }
  mealPlans: { key: string; value: MealPlan; indexes: { 'by-profile': string } }
  photos: { key: string; value: ProgressPhoto; indexes: { 'by-profile': string } }
  meta: { key: string; value: { key: string; value: string } }
}

export interface LoadedDatabase {
  activeProfileId: string | null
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
  photos: ProgressPhoto[]
}

type StoreValue = {
  profiles: Profile
  settings: ProfileSettings
  programs: Program
  goals: Goal
  weeks: WeekPlan
  foods: FoodEntry
  favorites: FavoriteFood
  drinks: DrinkEntry
  workouts: WorkoutEntry
  weights: WeightEntry
  measurements: MeasurementEntry
  sleep: SleepEntry
  steps: StepsEntry
  mealPlans: MealPlan
  photos: ProgressPhoto
}

export interface Repository {
  load(): Promise<LoadedDatabase>
  put<K extends StoreName>(store: K, value: StoreValue[K]): Promise<void>
  putMany(entries: { store: StoreName; value: StoreValue[StoreName] }[]): Promise<void>
  softDelete(store: StoreName, id: string): Promise<void>
  setActiveProfile(id: string | null): Promise<void>
  exportBackup(): Promise<BackupFile>
  exportChangesSince(sinceIso: string): Promise<BackupFile>
  importBackup(file: BackupFile, mode: 'merge' | 'replace'): Promise<{ photosFailed: boolean }>
  close(): void
}

export function createRepository(name = 'rally'): Repository {
  let dbPromise: Promise<IDBPDatabase<RallyDB>> | null = null

  function db() {
    dbPromise ??= openDB<RallyDB>(name, RALLY_DB_VERSION, {
      upgrade(database, oldVersion) {
        upgradeRallyDatabase(database, oldVersion)
      },
    })
    return dbPromise
  }

  return {
    async load() {
      const database = await db()
      const active = await database.get('meta', 'activeProfileId')
      const loaded = {
        activeProfileId: active?.value ?? null,
        profiles: alive(await database.getAll('profiles')),
        settings: alive(await database.getAll('settings')),
        programs: alive(await database.getAll('programs')),
        goals: alive(await database.getAll('goals')),
        weeks: alive(await database.getAll('weeks')),
        foods: alive(await database.getAll('foods')),
        favorites: alive(await database.getAll('favorites')),
        drinks: alive(await database.getAll('drinks')),
        workouts: alive(await database.getAll('workouts')),
        weights: alive(await database.getAll('weights')),
        measurements: alive(await database.getAll('measurements')),
        sleep: alive(await database.getAll('sleep')),
        steps: alive(await database.getAll('steps')),
        mealPlans: alive(await database.getAll('mealPlans')),
        photos: alive(await database.getAll('photos')),
      }
      return loaded
    },
    async put(store, value) {
      const database = await db()
      await database.put(store, value)
    },
    async putMany(entries) {
      const database = await db()
      const tx = database.transaction([...STORE_NAMES], 'readwrite')
      for (const entry of entries) {
        await tx.objectStore(entry.store).put(entry.value)
      }
      await tx.done
    },
    async softDelete(store, id) {
      const database = await db()
      const existing = await database.get(store, id)
      if (!existing) return
      const stamped = { ...existing, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
      await database.put(store, stamped)
    },
    async setActiveProfile(id) {
      const database = await db()
      if (!id) {
        await database.delete('meta', 'activeProfileId')
        return
      }
      await database.put('meta', { key: 'activeProfileId', value: id })
    },
    async exportBackup() {
      return pack(await readAll(await db()), false)
    },
    async exportChangesSince(sinceIso) {
      const file = await pack(await readAll(await db()), true)
      return {
        ...file,
        profiles: file.profiles.filter((row) => row.updatedAt >= sinceIso),
        settings: file.settings.filter((row) => row.updatedAt >= sinceIso),
        programs: file.programs.filter((row) => row.updatedAt >= sinceIso),
        goals: file.goals.filter((row) => row.updatedAt >= sinceIso),
        weeks: file.weeks.filter((row) => row.updatedAt >= sinceIso),
        foods: file.foods.filter((row) => row.updatedAt >= sinceIso),
        favorites: file.favorites.filter((row) => row.updatedAt >= sinceIso),
        drinks: file.drinks.filter((row) => row.updatedAt >= sinceIso),
        workouts: file.workouts.filter((row) => row.updatedAt >= sinceIso),
        weights: file.weights.filter((row) => row.updatedAt >= sinceIso),
        measurements: file.measurements.filter((row) => row.updatedAt >= sinceIso),
        sleep: file.sleep.filter((row) => row.updatedAt >= sinceIso),
        steps: file.steps.filter((row) => row.updatedAt >= sinceIso),
        mealPlans: file.mealPlans.filter((row) => row.updatedAt >= sinceIso),
        photos: (file.photos ?? []).filter((row) => row.updatedAt >= sinceIso),
      }
    },
    async importBackup(file, mode) {
      const validated = validateBackup(file)
      if (!validated.ok) throw new Error(validated.error)
      const backup = validated.value
      if (backup.version === 3) {
        if (!backup.checksum || (await checksumBackup(backup)) !== backup.checksum) throw new Error('Backup checksum does not match.')
      }
      const photos = backup.version >= 2 ? photosFromBackup(backup.photos ?? []) : []
      const database = await db()
      const tx = database.transaction([...STORE_NAMES, 'meta'], 'readwrite')
      if (mode === 'replace') {
        for (const store of STORE_NAMES) await tx.objectStore(store).clear()
      }
      for (const row of backup.profiles) await tx.objectStore('profiles').put(row)
      for (const row of backup.settings) await tx.objectStore('settings').put(row)
      for (const row of backup.programs) await tx.objectStore('programs').put(row)
      for (const row of backup.goals) await tx.objectStore('goals').put(row)
      for (const row of backup.weeks) await tx.objectStore('weeks').put(row)
      for (const row of backup.foods) await tx.objectStore('foods').put(row)
      for (const row of backup.favorites) await tx.objectStore('favorites').put(row)
      for (const row of backup.drinks) await tx.objectStore('drinks').put(row)
      for (const row of backup.workouts) await tx.objectStore('workouts').put(row)
      for (const row of backup.weights) await tx.objectStore('weights').put(row)
      for (const row of backup.measurements) await tx.objectStore('measurements').put(row)
      for (const row of backup.sleep) await tx.objectStore('sleep').put(row)
      for (const row of backup.steps) await tx.objectStore('steps').put(row)
      for (const row of backup.mealPlans) await tx.objectStore('mealPlans').put(row)
      const active = backup.profiles.find((profile) => !profile.deletedAt)?.id
      if (mode === 'replace' && active) await tx.objectStore('meta').put({ key: 'activeProfileId', value: active })
      await tx.done
      if (!photos.length) return { photosFailed: false }
      try {
        const photoTx = database.transaction('photos', 'readwrite')
        for (const row of photos) await photoTx.objectStore('photos').put(row)
        await photoTx.done
        return { photosFailed: false }
      } catch {
        return { photosFailed: true }
      }
    },
    close() {
      void db().then((database) => database.close())
      dbPromise = null
    },
  }
}

function alive<T extends { deletedAt?: string }>(rows: T[]): T[] {
  return rows.filter((row) => !row.deletedAt)
}

async function readAll(database: IDBPDatabase<RallyDB>): Promise<LoadedDatabase> {
  return {
    activeProfileId: (await database.get('meta', 'activeProfileId'))?.value ?? null,
    profiles: await database.getAll('profiles'),
    settings: await database.getAll('settings'),
    programs: await database.getAll('programs'),
    goals: await database.getAll('goals'),
    weeks: await database.getAll('weeks'),
    foods: await database.getAll('foods'),
    favorites: await database.getAll('favorites'),
    drinks: await database.getAll('drinks'),
    workouts: await database.getAll('workouts'),
    weights: await database.getAll('weights'),
    measurements: await database.getAll('measurements'),
    sleep: await database.getAll('sleep'),
    steps: await database.getAll('steps'),
    mealPlans: await database.getAll('mealPlans'),
    photos: await database.getAll('photos'),
  }
}

async function pack(data: LoadedDatabase, includeDeleted: boolean): Promise<BackupFile> {
  const keep = <T extends { deletedAt?: string }>(rows: T[]) => (includeDeleted ? rows : rows.filter((row) => !row.deletedAt))
  const draft: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    profiles: keep(data.profiles),
    settings: keep(data.settings),
    programs: keep(data.programs),
    goals: keep(data.goals),
    weeks: keep(data.weeks),
    foods: keep(data.foods),
    favorites: keep(data.favorites),
    drinks: keep(data.drinks),
    workouts: keep(data.workouts),
    weights: keep(data.weights),
    measurements: keep(data.measurements),
    sleep: keep(data.sleep),
    steps: keep(data.steps),
    mealPlans: keep(data.mealPlans),
    photos: await photosToBackup(keep(data.photos)),
  }
  draft.summary = backupSummary(draft)
  draft.checksum = await checksumBackup(draft)
  return draft
}
