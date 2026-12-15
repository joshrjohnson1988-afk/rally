import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PASSPHRASE_PROMPT, analyzeCapture, compressImage, consentKey, exchangePassphrase } from '../capture/client.ts'
import { draftFollowUp, mergeRecognized, speakIfEnabled, VOICE_ARM, VOICE_COST, VOICE_PENDING, VOICE_START } from '../capture/voice.ts'
import { itemFingerprint } from '../capture/protocol.ts'
import type { CaptureItem, CaptureResult } from '../capture/protocol.ts'
import { basisFromText, captureFlags, confirmHint, confirmLabel, drinkSummary, foodBaseFromTotal, isDuplicateFingerprint, isDuplicateImage, mergeScaleItems, missingCaptureFields, previewFit, reviewCaptureDate, servingSummary, showMealSelector, unrecognizedCaptureMessage } from '../capture/save.ts'
import { formatFriendlyDate, formatShortDate, defaultMealForHour } from '../domain/dates.ts'
import { searchFoods } from '../food/client.ts'
import { editorServingCount, rescaleLoggedQuantity } from '../food/model.ts'
import { applyCorrection, applyDatabaseHit, bowlAddonChoices, choosePortion, confirmBlock, excludedItemCount, itemFlags, macroEnergyShares, materialQuestions, portionChoices, readPortionMemory, resolveCaptureItem, separateVisibleFoods, SOURCE_BADGE, sourceHonesty, suggestPlanMeal } from '../nutrition/engine.ts'
import { ingredientsAsCapture } from '../nutrition/householdPlan.ts'
import { readSavedMeals } from '../nutrition/savedMeals.ts'
import { loggedCalories } from '../domain/food.ts'
import { Icon } from '../components/Icon.tsx'
import { VoiceButton } from '../components/VoiceButton.tsx'
import { Button, Sheet } from '../components/ui.tsx'
import { todayIso } from '../domain/dates.ts'
import type { MealType, MeasurementEntry, SleepEntry, WeightEntry, WorkoutType } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'
import { captureReviewFromDraft, clearOpenDraft, readOpenDrafts, saveOpenDrafts } from '../pwa/drafts.ts'

type Phase = 'landing' | 'consent' | 'analyzing' | 'review' | 'error'
type ReviewItem = CaptureItem & { futureDate?: string; staleDate?: string; assumedToday?: boolean; needsDate?: boolean; fromScreenshot?: boolean; portionFor?: number; perCalories?: number; perProtein?: number; perCarbs?: number; perFat?: number; perLow?: number; perHigh?: number }

interface UndoPayload {
  foods: string[]
  drinks: string[]
  workouts: string[]
  sleeps: { id: string; previous: SleepEntry | null }[]
  steps: { date: string; previous: number | null }[]
  weights: { id: string; previous: WeightEntry | null }[]
  measurements: { id: string; previous: MeasurementEntry | null }[]
}

const UNDO_KEY = 'rally-capture-undo'

function stubPhoto(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 800
  canvas.height = 600
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = '#1a2118'
  ctx.fillRect(0, 0, 800, 600)
  ctx.strokeStyle = '#c6f531'
  ctx.lineWidth = 8
  ctx.strokeRect(48, 48, 704, 504)
  ctx.fillStyle = '#eaff8a'
  ctx.font = '600 42px sans-serif'
  ctx.fillText('Test stub photo', 210, 320)
  return canvas.toDataURL('image/jpeg', 0.85)
}

const STUBS: Record<string, CaptureResult> = import.meta.env.DEV ? {
  food: {
    format: 'rally-capture', kind: 'food', confidence: 0.62,
    items: [{ recordType: 'food', name: 'Scrambled eggs', basis: 'estimate', confidence: 0.62, calories: 280, caloriesLow: 220, caloriesHigh: 340, protein: 18, carbs: 2, fat: 20, portion: 'about 3 eggs', quantity: 1, meal: 'breakfast' }],
  },
  scale: {
    format: 'rally-capture', kind: 'body', confidence: 0.9,
    items: [
      { recordType: 'weight', name: 'Smart scale', basis: 'extracted', confidence: 0.9, weightLb: 158.8, bodyFatPct: 22.4, muscleLb: 120.4, waterPct: 55.1, boneLb: 6.2, visceralFat: 8, bmi: 24.1, date: '2026-12-14' },
    ],
  },
  steps: {
    format: 'rally-capture', kind: 'steps', confidence: 0.9,
    items: [{ recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9, steps: 8420, stepsAreDailyTotal: true, date: '2026-12-14' }],
  },
  workout: {
    format: 'rally-capture', kind: 'workout', confidence: 0.9,
    items: [{ recordType: 'workout', name: 'Outdoor walk', basis: 'extracted', confidence: 0.9, workoutType: 'walk', minutes: 30, distanceMi: 1.6, activeCalories: 140, date: '2026-12-14' }],
  },
  activity: {
    format: 'rally-capture', kind: 'multiple', confidence: 0.9,
    items: [
      { recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9, steps: 8420, stepsAreDailyTotal: true, date: '2026-12-14' },
      { recordType: 'workout', name: 'Outdoor walk', basis: 'extracted', confidence: 0.9, workoutType: 'walk', minutes: 30, distanceMi: 1.6, activeCalories: 140, date: '2026-12-14' },
    ],
  },
  mixed: {
    format: 'rally-capture', kind: 'multiple', confidence: 0.8,
    items: [
      { recordType: 'food', name: 'Apple', basis: 'estimate', confidence: 0.8, calories: 95, protein: 0.5, carbs: 25, fat: 0.3, portion: '1 apple', quantity: 1 },
      { recordType: 'workout', name: 'Outdoor walk', basis: 'extracted', confidence: 0.8, workoutType: 'walk', date: '2026-12-14' },
    ],
  },
  undated: {
    format: 'rally-capture', kind: 'steps', confidence: 0.9,
    items: [{ recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9, steps: 4000, stepsAreDailyTotal: true }],
  },
  'scale-future': {
    format: 'rally-capture', kind: 'body', confidence: 0.9,
    items: [{ recordType: 'weight', name: 'Smart scale', basis: 'extracted', confidence: 0.9, weightLb: 160, bodyFatPct: 22.4, date: '2026-12-20' }],
  },
  'workout-missing': {
    format: 'rally-capture', kind: 'workout', confidence: 0.9,
    items: [{ recordType: 'workout', name: 'Outdoor walk', basis: 'extracted', confidence: 0.9, workoutType: 'walk', date: '2026-12-14' }],
  },
  'old-date': {
    format: 'rally-capture', kind: 'steps', confidence: 0.9,
    items: [{ recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9, steps: 8420, stepsAreDailyTotal: true, date: '2024-12-14' }],
  },
  drink: {
    format: 'rally-capture', kind: 'drink', confidence: 0.9,
    items: [{ recordType: 'drink', name: 'Cola', basis: 'extracted', confidence: 0.9, drinkKind: 'soda', amountMl: 355, calories: 140, quantity: 1, date: '2026-12-14' }],
  },
  unknown: {
    format: 'rally-capture', kind: 'unknown', confidence: 0.2, items: [],
  },
  yogurt: {
    format: 'rally-capture', kind: 'food', confidence: 0.4,
    items: [
      { recordType: 'food', name: 'strawberries', basis: 'estimate', confidence: 0.7, quantity: 1, unit: 'cup', visibility: 'visible' },
      { recordType: 'food', name: 'granola', basis: 'estimate', confidence: 0.6, quantity: 0.25, unit: 'cup', visibility: 'visible' },
      { recordType: 'food', name: 'peanut butter', basis: 'estimate', confidence: 0.6, quantity: 1, unit: 'tbsp', visibility: 'visible' },
      { recordType: 'food', name: 'Greek yogurt', basis: 'estimate', confidence: 0.4, quantity: 2, unit: 'tbsp', visibility: 'hidden_possible', form: 'base', calories: 40, protein: 4 },
    ],
  },
} : {}

