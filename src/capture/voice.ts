import type { CaptureItem } from './protocol.ts'
import { applyCorrection, applyPortion, resolveCaptureItem } from '../nutrition/engine.ts'
import type { MealType } from '../domain/types.ts'
import type { PortionMemory } from '../nutrition/engine.ts'
import { gramsFor, matchGeneric } from '../nutrition/reference.ts'

export const VOICE_MAX_MS = 60_000
export const VOICE_PENDING = 'rally-voice-pending'
export const VOICE_COST = 'rally-voice-cost'
export const VOICE_ARM = 'rally-voice-arm'
export const VOICE_START = 'rally-voice-start'
export const VOICE_STUB = 'rally-voice-stub'
export const VOICE_AUDIO_STUB = 'rally-voice-audio-stub'
export const SPEAK_KEY = 'rally-speak'

export const MIC_COPY = 'Audio is sent to Rally’s server for transcription by Google Gemini. It is not stored, and it is discarded after transcription. Nothing is logged until you confirm.'

export interface SavedBowl {
  name: string
  items: { name: string; quantity: number; unit: string; calories: number; protein?: number; carbs?: number; fat?: number }[]
}

/** Web Speech is used only when the browser actually has it. An installed iPhone app does not. */
export function browserSpeechAvailable(env: { userAgent?: string; standalone?: boolean; hasRecognizer?: boolean } = {}): boolean {
  const agent = env.userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent)
  const standalone = env.standalone ?? (typeof window !== 'undefined' && (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  ))
  const ios = /iPhone|iPad|iPod/i.test(agent)
  if (ios && standalone) return false
  if (env.hasRecognizer != null) return env.hasRecognizer
  if (typeof window === 'undefined') return false
  const host = window as Window & { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }
  return Boolean(host.SpeechRecognition || host.webkitSpeechRecognition)
}

export function recordingMime(supported: (type: string) => boolean = (type) => {
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)
}): string {
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((type) => supported(type)) ?? 'audio/mp4'
}

/** A follow-up answer that code can apply. Anything else still goes through recognition. */
export function draftFollowUp(
  utterance: string,
  items: CaptureItem[],
  question: string | null,
  memory?: PortionMemory | null,
  savedMeals: SavedBowl[] = [],
  today = '2026-12-14',
): { items: CaptureItem[]; note: string; handled: boolean } {
  const corrected = applyCorrection(utterance, items, memory, today, savedMeals)
  if (!corrected.resolved && !corrected.note) return { items, note: '', handled: false }
  if (corrected.resolved && corrected.note && !/clearer quantity or name/.test(corrected.note)) return { ...corrected, handled: true }
  const raw = utterance.trim().toLowerCase()
  if (!raw) return { items, note: '', handled: false }
  let next = items.slice()
  let changed = false
  if (question && /toast|bread/i.test(question)) {
    if (/\bwheat\b/.test(raw)) {
      next = next.map((item) => /toast|bread/i.test(item.name) ? { ...item, name: item.name.replace(/white/i, 'wheat').includes('wheat') ? item.name.replace(/white/i, 'wheat') : `wheat ${item.name}` } : item)
      changed = true
    } else if (/\bwhite\b/.test(raw)) {
      next = next.map((item) => /toast|bread/i.test(item.name) ? { ...item, name: /wheat/i.test(item.name) ? item.name.replace(/wheat/i, 'white') : `white ${item.name}` } : item)
      changed = true
    }
  }
  if (/butter/.test(raw) && !/peanut/.test(raw)) {
    const spoon = /\b(tsp|teaspoon)\b/.test(raw)
    const amount = Number(/(\d+(?:\.\d+)?)/.exec(raw)?.[1] ?? 1)
    const added = resolveCaptureItem({
      recordType: 'food', name: 'butter', basis: 'estimate', confidence: 0.8,
      quantity: amount, unit: spoon ? 'tsp' : 'tbsp', portionLocked: true,
    })
    next = [...next.filter((item) => !/^butter$/i.test(item.name)), added]
    changed = true
  }
  if (!changed) return { items, note: '', handled: false }
  return { items: next, note: 'Updated this draft.', handled: true }
}

function namedMeal(note: string): MealType | undefined {
  if (/\bbreakfast\b/i.test(note)) return 'breakfast'
  if (/\blunch\b/i.test(note)) return 'lunch'
  if (/\bdinner\b/i.test(note)) return 'dinner'
  if (/\bsnack\b/i.test(note)) return 'snack'
  return undefined
}

