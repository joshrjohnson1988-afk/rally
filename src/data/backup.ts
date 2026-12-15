import type { BackupFile, BackupPhoto, ProgressPhoto } from '../domain/types.ts'

export const BACKUP_FORMAT = 'rally-backup'
/** New exports. Version 1 files still restore; they have no photos. */
export const BACKUP_VERSION = 3

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'])
const MAX_PHOTO_BYTES = 12 * 1024 * 1024

const COLLECTIONS = [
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
] as const

export function validateBackup(input: unknown): { ok: true; value: BackupFile } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'That file is not a Rally backup.' }
  const file = input as Record<string, unknown>
  if (file.format !== BACKUP_FORMAT) return { ok: false, error: 'That file is not a Rally backup.' }
  if (file.version !== 1 && file.version !== 2 && file.version !== 3) return { ok: false, error: 'That backup version is not supported.' }
  if (typeof file.exportedAt !== 'string' || !file.exportedAt) return { ok: false, error: 'Backup is missing exportedAt.' }
  for (const key of COLLECTIONS) {
    const error = validateRows(file[key], key)
    if (error) return { ok: false, error }
  }
  if (file.version === 2 || file.version === 3) {
    const error = validatePhotos(file.photos)
    if (error) return { ok: false, error }
  } else if (file.photos != null) {
    return { ok: false, error: 'Version 1 backups cannot include photos. Export again from the current app.' }
  }
  return { ok: true, value: file as unknown as BackupFile }
}

export function backupSummary(file: Pick<BackupFile, 'profiles' | 'settings' | 'programs' | 'goals' | 'weeks' | 'foods' | 'favorites' | 'drinks' | 'workouts' | 'weights' | 'measurements' | 'sleep' | 'steps' | 'mealPlans' | 'photos'>): Record<string, number> {
  return {
    profiles: file.profiles.length,
    settings: file.settings.length,
    programs: file.programs.length,
    goals: file.goals.length,
    weeks: file.weeks.length,
    foods: file.foods.length,
    favorites: file.favorites.length,
    drinks: file.drinks.length,
    workouts: file.workouts.length,
    weights: file.weights.length,
    measurements: file.measurements.length,
    sleep: file.sleep.length,
    steps: file.steps.length,
    mealPlans: file.mealPlans.length,
    photos: file.photos?.length ?? 0,
  }
}

export function restoreSummaryText(before: Record<string, number>, after: Record<string, number>): string {
  const names = Object.keys(before).filter((name) => (before[name] ?? 0) > 0 || (after[name] ?? 0) > 0)
  const parts = names.map((name) => `${name} ${after[name] ?? 0}/${before[name] ?? 0}`)
  return `Restored: ${parts.join(', ')}`
}

export async function checksumBackup(file: BackupFile): Promise<string> {
  const { checksum: _checksum, ...rest } = file
  void _checksum
  const canonical = JSON.parse(JSON.stringify(rest)) as unknown
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable(canonical)))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item)).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export async function photosToBackup(photos: ProgressPhoto[]): Promise<BackupPhoto[]> {
  return Promise.all(photos.map(async (photo) => {
    const bytes = new Uint8Array(await photo.blob.arrayBuffer())
    return {
      id: photo.id,
      profileId: photo.profileId,
      date: photo.date,
      mime: photo.mime,
      dataBase64: encodeBytes(bytes),
      updatedAt: photo.updatedAt,
      deletedAt: photo.deletedAt,
    }
  }))
}

export function photosFromBackup(photos: BackupPhoto[]): ProgressPhoto[] {
  return photos.map((photo) => {
    const bytes = decodeBytes(photo.dataBase64)
    return {
      id: photo.id,
      profileId: photo.profileId,
      date: photo.date,
      mime: photo.mime,
      blob: new Blob([bytes], { type: photo.mime }),
      updatedAt: photo.updatedAt,
      deletedAt: photo.deletedAt,
    }
  })
}

function validateRows(value: unknown, label: string): string | null {
  if (!Array.isArray(value)) return `Backup ${label} must be a list.`
  for (const row of value) {
    if (!row || typeof row !== 'object') return `A ${label} row is not an object.`
    const record = row as Record<string, unknown>
    if (typeof record.id !== 'string' || !record.id) return `A ${label} row is missing an id.`
    if (label !== 'profiles' && typeof record.profileId !== 'string') return `A ${label} row is missing profileId.`
  }
  return null
}

function validatePhotos(value: unknown): string | null {
  if (!Array.isArray(value)) return 'Backup photos must be a list.'
  for (const row of value) {
    if (!row || typeof row !== 'object') return 'A photo row is not an object.'
    const photo = row as Record<string, unknown>
    if (typeof photo.id !== 'string' || !photo.id) return 'A photo is missing an id.'
    if (typeof photo.profileId !== 'string' || !photo.profileId) return 'A photo is missing profileId.'
    if (typeof photo.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(photo.date)) return 'A photo date must be YYYY-MM-DD.'
    if (typeof photo.mime !== 'string' || !IMAGE_MIME.has(photo.mime)) return 'A photo must be a jpeg, png, webp, gif, or heic image.'
    if (typeof photo.updatedAt !== 'string' || !photo.updatedAt) return 'A photo is missing updatedAt.'
    if (photo.deletedAt != null && typeof photo.deletedAt !== 'string') return 'A photo deletedAt must be a string.'
    if (typeof photo.dataBase64 !== 'string' || !photo.dataBase64) return 'A photo is missing its image data.'
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(photo.dataBase64) || photo.dataBase64.length % 4 !== 0) {
      return 'A photo image is not valid base64.'
    }
    const bytes = Math.floor(photo.dataBase64.length * 3 / 4)
    if (bytes > MAX_PHOTO_BYTES) return 'A photo is larger than 12 MB.'
  }
  return null
}

function encodeBytes(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

function decodeBytes(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}