export function CaptureScreen() {
  const rally = useRally()
  const data = rally.bundle
  const savedCapture = readOpenDrafts().capture
  const restoredReview = captureReviewFromDraft(savedCapture)
  const [phase, setPhase] = useState<Phase>(restoredReview ? 'review' : 'landing')
  const [error, setError] = useState('')
  const [phrase, setPhrase] = useState('')
  const [result, setResult] = useState<CaptureResult | null>(restoredReview)
  const [items, setItems] = useState<ReviewItem[]>(restoredReview ? restoredReview.items as ReviewItem[] : [])
  const [fixture, setFixture] = useState(false)
  const [fromText, setFromText] = useState(false)
  const [text, setText] = useState(savedCapture?.text ?? '')
  const [barcode, setBarcode] = useState('')
  const [pendingHash, setPendingHash] = useState('')
  const [duplicate, setDuplicate] = useState(false)
  const [undoReady, setUndoReady] = useState(() => sessionStorage.getItem(UNDO_KEY) != null)
  const [preview, setPreview] = useState('')
  const [liveCamera, setLiveCamera] = useState(false)
  const [tool, setTool] = useState<'none' | 'text' | 'barcode'>('none')
  const [expanded, setExpanded] = useState<number | null>(null)
  const [zoom, setZoom] = useState(false)
  const [excluded, setExcluded] = useState<string[]>([])
  const [planDismissed, setPlanDismissed] = useState(false)
  const [voiceCost, setVoiceCost] = useState<number | null>(null)
  const [voiceKick, setVoiceKick] = useState(0)
  const armVoice = useRef(false)
  const [plateConfirmed, setPlateConfirmed] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const pendingAction = useRef<(() => Promise<void>) | null>(null)
  const lastAction = useRef<(() => Promise<void>) | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const skipFoodLookup = useRef(restoredReview != null)
  useEffect(() => {
    if (phase !== 'landing') return
    const costRaw = sessionStorage.getItem(VOICE_COST)
    if (costRaw) {
      sessionStorage.removeItem(VOICE_COST)
      const cost = Number(costRaw)
      if (Number.isFinite(cost)) setVoiceCost(cost)
    }
    if (sessionStorage.getItem(VOICE_ARM) === '1') {
      sessionStorage.removeItem(VOICE_ARM)
      if (!consented) {
        armVoice.current = true
        setPhase('consent')
        return
      }
      sessionStorage.setItem(VOICE_START, '1')
      setVoiceKick((n) => n + 1)
    }
    const pending = sessionStorage.getItem(VOICE_PENDING)
    if (!pending) return
    sessionStorage.removeItem(VOICE_PENDING)
    begin(() => sendText(pending, 'voice'))
  }, [phase])
  useEffect(() => {
    document.documentElement.dataset.capture = phase === 'landing' ? '' : 'active'
    return () => { delete document.documentElement.dataset.capture }
  }, [phase])
  useEffect(() => {
    if (phase === 'review' && result && items.length) saveOpenDrafts({ capture: { phase: 'review', text, items, result } })
    else if (phase === 'landing') clearOpenDraft('capture')
  }, [phase, items, text, result])
  useEffect(() => {
    if (phase !== 'review' || !result) return
    if (skipFoodLookup.current) {
      skipFoodLookup.current = false
      return
    }
    let cancel = false
    const pending = itemsRef.current.filter((item) => item.recordType === 'food' && item.nutritionSource === 'usda')
    void (async () => {
      for (const food of pending.slice(0, 4)) {
        try {
          const payload = await searchFoods(food.name)
          if (!food.brand) continue
          const hit = payload.groups.flatMap((group) => group.items).find((row) => row.brand && food.brand && row.brand.toLowerCase().includes(food.brand.toLowerCase()))
          if (!hit || cancel) continue
          setItems((current) => current.map((item) => item.name === food.name && item.nutritionSource !== 'label' && !item.portionLocked ? { ...item, ...applyDatabaseHit(item, hit) } : item))
        } catch { /* USDA stays when the lookup misses */ }
      }
    })()
    return () => { cancel = true }
  }, [phase, result])
  useEffect(() => {
    if (phase !== 'landing') return
    let stream: MediaStream | undefined
    let stop = false
    void navigator.mediaDevices?.getUserMedia?.({ video: { facingMode: 'environment' } }).then((value) => {
      if (stop) { value.getTracks().forEach((track) => track.stop()); return }
      stream = value
      setLiveCamera(true)
      if (videoRef.current) {
        videoRef.current.srcObject = value
        void videoRef.current.play().catch(() => undefined)
      }
    }).catch(() => setLiveCamera(false))
    return () => { stop = true; stream?.getTracks().forEach((track) => track.stop()) }
  }, [phase])
  const profileId = data?.profile.id ?? ''
  const consented = profileId ? localStorage.getItem(consentKey(profileId)) === 'yes' : false

  function run(action: () => Promise<void>) {
    lastAction.current = action
    setError('')
    setUndoReady(false)
    setPhase('analyzing')
    void action().catch((caught: Error) => {
      setError(caught.message)
      setPhase('error')
    })
  }

  function clearVoiceIntent() {
    armVoice.current = false
    sessionStorage.removeItem(VOICE_START)
    sessionStorage.removeItem(VOICE_ARM)
  }

  function addVoiceCost(cost?: number) {
    if (cost == null || !Number.isFinite(cost)) return
    setVoiceCost((prev) => Math.round(((prev ?? 0) + cost) * 1_000_000) / 1_000_000)
  }

  function begin(action: () => Promise<void>) {
    clearVoiceIntent()
    if (!consented) {
      pendingAction.current = action
      setPhase('consent')
      return
    }
    run(action)
  }

  function agree() {
    localStorage.setItem(consentKey(profileId), 'yes')
    const action = pendingAction.current
    pendingAction.current = null
    const startMic = armVoice.current && !action
    armVoice.current = false
    if (startMic) sessionStorage.setItem(VOICE_START, '1')
    if (action) run(action)
    else setPhase('landing')
  }

  function allowVoice(): boolean {
    if (consented) return true
    armVoice.current = true
    setPhase('consent')
    return false
  }

  async function acceptVoice(value: string) {
    const foodsNow = itemsRef.current.filter((item) => item.recordType === 'food')
    if (phase === 'review' && itemsRef.current.length) {
      const question = materialQuestions(foodsNow)[0] ?? null
      const local = draftFollowUp(value, itemsRef.current, question, readPortionMemory(profileId), data ? readSavedMeals(data.profile.id) : [], todayIso())
      if (local.handled) {
        setItems(local.items)
        speakIfEnabled(local.note)
        return
      }
      const next = await analyzeCapture({ text: value, channel: 'voice' })
      const prepared = next.items.flatMap((item) => separateVisibleFoods(item))
      const merged = mergeRecognized(itemsRef.current, prepared, value)
      setItems(merged)
      speakIfEnabled(materialQuestions(merged.filter((item) => item.recordType === 'food'))[0] ?? '')
      return
    }
    await sendText(value, 'voice')
  }

  async function sendText(value: string, channel: 'text' | 'voice' = 'text') {
    const next = await analyzeCapture({ text: value, channel })
    const adjusted = {
      ...next,
      items: next.items.map((item) => ({ ...item, basis: basisFromText(item, value) })),
    }
    openResult(adjusted, false, '', true)
  }

  async function sendFile(file: File) {
    setPreview(URL.createObjectURL(file))
    const image = await compressImage(file)
    const seen = JSON.parse(localStorage.getItem(`rally-capture-hashes:${profileId}`) || '[]') as string[]
    setPendingHash(image.hash)
    setDuplicate(isDuplicateImage(image.hash, seen))
    const next = await analyzeCapture({ imageBase64: image.base64, mime: 'image/jpeg', channel: 'photo' })
    openResult(next, false, image.hash, false)
  }

  function updateItem(index: number, next: Partial<ReviewItem>) {
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item
      return { ...item, ...next }
    }))
  }

  function openResult(next: CaptureResult, fromFixture: boolean, hash: string, textSource: boolean) {
    const rejected = unrecognizedCaptureMessage(next.kind, next.items.length, textSource)
    if (rejected) {
      setResult(null)
      setItems([])
      setFixture(fromFixture)
      setError(rejected)
      setPhase('error')
      return
    }
    const today = todayIso()
    const mealNow = defaultMealForHour(new Date().getHours(), new Date().getMinutes())
    const memory = readPortionMemory(profileId)
    setResult(next)
    setExcluded([])
    setPlanDismissed(false)
    setPlateConfirmed(false)
    setItems(next.items.flatMap((item) => separateVisibleFoods(item)).map((item) => {
      const reviewed = reviewCaptureDate(item, today, textSource)
      const meal = item.meal ?? (item.recordType === 'food' || item.recordType === 'drink' ? mealNow : undefined)
      const prepared = item.recordType === 'food' || item.recordType === 'drink' ? resolveCaptureItem(item, memory, meal) : item
      const quantity = prepared.quantity && prepared.quantity > 0 ? prepared.quantity : 1
      const food = foodBaseFromTotal(prepared)
      return {
        ...prepared,
        meal,
        date: reviewed.date,
        quantity,
        futureDate: reviewed.futureDate,
        staleDate: reviewed.staleDate,
        assumedToday: reviewed.assumedToday,
        needsDate: reviewed.needsDate,
        fromScreenshot: reviewed.fromScreenshot,
        portionFor: food.portionFor,
        perCalories: prepared.perCalories ?? food.perCalories,
        perProtein: prepared.perProtein ?? food.perProtein,
        perCarbs: prepared.perCarbs ?? food.perCarbs,
        perFat: prepared.perFat ?? food.perFat,
        perLow: food.perLow,
        perHigh: food.perHigh,
      }
    }))
    setFixture(fromFixture)
    setFromText(textSource)
    setPendingHash(hash)
    setPhase('review')
  }

  async function confirm() {
    if (!result || !data || result.kind === 'unknown') return
    const saving = items.filter((item) => missingCaptureFields(item).length === 0 && !item.needsDate && !item.futureDate && !item.staleDate)
    if (!saving.length || items.some((item) => item.futureDate || item.staleDate || item.needsDate)) return
    if (confirmBlock(items, plateConfirmed).message) return
    const undo: UndoPayload = { foods: [], drinks: [], workouts: [], sleeps: [], steps: [], weights: [], measurements: [] }
    const sourceOf = (basis: CaptureItem['basis']) => basis === 'extracted' ? 'ai-extracted' as const : 'ai-estimate' as const
    const { scales, others } = mergeScaleItems(saving, data.profile.units)
    for (const scale of scales) {
      const date = scale.date ?? rally.viewDate
      const existingWeight = data.weights.find((entry) => entry.date === date && entry.weightKg > 0) ?? null
      const existingMeasure = data.measurements.find((entry) => entry.date === date) ?? null
      const weightId = existingWeight?.id ?? crypto.randomUUID()
      const measurementId = existingMeasure?.id ?? crypto.randomUUID()
      if (scale.weight != null || scale.bodyFatPct != null) undo.weights.push({ id: weightId, previous: existingWeight })
      if (scale.waistIn != null) undo.measurements.push({ id: measurementId, previous: existingMeasure })
      const when = atLocalNoon(date)
      await rally.saveBodyCheckIn({
        date,
        weight: excluded.includes('weight') ? undefined : scale.weight,
        bodyFatPct: excluded.includes('bodyFat') ? undefined : scale.bodyFatPct,
        muscle: excluded.includes('muscle') ? undefined : scale.muscle,
        waterPct: excluded.includes('water') ? undefined : scale.waterPct,
        bone: excluded.includes('bone') ? undefined : scale.bone,
        visceralFat: excluded.includes('visceral') ? undefined : scale.visceralFat,
        bmi: excluded.includes('bmi') ? undefined : scale.bmi,
        waist: excluded.includes('waist') ? undefined : scale.waistIn,
        note: scale.note,
        source: scale.source,
        occurredAt: when,
        weightId,
        measurementId,
      })
    }
    for (const item of others) {
      const id = crypto.randomUUID()
      const source = item.nutritionSource === 'usda' ? 'usda' as const : item.nutritionSource === 'brand' || item.nutritionSource === 'restaurant' ? 'fatsecret' as const : item.nutritionSource === 'saved' ? 'manual' as const : sourceOf(item.basis)
      const date = item.date
      if (item.recordType === 'food') {
        await rally.addFood({ id, name: item.name, calories: item.calories ?? 0, protein: item.protein, carbs: item.carbs, fat: item.fat, quantity: item.quantity, servingLabel: item.portion || (item.unit ? `${item.quantity ?? 1} ${item.unit}` : undefined), meal: (item.meal ?? 'snack') as MealType, date, occurredAt: atLocalNoon(date), source, externalId: item.externalId })
        undo.foods.push(id)
      } else if (item.recordType === 'drink') {
        await rally.addDrink(item.drinkKind ?? 'other', { id, name: item.name, calories: item.calories, amountMl: item.amountMl, protein: item.protein, carbs: item.carbs, fat: item.fat, date, occurredAt: atLocalNoon(date), source: sourceOf(item.basis) })
        undo.drinks.push(id)
      } else if (item.recordType === 'workout') {
        await rally.addWorkout({ id, type: (item.workoutType ?? 'other') as WorkoutType, minutes: item.minutes ?? 0, caloriesBurned: item.activeCalories, distanceMi: item.distanceMi, note: item.notes, date, occurredAt: atLocalNoon(date), source: sourceOf(item.basis) })
        undo.workouts.push(id)
      } else if (item.recordType === 'steps' && item.steps != null) {
        const stepDate = date ?? rally.viewDate
        const previous = data.steps.find((entry) => entry.date === stepDate)?.steps ?? null
        await rally.setSteps(item.steps, { date: stepDate, occurredAt: atLocalNoon(stepDate), source: sourceOf(item.basis) })
        undo.steps.push({ date: stepDate, previous })
      } else if (item.recordType === 'sleep' && item.bedtime) {
        const sleepDate = date ?? rally.viewDate
        const previous = data.sleep.find((entry) => entry.date === sleepDate) ?? null
        const sleepId = previous?.id ?? id
        await rally.saveSleep({ id: sleepId, date: sleepDate, bedtime: item.bedtime, occurredAt: atLocalNoon(sleepDate) })
        undo.sleeps.push({ id: sleepId, previous })
      }
      const prints = JSON.parse(localStorage.getItem(`rally-capture-prints:${profileId}`) || '[]') as string[]
      const print = itemFingerprint(item)
      if (!isDuplicateFingerprint(print, prints)) prints.push(print)
      localStorage.setItem(`rally-capture-prints:${profileId}`, JSON.stringify(prints))
    }
    if (pendingHash) {
      const hashes = JSON.parse(localStorage.getItem(`rally-capture-hashes:${profileId}`) || '[]') as string[]
      if (!isDuplicateImage(pendingHash, hashes)) hashes.push(pendingHash)
      localStorage.setItem(`rally-capture-hashes:${profileId}`, JSON.stringify(hashes))
    }
    sessionStorage.setItem(UNDO_KEY, JSON.stringify(undo))
    setUndoReady(true)
    setPreview('')
    setZoom(false)
    if (fromText) {
      setText('')
      setTool('none')
    }
    setPhase('landing')
    setResult(null)
    setItems([])
  }

  async function undo() {
    const raw = sessionStorage.getItem(UNDO_KEY)
    if (!raw) return
    const payload = JSON.parse(raw) as UndoPayload
    for (const id of payload.foods) await rally.removeFood(id)
    for (const id of payload.drinks) await rally.removeDrink(id)
    for (const id of payload.workouts) await rally.removeWorkout(id)
    for (const sleep of payload.sleeps) await rally.restoreSleep(sleep.id, sleep.previous)
    for (const step of payload.steps) await rally.restoreSteps(step.date, step.previous)
    for (const weight of payload.weights) await rally.restoreWeight(weight.id, weight.previous)
    for (const measure of payload.measurements) await rally.restoreMeasurement(measure.id, measure.previous)
    sessionStorage.removeItem(UNDO_KEY)
    setUndoReady(false)
  }

  if (!data) return null

  if (phase === 'consent') {
    return (
      <main className="page">
        <h1>Send this capture?</h1>
        <p data-testid="consent-copy">A photo, note, or voice recording goes to your capture worker, then to Google Gemini, so it can suggest records. Voice audio is sent to Rally’s server for transcription by Google Gemini. It is not stored, and it is discarded after transcription. The worker is not supposed to store the image. Nothing is written on this phone until you confirm.</p>
        <Button testId="consent-agree" onClick={agree}>I agree for this profile</Button>
        <Button tone="ghost" onClick={() => { clearVoiceIntent(); pendingAction.current = null; setPhase('landing') }}>Not now</Button>
      </main>
    )
  }

  if (phase === 'analyzing') {
    return (
      <main className="page capture-page" data-testid="capture-analyzing">
        <h1>Reading it</h1>
        {fixture ? <p className="pill" data-testid="fixture-label">Test fixture, not a live model</p> : null}
        <div className="finder is-reading">
          {preview ? <img src={preview} alt="Capture being read" /> : <div className="finder-fallback"><Icon name="camera" size={36} /></div>}
          <div className="finder-frame" />
          <div className="scanline" aria-hidden="true" />
        </div>
        <p className="muted">Nothing is saved yet.</p>
        <Button tone="ghost" onClick={() => setPhase('landing')}>Cancel</Button>
      </main>
    )
  }

  if (phase === 'error') {
    const unrecognized = error.startsWith("Couldn't find food, a scale, or a workout")
    return (
      <main className="page" data-testid="capture-error">
        <h1>Capture didn’t finish</h1>
        {preview ? <img className="confirm-photo" src={preview} alt="The photo is still here" /> : null}
        {fixture ? <p className="pill" data-testid="fixture-label">Test fixture, not a live model</p> : null}
        <p className="error">{error}</p>
        {error === PASSPHRASE_PROMPT || /passphrase was not accepted/i.test(error) ? (
          <form className="stack" onSubmit={(event) => {
            event.preventDefault()
            const value = phrase
            setPhrase('')
            void exchangePassphrase(value).then(() => {
              const action = lastAction.current
              if (action) run(action)
              else setPhase('landing')
            }).catch((caught: Error) => setError(caught.message))
          }}>
            <label className="field">Household passphrase
              <input type="password" autoComplete="current-password" data-testid="capture-passphrase" value={phrase} onChange={(event) => setPhrase(event.target.value)} />
            </label>
            <Button type="submit" testId="capture-connect">Continue</Button>
          </form>
        ) : unrecognized ? (
          <>
            <Button testId="capture-retry" onClick={() => { const action = lastAction.current; if (action) run(action); else setPhase('landing') }}>Retry</Button>
            <Button tone="ghost" testId="capture-another" onClick={() => { setPreview(''); setZoom(false); setResult(null); setItems([]); setError(''); setPhase('landing') }}>Try another</Button>
            <Link className="text-link" to="/eat" data-testid="capture-manual">Log manually</Link>
          </>
        ) : (
          <>
            <Button testId="capture-retry" onClick={() => setPhase('landing')}>Try again</Button>
            <Link className="text-link" to="/eat">Log it yourself</Link>
          </>
        )}
      </main>
    )
  }

  if (phase === 'review' && result) {
    const unknown = result.kind === 'unknown' || items.length === 0
    const ready = items.filter((item) => missingCaptureFields(item).length === 0 && !item.needsDate && !item.futureDate && !item.staleDate)
    const foods = items.filter((item) => item.recordType === 'food')
    const total = loggedCalories(foods)
    const protein = foods.reduce((sum, item) => sum + (item.protein ?? 0), 0)
    const carbs = foods.reduce((sum, item) => sum + (item.carbs ?? 0), 0)
    const fat = foods.reduce((sum, item) => sum + (item.fat ?? 0), 0)
    const sharedDate = items.find((item) => item.date)?.date ?? ''
    const showMeal = showMealSelector(items)
    const future = items.find((item) => item.futureDate)
    const stale = items.find((item) => item.staleDate)
    const dateBlocked = items.some((item) => item.futureDate || item.staleDate || item.needsDate)
    const block = confirmBlock(items, plateConfirmed)
    const hint = confirmHint(items)
    const sheet = expanded == null ? undefined : items[expanded]
    const stepItem = items.find((item) => item.recordType === 'steps')
    const loggedSteps = stepItem?.date ? data.steps.find((entry) => entry.date === stepItem.date)?.steps : undefined
    return (
      <main className="page" data-testid="capture-review">
        <h1>Check before saving</h1>
        {fixture ? <p className="pill" data-testid="fixture-label">Test fixture, not a live model</p> : null}
        {preview ? <button type="button" className="preview-hit" onClick={() => setZoom(true)}><img className={previewFit(items) === 'cover' ? 'confirm-photo' : 'confirm-photo is-shot'} src={preview} alt="What you captured. Tap to view it full size." /></button> : null}
        {zoom && preview ? <button type="button" className="lightbox" onClick={() => setZoom(false)}><img src={preview} alt="Full size capture" /></button> : null}
        {foods.length ? (
          <section className="hero-card" data-testid="food-summary">
            <p className="kicker">{foods.every((item) => item.nutritionSource && item.nutritionSource !== 'estimate') ? 'From the food database' : 'Estimate'}</p>
            <p className="hero-number"><strong>{total.toLocaleString()}</strong> <span className="kcal">kcal</span></p>
            <div className="capture-macros">
              <Macro label="Protein" grams={protein} max={Math.max(protein, carbs, fat, 1)} tone="pro" />
              <Macro label="Carbs" grams={carbs} max={Math.max(protein, carbs, fat, 1)} tone="carb" />
              <Macro label="Fat" grams={fat} max={Math.max(protein, carbs, fat, 1)} tone="fat" />
            </div>
            <p className="muted" data-testid="macro-shares">{macroEnergyShares(protein, carbs, fat).protein}% protein · {macroEnergyShares(protein, carbs, fat).carbs}% carbs · {macroEnergyShares(protein, carbs, fat).fat}% fat</p>
            {excludedItemCount(foods) ? <p data-testid="excludes-items">Total excludes {excludedItemCount(foods)} items</p> : null}
            {foods.some((item) => item.caloriesLow != null && item.caloriesHigh != null) ? <p className="muted">About {Math.round(foods.reduce((sum, item) => sum + (item.caloriesLow ?? item.calories ?? 0), 0))}–{Math.round(foods.reduce((sum, item) => sum + (item.caloriesHigh ?? item.calories ?? 0), 0))} kcal</p> : null}
            {captureFlags(items).map((flag) => <p key={flag} className="error" data-testid="capture-flag">{flag}</p>)}
            {materialQuestions(foods).map((question) => <p key={question} data-testid="food-question">{question}</p>)}
            {materialQuestions(foods)[0] ? (
              <form className="stack" onSubmit={(event) => {
                event.preventDefault()
                const field = event.currentTarget.elements.namedItem('followup')
                const value = field instanceof HTMLInputElement ? field.value.trim() : ''
                if (!value) return
                if (field instanceof HTMLInputElement) field.value = ''
                void acceptVoice(value)
              }}>
                <label className="field">Answer
                  <input name="followup" data-testid="voice-followup" placeholder="Wheat, and a teaspoon of butter" />
                </label>
                <Button type="submit">Apply</Button>
              </form>
            ) : null}
            <VoiceButton showCost={false} autoStart={false} onText={(text, cost) => { addVoiceCost(cost); void acceptVoice(text).catch((caught: Error) => setError(caught.message)) }} />
            {bowlAddonChoices(foods) ? (
              <div className="portion-chips" data-testid="bowl-addons">
                {bowlAddonChoices(foods)?.map((choice) => (
                  <button key={choice.label} type="button" onClick={() => {
                    const without = items.filter((item) => !/peanut butter|nut butter|honey/i.test(item.name))
                    if (!choice.name) { setItems(without); return }
                    const added = resolveCaptureItem({ recordType: 'food', name: choice.name, basis: 'estimate', confidence: 0.8, quantity: choice.quantity, unit: choice.unit, portionLocked: true, meal: foods[0]?.meal })
                    setItems([...without, added])
                  }}>{choice.label}</button>
                ))}
              </div>
            ) : null}
            <label className="field">Change this meal
              <input data-testid="food-correction" placeholder="Actually I had four eggs" onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                const value = event.currentTarget.value
                const corrected = applyCorrection(value, items, readPortionMemory(profileId), todayIso())
                event.currentTarget.value = ''
                if (!corrected.resolved) {
                  void acceptVoice(value)
                  return
                }
                setItems(corrected.items.map((item) => ({ ...item })))
              }} />
            </label>
            <Button tone="ghost" onClick={() => setItems([...items, { recordType: 'food', name: 'Food', basis: 'estimate', confidence: 0.5, quantity: 1, meal: 'snack', date: sharedDate || todayIso(), assumedToday: !sharedDate }])}>Add food</Button>
          </section>
        ) : null}
        {duplicate ? <p className="error">This image matches one you already sent. Save only if it is a new log.</p> : null}
        {result.question ? <p>{result.question}</p> : null}
        {(() => {
          const todayPlan = data.mealPlans.find((plan) => plan.profileId === data.profile.id && plan.days.some((day) => day.date === (sharedDate || todayIso())))
          const meals = todayPlan?.days.find((day) => day.date === (sharedDate || todayIso()))?.meals ?? []
          const planned = planDismissed ? null : suggestPlanMeal(foods, meals, foods.find((item) => item.meal)?.meal ?? defaultMealForHour(new Date().getHours(), new Date().getMinutes()))
          const meal = meals.find((item) => item.name === planned?.name)
          if (!meal) return null
          return (
            <div data-testid="plan-suggestion">
              <p>This looks like {meal.name}. It includes {meal.ingredients.join(', ')}. Nothing is logged until you save this draft.</p>
              <div className="pair">
                <Button testId="plan-confirm" onClick={() => { setPlanDismissed(true); setItems(ingredientsAsCapture(meal).map((item) => ({ ...item, date: sharedDate || todayIso(), meal: meal.slot }))) }}>Confirm</Button>
                <Button tone="soft" testId="plan-adjust" onClick={() => { setPlanDismissed(true); setItems(ingredientsAsCapture(meal).map((item) => ({ ...item, date: sharedDate || todayIso(), meal: meal.slot }))) }}>Adjust</Button>
                <Button tone="ghost" testId="plan-dismiss" onClick={() => setPlanDismissed(true)}>Not this</Button>
              </div>
            </div>
          )
        })()}
        <div className="pair">
          {showMeal ? (
            <label className="field">Meal
              <select value={items.find((item) => item.meal)?.meal ?? 'snack'} onChange={(event) => setItems(items.map((item) => item.recordType === 'food' || item.recordType === 'drink' ? { ...item, meal: event.target.value as MealType } : item))}>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </select>
            </label>
          ) : null}
          <label className="field">Date
            <input type="date" data-testid="capture-date" value={sharedDate} onChange={(event) => setItems(items.map((item) => ({ ...item, date: event.target.value, assumedToday: false, fromScreenshot: false, needsDate: false, staleDate: undefined, futureDate: undefined })))} />
          </label>
        </div>
        <div className="date-flags">
          {items.some((item) => item.fromScreenshot) ? <span className="pill" data-testid="from-screenshot">From screenshot</span> : null}
          {items.some((item) => item.assumedToday) ? <span className="pill" data-testid="assumed-today">Assumed today</span> : null}
        </div>
        {items.some((item) => item.needsDate) ? <p className="error" data-testid="confirm-date">This screenshot has no date. Confirm the date before this record is saved.</p> : null}
        {future ? (
          <div className="date-choice" data-testid="future-date">
            <p>This date is {formatFriendlyDate(future.futureDate ?? '')}, which is in the future.</p>
            <div className="pair">
              <Button onClick={() => setItems(items.map((item) => ({ ...item, futureDate: undefined, staleDate: undefined })))}>Keep {formatFriendlyDate(future.futureDate ?? '')}</Button>
              <Button tone="soft" onClick={() => { const today = todayIso(); setItems(items.map((item) => ({ ...item, date: today, futureDate: undefined, staleDate: undefined, assumedToday: true, fromScreenshot: false, needsDate: false }))) }}>Use today</Button>
            </div>
          </div>
        ) : null}
        {stale ? (
          <div className="date-choice" data-testid="stale-date">
            <p>This is from {formatFriendlyDate(stale.staleDate ?? '')}.</p>
            <div className="pair">
              <Button onClick={() => setItems(items.map((item) => ({ ...item, futureDate: undefined, staleDate: undefined })))}>Keep {formatFriendlyDate(stale.staleDate ?? '')}</Button>
              <Button tone="soft" onClick={() => { const today = todayIso(); setItems(items.map((item) => ({ ...item, date: today, futureDate: undefined, staleDate: undefined, assumedToday: true, fromScreenshot: false, needsDate: false }))) }}>Use today</Button>
            </div>
          </div>
        ) : null}
        {items.some((item) => item.recordType === 'weight' || item.recordType === 'measurement') ? (
          <ScaleGrid items={items} units={data.profile.units} weights={data.weights} excluded={excluded} onExclude={(key) => setExcluded(excluded.includes(key) ? excluded.filter((item) => item !== key) : [...excluded, key])} onEdit={updateItem} />
        ) : null}
        {items.map((item, index) => item.recordType === 'weight' || item.recordType === 'measurement' ? null : (
          <article key={`${item.recordType}-${index}`} className="hero-card" data-testid={`capture-item-${item.recordType}`}>
            <button type="button" className="summary-row" onClick={() => setExpanded(expanded === index ? null : index)}>
              <span className="summary-copy"><strong>{item.name}</strong><span className="muted">{item.recordType === 'food' ? servingSummary(item) : item.recordType === 'drink' ? drinkSummary(item) : item.recordType === 'steps' && item.stepsAreDailyTotal ? 'Daily total' : item.recordType === 'workout' ? 'This workout' : (item.portion ?? item.recordType)}{item.recordType === 'food' || item.recordType === 'drink' ? '' : item.minutes != null ? ` · ${item.minutes} min` : ''}{item.distanceMi != null ? ` · ${item.distanceMi} mi` : ''}{item.activeCalories != null ? ` · ${item.activeCalories} cal` : ''}{item.steps != null ? ` · ${item.steps.toLocaleString('en-US')} steps` : ''}</span></span>
              <span>{expanded === index ? 'Hide' : 'Edit'}</span>
            </button>
            {item.recordType === 'drink' ? (
              <div className="stack">
                <span className="pill" data-testid={`source-${item.nutritionSource ?? 'estimate'}`}>{SOURCE_BADGE[item.nutritionSource ?? 'estimate']}</span>
                {sourceHonesty(item.nutritionSource ?? 'estimate') ? <p className="muted">{sourceHonesty(item.nutritionSource ?? 'estimate')}</p> : null}
              </div>
            ) : null}
            {item.recordType === 'food' ? (
              <div className="stack">
                {item.nutritionSource ? <span className="pill" data-testid={`source-${item.nutritionSource}`}>{SOURCE_BADGE[item.nutritionSource]}</span> : null}
                {sourceHonesty(item.nutritionSource, Boolean(item.brand && /mcdonald|chipotle|whataburger|wendy|burger king|taco bell|starbucks/i.test(item.brand))) ? <p className="muted">{sourceHonesty(item.nutritionSource, Boolean(item.brand && /mcdonald|chipotle|whataburger|wendy|burger king|taco bell|starbucks/i.test(item.brand)))}</p> : null}
                {itemFlags(item).map((flag) => <p key={flag} className="error" data-testid="item-flag">{flag}</p>)}
                <div className="portion-chips">
                  {portionChoices(item.name, item.unit || 'each', { quantity: item.quantity, qtyLow: item.qtyLow, qtyHigh: item.qtyHigh }).map((choice) => (
                    <button key={choice.label} type="button" className={item.quantity === choice.quantity && (choice.unit ?? item.unit) === item.unit ? 'is-on' : ''} onClick={() => updateItem(index, choosePortion(item, choice))}>{choice.label}</button>
                  ))}
                </div>
              </div>
            ) : null}
            {item.recordType === 'workout' ? (
              <div className="stack">
                <span className="pill" data-testid={`source-${item.nutritionSource ?? 'estimate'}`}>{SOURCE_BADGE[item.nutritionSource ?? 'estimate']}</span>
                {sourceHonesty(item.nutritionSource ?? 'estimate') ? <p className="muted">{sourceHonesty(item.nutritionSource ?? 'estimate')}</p> : null}
              </div>
            ) : null}
            {item.recordType === 'steps' && item.stepsAreDailyTotal && loggedSteps != null ? <p className="error" data-testid="replaces-steps">Replaces {loggedSteps.toLocaleString('en-US')} steps already logged {item.date === todayIso() ? 'today' : `on ${formatFriendlyDate(item.date ?? '')}`}</p> : null}
            {missingCaptureFields(item).length ? <p className="error" data-testid="capture-missing">Add {missingCaptureFields(item).join(', ')} before this record can be saved. Other ready records can still be logged.</p> : null}
            <Button tone="ghost" onClick={() => setItems(items.filter((_, itemIndex) => itemIndex !== index))}>Remove</Button>
          </article>
        ))}
        <div className="confirm-bar">
          {block.message ? <p className="error" data-testid="confirm-blocked">{block.message}</p> : null}
          {block.plate ? (
            <label className="check" data-testid="plate-confirm">
              <input type="checkbox" checked={plateConfirmed} onChange={(event) => setPlateConfirmed(event.target.checked)} />
              This total is right
            </label>
          ) : null}
          {voiceCost != null ? <p className="muted" data-testid="voice-cost">This transcription cost ${voiceCost < 0.01 ? voiceCost.toFixed(4) : voiceCost.toFixed(2)}.</p> : null}
          {unknown ? null : <Button testId="confirm-capture" disabled={dateBlocked || ready.length === 0 || block.impossible || block.plate} onClick={() => void confirm()}>{confirmLabel(items.length, ready.length)}</Button>}
          {hint ? <p className="muted" data-testid="confirm-hint">{hint}</p> : null}
          <Button tone="ghost" onClick={() => { setPreview(''); setZoom(false); setPhase('landing'); setResult(null); setItems([]) }}>Cancel</Button>
        </div>
        <Sheet open={sheet != null} title={sheet?.name ?? 'Edit'} onClose={() => setExpanded(null)}>
          {sheet && expanded != null ? <ItemEditor item={sheet} fromText={fromText} units={data.profile.units} onChange={(next) => updateItem(expanded, next)} /> : null}
        </Sheet>
      </main>
    )
  }

  return (
    <main className="page capture-page">
      <header className="topbar"><h1>Capture</h1></header>
      <div className={liveCamera ? 'finder is-reading' : 'finder'} data-testid="camera-preview">
        {preview ? <img src={preview} alt="Selected capture" /> : liveCamera ? <video ref={videoRef} autoPlay muted playsInline /> : <div className="finder-fallback"><Icon name="camera" size={36} /></div>}
        <div className="finder-frame" />
        {liveCamera ? <div className="scanline" aria-hidden="true" /> : null}
      </div>
      <div className="pair">
        <label className="btn" data-testid="take-photo"><Icon name="camera" size={18} /> Camera
          <input className="file" type="file" accept="image/*" capture="environment" onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) begin(() => sendFile(file))
          }} />
        </label>
        <label className="btn btn-soft" data-testid="photo-library"><Icon name="library" size={18} /> Library
          <input className="file" type="file" accept="image/*" onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) begin(() => sendFile(file))
          }} />
        </label>
      </div>
      <div className="capture-tools">
        <Button tone="soft" onClick={() => { setPreview(''); setTool(tool === 'barcode' ? 'none' : 'barcode') }}><Icon name="barcode" size={16} /> Barcode</Button>
        <Button tone="soft" onClick={() => { setPreview(''); setTool(tool === 'text' ? 'none' : 'text') }}><Icon name="text" size={16} /> Text</Button>
      </div>
      <VoiceButton startSignal={voiceKick} gate={allowVoice} onText={(text, cost) => { addVoiceCost(cost); begin(() => acceptVoice(text)) }} />
      {tool === 'barcode' ? (
        <div>
          <label className="field">Barcode number
            <input value={barcode} inputMode="numeric" onChange={(event) => setBarcode(event.target.value)} placeholder="Type it if the camera can’t scan" />
          </label>
          <div className="pair">
            <Button tone="ghost" onClick={() => begin(scanBarcode)}>Scan</Button>
            <Button tone="ghost" onClick={() => barcode && begin(() => lookupBarcode(barcode).then((next) => openResult(next, false, '', false)))}>Look up</Button>
          </div>
        </div>
      ) : null}
      {tool === 'text' ? (
        <div>
          <label className="field">Describe it
            <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="I drank a 16-ounce Coke Zero" />
          </label>
          <Button onClick={() => text.trim() && begin(() => sendText(text.trim()))}>Send text</Button>
        </div>
      ) : null}
      <p className="fine">If the barcode camera fails, type the number.</p>
      <nav className="menu-list">
        <Link to="/eat">Manual food or drink</Link>
        <Link to="/move">Manual workout</Link>
        <Link to="/body">Manual weight</Link>
      </nav>
      {undoReady ? <div className="toast capture-undo" data-testid="capture-toast" role="status"><Icon name="check" /><span>Logged</span><button type="button" data-testid="undo-capture" onClick={() => void undo()}>Undo</button></div> : null}
      {import.meta.env.DEV ? (
        <details>
          <summary>Test stubs</summary>
          <div className="pair">
            <Button tone="ghost" testId="stub-food" onClick={() => openResult(STUBS.food, true, '', false)}>Stub: food</Button>
            <Button tone="ghost" testId="stub-yogurt" onClick={() => openResult(STUBS.yogurt, true, '', false)}>Stub: yogurt bowl</Button>
            <Button tone="ghost" testId="stub-scale" onClick={() => openResult(STUBS.scale, true, '', false)}>Stub: scale</Button>
            <Button tone="ghost" testId="stub-steps" onClick={() => openResult(STUBS.steps, true, '', false)}>Stub: steps</Button>
            <Button tone="ghost" testId="stub-activity" onClick={() => openResult(STUBS.activity, true, '', false)}>Stub: activity</Button>
            <Button tone="ghost" testId="stub-workout" onClick={() => openResult(STUBS.workout, true, '', false)}>Stub: workout</Button>
            <Button tone="ghost" testId="stub-mixed" onClick={() => openResult(STUBS.mixed, true, '', false)}>Stub: mixed</Button>
            <Button tone="ghost" testId="stub-undated" onClick={() => openResult(STUBS.undated, true, '', false)}>Stub: undated</Button>
            <Button tone="ghost" testId="stub-old-date" onClick={() => openResult(STUBS['old-date'], true, '', false)}>Stub: old date</Button>
            <Button tone="ghost" testId="stub-scale-future" onClick={() => openResult(STUBS['scale-future'], true, '', false)}>Stub: future scale</Button>
            <Button tone="ghost" testId="stub-preview" onClick={() => { setPreview(stubPhoto()); setFixture(true) }}>Stub: preview</Button>
            <Button tone="ghost" testId="stub-analyzing" onClick={() => { setPreview(stubPhoto()); setFixture(true); setPhase('analyzing') }}>Stub: analyzing</Button>
            <Button tone="ghost" testId="stub-error" onClick={() => { setFixture(true); setError('AI is busy, try again in a minute'); setPhase('error') }}>Stub: error</Button>
            <Button tone="ghost" testId="stub-drink" onClick={() => openResult(STUBS.drink, true, '', false)}>Stub: drink</Button>
            <Button tone="ghost" testId="stub-unknown" onClick={() => openResult(STUBS.unknown, true, '', false)}>Stub: unknown</Button>
          </div>
        </details>
      ) : null}
    </main>
  )

  async function scanBarcode() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    } catch {
      throw new Error('The camera did not open. Type the barcode instead. iPhone Safari needs camera permission for a live scan.')
    }
    const video = document.createElement('video')
    video.playsInline = true
    video.muted = true
    video.setAttribute('style', 'position:fixed;width:1px;height:1px;opacity:0')
    video.srcObject = stream
    document.body.appendChild(video)
    await video.play()
    try {
      const Detector = (window as unknown as { BarcodeDetector?: new () => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector
      if (Detector) {
        const found = await new Detector().detect(video)
        const code = found[0]?.rawValue
        if (!code) throw new Error('No barcode in view. Type the number instead.')
        openResult(await lookupBarcode(code), false, '', false)
        return
      }
      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      const reader = new BrowserMultiFormatReader()
      const decoded = await reader.decodeOnceFromVideoElement(video)
      const code = decoded.getText()
      if (!code) throw new Error('No barcode in view. Type the number instead.')
      openResult(await lookupBarcode(code), false, '', false)
    } finally {
      video.remove()
      stream.getTracks().forEach((track) => track.stop())
    }
  }

}

