import { CAPTURE_FORMAT } from '../capture/protocol.ts'
import type { CaptureResult } from '../capture/protocol.ts'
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
  /** The review the user was looking at. A reload uses this instead of calling the model again. */
  result?: CaptureResult
}

export interface OpenDrafts {
  foodEdit?: FoodEditDraft
  capture?: CaptureDraft
  setup?: SetupFile
}

function empty(): OpenDrafts {
  return {}
}

/** Rebuild the review from the draft. Edited items win, and a draft saved before `result` still opens. */
export function captureReviewFromDraft(draft: CaptureDraft | undefined): CaptureResult | null {
  if (!draft || draft.phase !== 'review' || !Array.isArray(draft.items) || draft.items.length === 0) return null
  const items = draft.items as CaptureResult['items']
  const saved = draft.result
  if (saved && saved.format === CAPTURE_FORMAT && Array.isArray(saved.items)) return { ...saved, items }
  return { format: CAPTURE_FORMAT, kind: 'food', confidence: 0.5, items }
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
