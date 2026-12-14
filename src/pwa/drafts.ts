import type { SetupFile } from '../import/setup.ts'

const KEY = 'rally-open-drafts'

export interface FoodEditDraft {
  open: boolean
  id: string
  name: string
  calories: string
  protein: string
  carbs: string
  fat: string
  quantity: string
  serving: string
  favorite: boolean
}

export interface CaptureDraft {
  phase: 'review'
  text: string
  items: unknown[]
}

export interface OpenDrafts {
  foodEdit?: FoodEditDraft
  capture?: CaptureDraft
  setup?: SetupFile
}

function empty(): OpenDrafts {
  return {}
}

export function readOpenDrafts(): OpenDrafts {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as OpenDrafts
    return parsed && typeof parsed === 'object' ? parsed : empty()
  } catch {
    return empty()
  }
}

export function saveOpenDrafts(partial: Partial<OpenDrafts>): void {
  const next = { ...readOpenDrafts(), ...partial }
  sessionStorage.setItem(KEY, JSON.stringify(next))
}

export function clearOpenDraft(key: keyof OpenDrafts): void {
  const next = readOpenDrafts()
  delete next[key]
  sessionStorage.setItem(KEY, JSON.stringify(next))
}