function Macro({ label, grams, max, tone }: { label: string; grams: number; max: number; tone: 'pro' | 'carb' | 'fat' }) {
  const width = Math.max(8, Math.round((grams / max) * 100))
  return (
    <div className={`macro ${tone}`}>
      <span>{label}</span>
      <strong>{Math.round(grams)} g</strong>
      <i aria-hidden="true"><span style={{ width: `${width}%` }} /></i>
    </div>
  )
}

function metricDelta(current: number, previous: number, suffix: string, date: string): string {
  const diff = Math.round((current - previous) * 10) / 10
  const when = formatShortDate(date)
  if (Math.abs(diff) < 0.05) return `No change since ${when}`
  const sign = diff > 0 ? '+' : '−'
  const unit = suffix ? ` ${suffix}` : ''
  return `${sign}${Math.abs(diff).toFixed(1)}${unit} since ${when}`
}

function atLocalNoon(date?: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '')
  if (!match) return undefined
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0).toISOString()
}

function ScaleGrid({ items, units, weights, excluded, onExclude, onEdit }: {
  items: ReviewItem[]
  units: 'us' | 'metric'
  weights: WeightEntry[]
  excluded: string[]
  onExclude: (key: string) => void
  onEdit: (index: number, next: Partial<ReviewItem>) => void
}) {
  const weightIndex = items.findIndex((item) => item.recordType === 'weight')
  const measureIndex = items.findIndex((item) => item.recordType === 'measurement')
  const weight = weightIndex >= 0 ? items[weightIndex] : undefined
  const measure = measureIndex >= 0 ? items[measureIndex] : undefined
  const host = weightIndex >= 0 ? weightIndex : measureIndex
  const date = weight?.date || measure?.date || ''
  const prior = weights.filter((entry) => entry.weightKg > 0 && (!date || entry.date < date)).sort((a, b) => b.date.localeCompare(a.date))[0]
  const currentDisplay = units === 'us'
    ? (weight?.weightLb ?? (weight?.weightKg != null ? weight.weightKg * 2.2046226218 : undefined))
    : (weight?.weightKg ?? (weight?.weightLb != null ? weight.weightLb / 2.2046226218 : undefined))
  const priorDisplay = prior ? prior.weightKg * (units === 'us' ? 2.2046226218 : 1) : undefined
  const delta = currentDisplay != null && priorDisplay != null && !excluded.includes('weight') ? currentDisplay - priorDisplay : undefined
  const unit = units === 'us' ? 'lb' : 'kg'
  const number = (value: string) => value.trim() === '' ? undefined : Number(value)
  const toDisplay = (kg?: number) => kg != null && kg > 0 ? (units === 'us' ? kg * 2.2046226218 : kg) : undefined
  const earlier = (pick: (entry: WeightEntry) => number | undefined) => {
    const found = weights.filter((entry) => (!date || entry.date < date) && (pick(entry) ?? 0) > 0).sort((a, b) => b.date.localeCompare(a.date))[0]
    const value = found ? pick(found) : undefined
    return found && value != null ? { value, date: found.date } : undefined
  }
  const withDelta = (value: number | undefined, previous: { value: number; date: string } | undefined, suffix: string) => previous && value != null ? metricDelta(value, previous.value, suffix, previous.date) : undefined
  const fatNow = weight?.bodyFatPct ?? measure?.bodyFatPct
  const muscleNow = units === 'us' ? weight?.muscleLb : (weight?.muscleLb != null ? weight.muscleLb / 2.2046226218 : undefined)
  const waterNow = weight?.waterPct ?? measure?.waterPct
  const boneNow = units === 'us' ? weight?.boneLb : (weight?.boneLb != null ? weight.boneLb / 2.2046226218 : undefined)
  const visceralNow = weight?.visceralFat ?? measure?.visceralFat
  const bmiNow = weight?.bmi ?? measure?.bmi
  const cells: { key: string; label: string; value?: number; suffix: string; delta?: string }[] = [
    { key: 'weight', label: 'Weight', value: currentDisplay, suffix: unit, delta: withDelta(currentDisplay, earlier((entry) => toDisplay(entry.weightKg)), unit) },
    { key: 'bodyFat', label: 'Body fat', value: fatNow, suffix: '%', delta: withDelta(fatNow, earlier((entry) => entry.bodyFatPct), '%') },
    { key: 'muscle', label: 'Muscle', value: muscleNow, suffix: unit, delta: withDelta(muscleNow, earlier((entry) => toDisplay(entry.muscleKg)), unit) },
    { key: 'water', label: 'Water', value: waterNow, suffix: '%', delta: withDelta(waterNow, earlier((entry) => entry.waterPct), '%') },
    { key: 'bone', label: 'Bone', value: boneNow, suffix: unit, delta: withDelta(boneNow, earlier((entry) => toDisplay(entry.boneKg)), unit) },
    { key: 'visceral', label: 'Visceral fat', value: visceralNow, suffix: '', delta: withDelta(visceralNow, earlier((entry) => entry.visceralFat), '') },
    { key: 'bmi', label: 'BMI', value: bmiNow, suffix: '', delta: withDelta(bmiNow, earlier((entry) => entry.bmi), '') },
  ].filter((cell) => cell.value != null)
  return (
    <section className="hero-card" data-testid="scale-grid">
      <p className="kicker">Smart scale</p>
      {delta == null ? <p data-testid="weight-change">No earlier weigh-in on this phone.</p> : <p data-testid="weight-change">{metricDelta(currentDisplay ?? 0, priorDisplay ?? 0, unit, prior?.date ?? '')}</p>}
      <div className="scale-grid">
        {cells.map((cell) => (
          <label key={cell.key} className={cell.key === 'weight' ? 'field scale-current' : 'field'}>
            {cell.label}
            <span className="scale-input">
            <input inputMode="decimal" disabled={excluded.includes(cell.key)} value={excluded.includes(cell.key) ? '' : String(Math.round((cell.value ?? 0) * 10) / 10)} onChange={(event) => {
              if (host < 0) return
              const value = number(event.target.value)
              if (cell.key === 'weight') onEdit(host, units === 'us' ? { weightLb: value } : { weightKg: value })
              if (cell.key === 'bodyFat') onEdit(host, { bodyFatPct: value })
              if (cell.key === 'muscle') onEdit(host, { muscleLb: value == null ? undefined : (units === 'us' ? value : value * 2.2046226218) })
              if (cell.key === 'water') onEdit(host, { waterPct: value })
              if (cell.key === 'bone') onEdit(host, { boneLb: value == null ? undefined : (units === 'us' ? value : value * 2.2046226218) })
              if (cell.key === 'visceral') onEdit(host, { visceralFat: value })
              if (cell.key === 'bmi') onEdit(host, { bmi: value })
            }} />
            {cell.suffix ? <span className="scale-unit">{cell.suffix}</span> : null}
            </span>
            {cell.delta ? <span className="muted scale-delta">{cell.delta}</span> : null}
            <button type="button" className="text-btn" onClick={() => onExclude(cell.key)}>{excluded.includes(cell.key) ? 'Include' : 'Exclude'}</button>
            {excluded.includes(cell.key) ? <span className="muted">Excluded. The saved value stays.</span> : null}
          </label>
        ))}
      </div>
    </section>
  )
}