function noteNamesDay(note: string): boolean {
  return /\b(yesterday|tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(note)
}

function noteMentions(note: string, name: string): boolean {
  const text = note.toLowerCase()
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2)
  return words.some((word) => {
    const stem = word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word
    return text.includes(word) || (stem.length > 2 && new RegExp(`\\b${stem}s?\\b`).test(text))
  })
}

function sameUnit(left: string, right: string): boolean {
  const canon = (unit: string) => {
    const text = unit.toLowerCase().replace(/s$/, '')
    if (text === 'tablespoon') return 'tbsp'
    if (text === 'teaspoon') return 'tsp'
    if (text === 'gram') return 'g'
    if (text === 'ounce') return 'oz'
    return text
  }
  return canon(left) === canon(right)
}

/** The model's count, expressed in the unit already on the draft. */
function quantityInUnit(quantity: number, from: string, to: string, name: string): number | null {
  if (sameUnit(from, to)) return quantity
  const food = matchGeneric(name)
  if (!food) return null
  const grams = gramsFor(food, quantity, from)
  const one = gramsFor(food, 1, to)
  if (!(one > 0)) return null
  return Math.round((grams / one) * 100) / 100
}

function keepSchedule(existing: CaptureItem, incoming: CaptureItem, note: string): Pick<CaptureItem, 'meal' | 'date'> {
  const meal = namedMeal(note) ?? existing.meal
  const date = noteNamesDay(note) && incoming.date ? incoming.date : existing.date
  return { meal, date }
}

/** New recognition is merged into the open draft. A correction keeps the draft's unit, match, and meal. */
export function mergeRecognized(current: CaptureItem[], incoming: CaptureItem[], note = ''): CaptureItem[] {
  const scoped = note.trim().length > 0 && current.some((item) => noteMentions(note, item.name))
  const draftMeal = namedMeal(note) ?? current.find((item) => item.meal)?.meal
  const draftDate = current.find((item) => item.date)?.date
  const next = current.slice()
  for (const item of incoming) {
    const index = next.findIndex((row) => {
      const left = row.name.toLowerCase()
      const right = item.name.toLowerCase()
      return left === right || left.includes(right) || right.includes(left)
    })
    if (index >= 0) {
      const existing = next[index]
      if (!existing) continue
      if (scoped && !noteMentions(note, existing.name)) {
        if (namedMeal(note)) next[index] = { ...existing, meal: namedMeal(note) }
        continue
      }
      if (scoped && item.quantity && item.quantity > 0) {
        const from = item.unit || existing.unit || 'each'
        const to = existing.unit || from
        const quantity = quantityInUnit(item.quantity, from, to, existing.name)
        if (quantity == null) continue
        next[index] = { ...applyPortion(existing, quantity), name: existing.name, ...keepSchedule(existing, item, note) }
        continue
      }
      next[index] = { ...existing, ...item, ...keepSchedule(existing, item, note) }
      continue
    }
    if (scoped && !noteMentions(note, item.name)) continue
    const stated = Boolean(item.quantity && item.quantity > 0 && item.unit)
    const added = item.recordType === 'food' || item.recordType === 'drink'
      ? resolveCaptureItem({
        ...item,
        portionLocked: stated || item.portionLocked,
        sizeClass: stated ? undefined : item.sizeClass,
        plateFraction: stated ? undefined : item.plateFraction,
        visibleCount: stated ? undefined : item.visibleCount,
        meal: draftMeal ?? item.meal,
        date: draftDate ?? item.date,
      })
      : { ...item, meal: draftMeal ?? item.meal, date: draftDate ?? item.date }
    next.push(added)
  }
  return next
}

export function speakEnabled(): boolean {
  try { return localStorage.getItem(SPEAK_KEY) === '1' } catch { return false }
}

export function setSpeakEnabled(on: boolean): void {
  localStorage.setItem(SPEAK_KEY, on ? '1' : '0')
}

/** Browser speech only. Off unless the person turned it on. No paid voice service. */
export function speakIfEnabled(text: string): void {
  if (!text || !speakEnabled()) return
  const host = typeof window === 'undefined' ? undefined : window.speechSynthesis
  if (!host) return
  host.cancel()
  host.speak(new SpeechSynthesisUtterance(text))
}
