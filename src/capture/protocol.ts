/** Shared capture contract. The Worker and the app both use this. No provider keys live here. */

export const CAPTURE_FORMAT = 'rally-capture'
export const MONTHLY_CAP_USD = 10
/** Default multimodal model for photos, text, and voice transcription. Override on the worker with GEMINI_MODEL. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
/** Voice audio uses the capture model so the two cannot point at different generations. Audio input tokens use this model's input price. */
export const TRANSCRIBE_MODEL = DEFAULT_GEMINI_MODEL

export type CaptureBasis = 'estimate' | 'extracted'
/** What a photo shows, relative to a usual piece or scoop of that food. Not a household serving. */
export type PortionSizeClass = 'crumb' | 'bite' | 'small' | 'medium' | 'large' | 'heap'
export type CaptureRecordType = 'food' | 'drink' | 'workout' | 'steps' | 'sleep' | 'weight' | 'measurement'

export interface CaptureItem {
  recordType: CaptureRecordType
  name: string
  date?: string
  meal?: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  calories?: number
  caloriesLow?: number
  caloriesHigh?: number
  protein?: number
  carbs?: number
  fat?: number
  portion?: string
  quantity?: number
  /** Recognition fields. The model may describe a portion. It does not own the calorie total. */
  brand?: string
  form?: string
  unit?: string
  qtyLow?: number
  qtyHigh?: number
  /** Photo only. How many separate pieces are visible. 1 for a pile or scoop. */
  visibleCount?: number
  /** Photo only. Size of one piece or scoop, compared with a usual one. */
  sizeClass?: PortionSizeClass
  /** Photo only. About how much of the plate this food covers, from 0.05 to 0.9. */
  plateFraction?: number
  visibility?: 'visible' | 'hidden_possible'
  questions?: string
  nutritionSource?: 'label' | 'saved' | 'restaurant' | 'brand' | 'usda' | 'estimate'
  confirmedLabel?: boolean
  portionLocked?: boolean
  perCalories?: number
  perProtein?: number
  perCarbs?: number
  perFat?: number
  externalId?: string
  needsInfo?: boolean
  basis: CaptureBasis
  confidence: number
  drinkKind?: 'soda' | 'soda-zero' | 'water' | 'other'
  amountMl?: number
  workoutType?: 'walk' | 'run' | 'gym' | 'bike' | 'hike' | 'swim' | 'sport' | 'home' | 'yoga' | 'other'
  minutes?: number
  /** Miles, when the screenshot prints a distance. */
  distanceMi?: number
  /** Active calories printed for a workout. Not the food calorie fields. */
  activeCalories?: number
  steps?: number
  /** True when the number is a daily total, not a single bout. Save must replace, not add. */
  stepsAreDailyTotal?: boolean
  weightLb?: number
  weightKg?: number
  bodyFatPct?: number
  muscleLb?: number
  waterPct?: number
  boneLb?: number
  visceralFat?: number
  bmi?: number
  waistIn?: number
  bedtime?: string
  notes?: string
}

export interface CaptureResult {
  format: typeof CAPTURE_FORMAT
  kind: 'food' | 'drink' | 'label' | 'workout' | 'steps' | 'sleep' | 'body' | 'multiple' | 'unknown'
  confidence: number
  question?: string
  items: CaptureItem[]
}

const RECORD_TYPES = new Set(['food', 'drink', 'workout', 'steps', 'sleep', 'weight', 'measurement'])
const KINDS = new Set(['food', 'drink', 'label', 'workout', 'steps', 'sleep', 'body', 'multiple', 'unknown'])

export function validateCapture(input: unknown): { ok: true; value: CaptureResult } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'The model did not return an object.' }
  const raw = input as Record<string, unknown>
  if (raw.format !== CAPTURE_FORMAT) return { ok: false, error: 'Unexpected capture format.' }
  if (typeof raw.kind !== 'string' || !KINDS.has(raw.kind)) return { ok: false, error: 'Unknown capture kind.' }
  if (typeof raw.confidence !== 'number' || raw.confidence < 0 || raw.confidence > 1) return { ok: false, error: 'Confidence must be between 0 and 1.' }
  if (raw.question != null && typeof raw.question !== 'string') return { ok: false, error: 'Question must be text.' }
  if (!Array.isArray(raw.items)) return { ok: false, error: 'Items must be a list.' }
  const items: CaptureItem[] = []
  for (const item of raw.items) {
    const checked = validateItem(item)
    if (typeof checked === 'string') return { ok: false, error: checked }
    items.push(checked)
  }
  if (raw.kind === 'unknown' && items.length > 0) return { ok: false, error: 'An unknown capture cannot include records.' }
  return { ok: true, value: { format: CAPTURE_FORMAT, kind: raw.kind as CaptureResult['kind'], confidence: raw.confidence, question: raw.question as string | undefined, items } }
}