function ItemEditor({ item, fromText, units, onChange }: { item: ReviewItem; fromText: boolean; units: 'us' | 'metric'; onChange: (item: ReviewItem) => void }) {
  const label = item.basis === 'extracted' ? 'Extracted' : fromText ? 'From your text' : 'Estimate'
  const missing = missingCaptureFields(item)
  const patch = (next: Partial<ReviewItem>) => onChange({ ...item, ...next })
  const number = (value: string) => value.trim() === '' ? undefined : Number(value)
  return (
    <article className="hero-card" data-testid={`capture-item-${item.recordType}`}>
      <header className="row-head"><strong>{item.name}</strong><span className="pill">{label}</span></header>
      {missing.length ? <p className="error" data-testid="capture-missing">Add {missing.join(', ')} before this can be saved.</p> : null}
      <label className="field">Name<input value={item.name} onChange={(event) => patch({ name: event.target.value })} /></label>
      <label className="field">Date<input type="date" value={item.date ?? ''} onChange={(event) => patch({ date: event.target.value, futureDate: undefined, staleDate: undefined })} /></label>
      {item.recordType === 'food' || item.recordType === 'drink' ? (
        <label className="field">Meal
          <select value={item.meal ?? 'snack'} onChange={(event) => patch({ meal: event.target.value as MealType })}>
            <option value="breakfast">Breakfast</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
            <option value="snack">Snack</option>
          </select>
        </label>
      ) : null}
      {item.recordType === 'food' ? (
        <>
          <label className="field">Portion<input value={item.portion ?? ''} onChange={(event) => patch({ portion: event.target.value })} /></label>
          <label className="field">Quantity<input inputMode="decimal" data-testid="item-quantity" value={editorServingCount(item.quantity, item.portion)} onChange={(event) => {
            const count = Number(event.target.value)
            if (!Number.isFinite(count) || count <= 0) {
              onChange({ ...item, quantity: undefined })
              return
            }
            const scaled = rescaleLoggedQuantity({
              calories: item.calories ?? 0,
              protein: item.protein,
              carbs: item.carbs,
              fat: item.fat,
              quantity: item.quantity,
              servingLabel: item.portion,
            }, count)
            onChange({ ...item, ...scaled })
          }} /></label>
          {item.perCalories != null ? <p className="muted">{servingSummary(item)}</p> : null}
          {item.basis === 'estimate' && item.caloriesLow != null && item.caloriesHigh != null ? <p className="muted">About {item.caloriesLow}–{item.caloriesHigh} cal. Not an exact count.</p> : null}
          <MacroFields item={item} onChange={patch} />
        </>
      ) : null}
      {item.recordType === 'drink' ? (
        <>
          <label className="field">Kind
            <select value={item.drinkKind ?? 'other'} onChange={(event) => patch({ drinkKind: event.target.value as CaptureItem['drinkKind'] })}>
              <option value="soda">Regular soda</option>
              <option value="soda-zero">Zero-sugar soda</option>
              <option value="water">Water</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="field">Amount (ml)<input inputMode="decimal" value={item.amountMl ?? ''} onChange={(event) => patch({ amountMl: number(event.target.value) })} /></label>
          <label className="field">Calories<input inputMode="decimal" value={item.calories ?? ''} onChange={(event) => patch({ calories: number(event.target.value) })} /></label>
        </>
      ) : null}
      {item.recordType === 'steps' ? (
        <>
          <label className="field">Steps<input inputMode="numeric" value={item.steps ?? ''} onChange={(event) => patch({ steps: number(event.target.value) })} /></label>
          <label className="check"><input type="checkbox" checked={Boolean(item.stepsAreDailyTotal)} onChange={(event) => patch({ stepsAreDailyTotal: event.target.checked })} /> Daily total. Saving replaces the day. It is not added on top.</label>
        </>
      ) : null}
      {item.recordType === 'weight' ? (
        <label className="field">{units === 'us' ? 'Pounds' : 'Kilograms'}
          <input inputMode="decimal" value={units === 'us' ? (item.weightLb ?? '') : (item.weightKg ?? '')} onChange={(event) => patch(units === 'us' ? { weightLb: number(event.target.value) } : { weightKg: number(event.target.value) })} />
        </label>
      ) : null}
      {item.recordType === 'measurement' ? (
        <>
          <label className="field">Body fat %<input inputMode="decimal" value={item.bodyFatPct ?? ''} onChange={(event) => patch({ bodyFatPct: number(event.target.value) })} /></label>
          <label className="field">Waist (in)<input inputMode="decimal" value={item.waistIn ?? ''} onChange={(event) => patch({ waistIn: number(event.target.value) })} /></label>
        </>
      ) : null}
      {item.recordType === 'workout' ? (
        <>
          <label className="field">Type
            <select value={item.workoutType ?? 'other'} onChange={(event) => patch({ workoutType: event.target.value as WorkoutType })}>
              {['walk', 'run', 'gym', 'bike', 'hike', 'swim', 'sport', 'home', 'yoga', 'other'].map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="field">Minutes<input inputMode="numeric" value={item.minutes ?? ''} onChange={(event) => patch({ minutes: number(event.target.value) })} /></label>
        </>
      ) : null}
      {item.recordType === 'sleep' ? (
        <label className="field">Bedtime<input type="time" value={item.bedtime ?? ''} onChange={(event) => patch({ bedtime: event.target.value })} /></label>
      ) : null}
    </article>
  )
}

function MacroFields({ item, onChange }: { item: ReviewItem; onChange: (next: Partial<ReviewItem>) => void }) {
  const number = (value: string) => value.trim() === '' ? undefined : Number(value)
  return (
    <>
      <label className="field">Calories<input inputMode="decimal" value={item.calories ?? ''} onChange={(event) => onChange({ calories: number(event.target.value) })} /></label>
      <label className="field">Protein<input inputMode="decimal" value={item.protein ?? ''} onChange={(event) => onChange({ protein: number(event.target.value) })} /></label>
      <label className="field">Carbs<input inputMode="decimal" value={item.carbs ?? ''} onChange={(event) => onChange({ carbs: number(event.target.value) })} /></label>
      <label className="field">Fat<input inputMode="decimal" value={item.fat ?? ''} onChange={(event) => onChange({ fat: number(event.target.value) })} /></label>
    </>
  )
}

async function lookupBarcode(code: string): Promise<CaptureResult> {
  const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`)
  if (!response.ok) throw new Error('The barcode lookup failed. Nothing was saved.')
  const body = await response.json() as { product?: { product_name?: string; nutriments?: Record<string, number> } }
  const product = body.product
  if (!product?.product_name) throw new Error('No product was found for that barcode.')
  const nutriments = product.nutriments ?? {}
  return {
    format: 'rally-capture',
    kind: 'label',
    confidence: 0.8,
    items: [{
      recordType: 'food',
      name: product.product_name,
      basis: 'extracted',
      confidence: 0.8,
      calories: nutriments['energy-kcal_serving'] ?? nutriments['energy-kcal_100g'],
      protein: nutriments.proteins_serving ?? nutriments.proteins_100g,
      carbs: nutriments.carbohydrates_serving ?? nutriments.carbohydrates_100g,
      fat: nutriments.fat_serving ?? nutriments.fat_100g,
      portion: nutriments['energy-kcal_serving'] ? 'serving' : '100 g',
      quantity: 1,
    }],
  }
}
