import { describe, expect, it, vi } from 'vitest'
import { EMPTY_DB, profileBundle } from '../state/select.ts'
import type { FoodEntry, Profile, ProfileSettings } from '../domain/types.ts'
import { captureReviewFromDraft, clearOpenDraft, readOpenDrafts, saveOpenDrafts } from './drafts.ts'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
}

describe('open drafts', () => {
  it('keeps a meal edit across a reload of the same session', () => {
    const storage = memoryStorage()
    vi.stubGlobal('sessionStorage', storage)
    saveOpenDrafts({
      foodEdit: { open: true, id: 'f1', name: 'Eggs', calories: '140', protein: '12', carbs: '', fat: '', quantity: '2', serving: '2 large', favorite: false },
    })
    const reloaded = readOpenDrafts()
    expect(reloaded.foodEdit?.name).toBe('Eggs')
    expect(reloaded.foodEdit?.quantity).toBe('2')
    clearOpenDraft('foodEdit')
    expect(readOpenDrafts().foodEdit).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it('restores a capture review with the same items and no model call', () => {
    const item = { recordType: 'food' as const, name: 'Granola', basis: 'estimate' as const, confidence: 0.8, calories: 72, quantity: 0.125, unit: 'cup', portion: '1/8 cup' }
    const result = { format: 'rally-capture' as const, kind: 'food' as const, confidence: 0.8, items: [item] }
    const restored = captureReviewFromDraft({ phase: 'review', text: 'granola', items: [item], result })
    expect(restored?.items[0]).toMatchObject({ name: 'Granola', calories: 72 })
    expect(captureReviewFromDraft({ phase: 'review', text: '', items: [item] })?.kind).toBe('food')
    expect(captureReviewFromDraft(undefined)).toBeNull()
  })

  it('keeps an in-progress import separate from another profile’s draft', () => {
    const storage = memoryStorage()
    vi.stubGlobal('sessionStorage', storage)
    saveOpenDrafts({
      setup: {
        version: 1,
        profile: { name: 'Demo', sex: 'other', age: 30, activityLevel: 'light' },
      },
    })
    expect(readOpenDrafts().setup?.profile.name).toBe('Demo')
    clearOpenDraft('setup')
    expect(readOpenDrafts().setup).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it('does not show another profile’s logged food', () => {
    const iso = '2026-12-14T00:00:00.000Z'
    const profile = (id: string): Profile => ({
      id, name: id, sex: 'other', age: 30, heightCm: 170, activityLevel: 'light',
      dietaryNeeds: [], allergies: '', foodPreferences: '', units: 'us', createdAt: iso, updatedAt: iso,
    })
    const settings = (id: string): ProfileSettings => ({
      id, profileId: id, calorieTarget: 2000, proteinTargetG: 150, waterTargetMl: 2000,
      bedtimeTarget: '22:30', bedtimeNightsTarget: 5, stepsTarget: 8000, workoutDaysTarget: 3,
      nightSnackHour: 21, weekStartsOn: 1, checkInWeekday: 0, strictSoda: false, theme: 'system', updatedAt: iso,
    })
    const food = (id: string, profileId: string): FoodEntry => ({
      id, profileId, date: '2026-12-14', meal: 'lunch', name: 'Bowl', calories: 400, loggedAt: iso, updatedAt: iso,
    })
    const db = {
      ...EMPTY_DB,
      activeProfileId: 'josh',
      profiles: [profile('josh'), profile('other')],
      settings: [settings('josh'), settings('other')],
      foods: [food('mine', 'josh'), food('theirs', 'other')],
    }
    expect(profileBundle(db, 'josh')?.foods.map((item) => item.id)).toEqual(['mine'])
    expect(profileBundle(db, 'other')?.foods.map((item) => item.id)).toEqual(['theirs'])
  })
})