/** A printed label or a calorie drink needs numbers. A photo estimate does not: code fills those from a database. */
export function calorieGaps(result: CaptureResult): string[] {
  const gaps: string[] = []
  result.items.forEach((item, index) => {
    const zeroCalorieDrink = item.recordType === 'drink' && (item.drinkKind === 'water' || item.drinkKind === 'soda-zero')
    const estimateFood = item.recordType === 'food' && item.basis === 'estimate'
    const needsCalories = !estimateFood && (item.recordType === 'food' || (item.recordType === 'drink' && !zeroCalorieDrink))
    if (!needsCalories || (typeof item.calories === 'number' && Number.isFinite(item.calories))) return
    const fields = ['calories']
    if (item.recordType === 'food') {
      for (const key of ['protein', 'carbs', 'fat'] as const) {
        if (typeof item[key] !== 'number') fields.push(key)
      }
    }
    gaps.push(`Item ${index + 1} "${item.name}" is missing ${fields.join(', ')}. Every food needs numeric calories, protein, carbs, and fat.`)
  })
  return gaps
}

function validateItem(input: unknown): CaptureItem | string {
  if (!input || typeof input !== 'object') return 'Each item must be an object.'
  const item = input as Record<string, unknown>
  if (typeof item.recordType !== 'string' || !RECORD_TYPES.has(item.recordType)) return 'Item record type is not supported.'
  if (typeof item.name !== 'string' || !item.name.trim()) return 'Each item needs a name.'
  if (item.basis !== 'estimate' && item.basis !== 'extracted') return 'Each item must be an estimate or an extraction.'
  if (typeof item.confidence !== 'number' || item.confidence < 0 || item.confidence > 1) return 'Item confidence is invalid.'
  if (item.visibility != null && item.visibility !== 'visible' && item.visibility !== 'hidden_possible') return 'Visibility must be visible or hidden_possible.'
  if (item.questions != null && typeof item.questions !== 'string') return 'Questions must be text.'
  if (item.sizeClass != null && !['crumb', 'bite', 'small', 'medium', 'large', 'heap'].includes(String(item.sizeClass))) return 'Size class is not supported.'
  if (item.plateFraction != null && (typeof item.plateFraction !== 'number' || item.plateFraction < 0 || item.plateFraction > 1)) return 'Plate fraction must be between 0 and 1.'
  if (item.visibleCount != null && (typeof item.visibleCount !== 'number' || item.visibleCount < 0)) return 'Visible count must be a positive number.'
  for (const key of ['calories', 'protein', 'carbs', 'fat', 'quantity', 'qtyLow', 'qtyHigh', 'perCalories', 'perProtein', 'perCarbs', 'perFat', 'amountMl', 'minutes', 'distanceMi', 'activeCalories', 'steps', 'weightLb', 'weightKg', 'bodyFatPct', 'muscleLb', 'waterPct', 'boneLb', 'visceralFat', 'bmi', 'waistIn'] as const) {
    if (item[key] != null && (typeof item[key] !== 'number' || !Number.isFinite(item[key] as number) || (item[key] as number) < 0)) {
      return `${key} must be a positive number.`
    }
  }
  if (item.stepsAreDailyTotal != null && typeof item.stepsAreDailyTotal !== 'boolean') return 'stepsAreDailyTotal must be true or false.'
  return cleanItem(item as unknown as CaptureItem)
}

const NUMERIC_KEYS = ['calories', 'caloriesLow', 'caloriesHigh', 'protein', 'carbs', 'fat', 'quantity', 'amountMl', 'minutes', 'distanceMi', 'activeCalories', 'steps', 'weightLb', 'weightKg', 'bodyFatPct', 'muscleLb', 'waterPct', 'boneLb', 'visceralFat', 'bmi', 'waistIn'] as const

const USED_NUMBERS: Record<string, readonly string[]> = {
  food: ['calories', 'caloriesLow', 'caloriesHigh', 'protein', 'carbs', 'fat', 'quantity'],
  drink: ['calories', 'caloriesLow', 'caloriesHigh', 'protein', 'carbs', 'fat', 'quantity', 'amountMl'],
  workout: ['minutes', 'distanceMi', 'activeCalories'],
  steps: ['steps'],
  sleep: [],
  weight: ['weightLb', 'weightKg', 'bodyFatPct', 'muscleLb', 'waterPct', 'boneLb', 'visceralFat', 'bmi'],
  measurement: ['bodyFatPct', 'waistIn', 'muscleLb', 'waterPct', 'boneLb', 'visceralFat', 'bmi'],
}

/** Drop a zero weight, and a zero on a field this record type does not use (such as weightLb on food). */
function cleanItem(item: CaptureItem): CaptureItem {
  const next: CaptureItem = { ...item }
  const used = new Set(USED_NUMBERS[item.recordType] ?? [])
  for (const key of NUMERIC_KEYS) {
    const value = next[key]
    if (typeof value !== 'number') continue
    const weightField = key === 'weightLb' || key === 'weightKg'
    const dropZero = key === 'muscleLb' || key === 'waterPct' || key === 'boneLb' || key === 'visceralFat' || key === 'bmi' || key === 'distanceMi' || key === 'activeCalories'
    if (weightField && (value <= 0 || !used.has(key))) delete next[key]
    else if (dropZero && value <= 0) delete next[key]
    else if (!used.has(key) && value <= 0) delete next[key]
  }
  if (next.recordType === 'drink' && (next.drinkKind === 'water' || next.drinkKind === 'soda-zero') && typeof next.calories !== 'number') {
    next.calories = 0
  }
  return next
}

/** Scale macros when the person edits quantity. Estimates stay estimates. */
export function scaleItem(item: CaptureItem, nextQuantity: number): CaptureItem {
  const current = item.quantity && item.quantity > 0 ? item.quantity : 1
  const ratio = nextQuantity / current
  const scale = (value?: number) => (value == null ? undefined : Math.round(value * ratio * 10) / 10)
  return {
    ...item,
    quantity: nextQuantity,
    calories: scale(item.calories),
    caloriesLow: scale(item.caloriesLow),
    caloriesHigh: scale(item.caloriesHigh),
    protein: scale(item.protein),
    carbs: scale(item.carbs),
    fat: scale(item.fat),
  }
}

export function itemFingerprint(item: CaptureItem): string {
  return [item.recordType, item.date ?? '', item.name.trim().toLowerCase(), String(item.calories ?? ''), String(item.steps ?? ''), String(item.weightLb ?? item.weightKg ?? '')].join('|')
}

export function bytesSha256(bytes: Uint8Array): Promise<string> {
  return crypto.subtle.digest('SHA-256', bytes).then((buffer) => {
    return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  })
}

/** USD per token. Unknown models use the highest rate so the cap cannot be under-counted. */
const MODEL_PRICE_PER_MILLION: Record<string, { input: number; output: number }> = {
  // Audio input is the same $0.30 / million as text. A 60s note stays well under the $10 cap.
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'gemini-3.5-flash': { input: 1.50, output: 9 },
  'gemini-2.5-flash': { input: 0.30, output: 2.50 },
}
const FALLBACK_PRICE = MODEL_PRICE_PER_MILLION['gemini-3.5-flash']

export const GEMINI_FLASH_INPUT_USD = 0.30 / 1_000_000
export const GEMINI_FLASH_OUTPUT_USD = 2.50 / 1_000_000

export function estimateCostUsd(inputTokens: number, outputTokens: number, model = DEFAULT_GEMINI_MODEL): number {
  const price = MODEL_PRICE_PER_MILLION[model] ?? FALLBACK_PRICE
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000
}

/** Thinking tokens are billed as output. */
export function billedOutputTokens(candidates: number, thoughts = 0): number {
  return Math.max(0, candidates) + Math.max(0, thoughts)
}

/** Upper bound reserved before the provider answers. Output is capped at maxOutputTokens. */
export const MAX_OUTPUT_TOKENS = 1024

export function maxCaptureCostUsd(inputChars: number, model = DEFAULT_GEMINI_MODEL): number {
  const inputTokens = Math.ceil(Math.max(0, inputChars) / 4) + 800
  return estimateCostUsd(inputTokens, MAX_OUTPUT_TOKENS, model)
}

export function spendAllows(spentUsd: number, nextUsd: number, cap = MONTHLY_CAP_USD): { ok: true } | { ok: false; error: string } {
  if (spentUsd + nextUsd > cap) {
    return { ok: false, error: `Monthly AI cap of $${cap.toFixed(0)} is reached. Manual logging still works.` }
  }
  return { ok: true }
}

/** Replacing a daily step total. Never adds onto the number already stored. */
export function nextStepTotal(existing: number | undefined, incoming: number, isDailyTotal: boolean): number {
  if (isDailyTotal) return Math.max(0, Math.round(incoming))
  return Math.max(0, Math.round((existing ?? 0) + incoming))
}

const encoder = new TextEncoder()

export async function signToken(secret: string, expiresAtMs: number, epoch = 0): Promise<string> {
  const payload = btoa(JSON.stringify({ exp: expiresAtMs, epoch })).replace(/=+$/g, '')
  const signature = await hmac(secret, payload)
  return `${payload}.${signature}`
}

export async function verifyToken(secret: string, token: string, now = Date.now()): Promise<boolean> {
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return false
  const expected = await hmac(secret, payload)
  if (expected !== signature) return false
  try {
    const parsed = JSON.parse(atob(payload)) as { exp?: number }
    return typeof parsed.exp === 'number' && parsed.exp > now
  } catch {
    return false
  }
}

export function tokenEpoch(token: string): number {
  try {
    const payload = token.split('.')[0]
    if (!payload) return 0
    const parsed = JSON.parse(atob(payload)) as { epoch?: number }
    return typeof parsed.epoch === 'number' ? parsed.epoch : 0
  } catch {
    return 0
  }
}

async function hmac(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(payload))
  return btoa(String.fromCharCode(...new Uint8Array(signed))).replace(/=+$/g, '')
}

export async function passphraseMatches(secret: string, passphrase: string, expectedHash: string): Promise<boolean> {
  const hash = await hmac(secret, passphrase)
  return hash === expectedHash
}
