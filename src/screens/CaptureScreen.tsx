import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { analyzeCapture, compressImage, consentKey } from '../capture/client.ts'
import { itemFingerprint, scaleItem } from '../capture/protocol.ts'
import type { CaptureItem, CaptureResult } from '../capture/protocol.ts'
import { basisFromText, isDuplicateFingerprint, isDuplicateImage, mergeScaleItems, missingCaptureFields, settleCaptureDate } from '../capture/save.ts'
import { Icon } from '../components/Icon.tsx'
import { Button } from '../components/ui.tsx'
import { todayIso } from '../domain/dates.ts'
import type { MealType, MeasurementEntry, SleepEntry, WeightEntry, WorkoutType } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

type Phase = 'landing' | 'consent' | 'analyzing' | 'review' | 'error'
type ReviewItem = CaptureItem & { futureDate?: string; staleDate?: string }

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

const STUBS: Record<string, CaptureResult> = import.meta.env.DEV ? {
  food: {
    format: 'rally-capture', kind: 'food', confidence: 0.62,
    items: [{ recordType: 'food', name: 'Scrambled eggs', basis: 'estimate', confidence: 0.62, calories: 280, caloriesLow: 220, caloriesHigh: 340, protein: 18, carbs: 2, fat: 20, portion: '3 eggs', quantity: 1, meal: 'breakfast' }],
  },
  scale: {
    format: 'rally-capture', kind: 'body', confidence: 0.9,
    items: [
      { recordType: 'weight', name: 'Smart scale', basis: 'extracted', confidence: 0.9, weightLb: 160, date: '2026-12-14' },
      { recordType: 'measurement', name: 'Body fat', basis: 'extracted', confidence: 0.9, bodyFatPct: 22.4, date: '2026-12-14' },
    ],
  },
  steps: {
    format: 'rally-capture', kind: 'steps', confidence: 0.9,
    items: [{ recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9, steps: 8420, stepsAreDailyTotal: true, date: '2026-12-14' }],
  },
  workout: {
    format: 'rally-capture', kind: 'workout', confidence: 0.9,
    items: [{ recordType: 'workout', name: 'Outdoor walk', basis: 'extracted', confidence: 0.9, workoutType: 'walk', minutes: 30, date: '2026-12-14' }],
  },
  'workout-missing': {
    format: 'rally-capture', kind: 'workout', confidence: 0.9,
    items: [{ recordType: 'workout', name: 'Outdoor walk', basis: 'extracted', confidence: 0.9, workoutType: 'walk', date: '2026-12-14' }],
  },
  'old-date': {
    format: 'rally-capture', kind: 'steps', confidence: 0.9,
    items: [{ recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9, steps: 8420, stepsAreDailyTotal: true, date: '2024-12-14' }],
  },
} : {}

export function CaptureScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [phase, setPhase] = useState<Phase>('landing')
  const [error, setError] = useState('')
  const [result, setResult] = useState<CaptureResult | null>(null)
  const [items, setItems] = useState<ReviewItem[]>([])
  const [fixture, setFixture] = useState(false)
  const [fromText, setFromText] = useState(false)
  const [text, setText] = useState('')
  const [barcode, setBarcode] = useState('')
  const [pendingHash, setPendingHash] = useState('')
  const [duplicate, setDuplicate] = useState(false)
  const [undoReady, setUndoReady] = useState(() => sessionStorage.getItem(UNDO_KEY) != null)
  const pendingAction = useRef<(() => Promise<void>) | null>(null)
  const profileId = data?.profile.id ?? ''
  const consented = profileId ? localStorage.getItem(consentKey(profileId)) === 'yes' : false

  function run(action: () => Promise<void>) {
    setError('')
    setUndoReady(false)
    setPhase('analyzing')
    void action().catch((caught: Error) => {
      setError(caught.message)
      setPhase('error')
    })
  }

  function begin(action: () => Promise<void>) {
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
    if (action) run(action)
    else setPhase('landing')
  }

  async function sendText(value: string) {
    const next = await analyzeCapture({ text: value })
    const adjusted = {
      ...next,
      items: next.items.map((item) => ({ ...item, basis: basisFromText(item, value) })),
    }
    openResult(adjusted, false, '', true)
  }

  async function sendFile(file: File) {
    const image = await compressImage(file)
    const seen = JSON.parse(localStorage.getItem(`rally-capture-hashes:${profileId}`) || '[]') as string[]
    setPendingHash(image.hash)
    setDuplicate(isDuplicateImage(image.hash, seen))
    const next = await analyzeCapture({ imageBase64: image.base64, mime: 'image/jpeg' })
    openResult(next, false, image.hash, false)
  }

  function openResult(next: CaptureResult, fromFixture: boolean, hash: string, textSource: boolean) {
    const today = todayIso()
    setResult(next)
    setItems(next.items.map((item) => {
      const settled = settleCaptureDate(item, today)
      return { ...settled.item, futureDate: settled.futureDate, staleDate: settled.staleDate }
    }))
    setFixture(fromFixture)
    setFromText(textSource)
    setPendingHash(hash)
    setPhase('review')
  }

  async function confirm() {
    if (!result || !data || result.kind === 'unknown') return
    if (items.some((item) => missingCaptureFields(item).length > 0)) return
    const undo: UndoPayload = { foods: [], drinks: [], workouts: [], sleeps: [], steps: [], weights: [], measurements: [] }
    const sourceOf = (basis: CaptureItem['basis']) => basis === 'extracted' ? 'ai-extracted' as const : 'ai-estimate' as const
    const { scales, others } = mergeScaleItems(items, data.profile.units)
    for (const scale of scales) {
      const date = scale.date ?? rally.viewDate
      const existingWeight = data.weights.find((entry) => entry.date === date && entry.weightKg > 0) ?? null
      const existingMeasure = data.measurements.find((entry) => entry.date === date) ?? null
      const weightId = existingWeight?.id ?? crypto.randomUUID()
      const measurementId = existingMeasure?.id ?? crypto.randomUUID()
      if (scale.weight != null || scale.bodyFatPct != null) undo.weights.push({ id: weightId, previous: existingWeight })
      if (scale.waistIn != null) undo.measurements.push({ id: measurementId, previous: existingMeasure })
      await rally.saveBodyCheckIn({
        date,
        weight: scale.weight,
        bodyFatPct: scale.bodyFatPct,
        waist: scale.waistIn,
        note: scale.note,
        source: scale.source,
        weightId,
        measurementId,
      })
    }
    for (const item of others) {
      const id = crypto.randomUUID()
      const source = sourceOf(item.basis)
      const date = item.date
      if (item.recordType === 'food') {
        await rally.addFood({ id, name: item.name, calories: item.calories ?? 0, protein: item.protein, carbs: item.carbs, fat: item.fat, meal: (item.meal ?? 'snack') as MealType, date, source })
        undo.foods.push(id)
      } else if (item.recordType === 'drink') {
        await rally.addDrink(item.drinkKind ?? 'other', { id, name: item.name, calories: item.calories, amountMl: item.amountMl, protein: item.protein, carbs: item.carbs, fat: item.fat, date, source })
        undo.drinks.push(id)
      } else if (item.recordType === 'workout') {
        await rally.addWorkout({ id, type: (item.workoutType ?? 'other') as WorkoutType, minutes: item.minutes ?? 0, note: item.notes, date, source })
        undo.workouts.push(id)
      } else if (item.recordType === 'steps' && item.steps != null) {
        const stepDate = date ?? rally.viewDate
        const previous = data.steps.find((entry) => entry.date === stepDate)?.steps ?? null
        await rally.setSteps(item.steps, { date: stepDate, source })
        undo.steps.push({ date: stepDate, previous })
      } else if (item.recordType === 'sleep' && item.bedtime) {
        const sleepDate = date ?? rally.viewDate
        const previous = data.sleep.find((entry) => entry.date === sleepDate) ?? null
        const sleepId = previous?.id ?? id
        await rally.saveSleep({ id: sleepId, date: sleepDate, bedtime: item.bedtime })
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
        <p>The photo or note goes to your capture worker, then to the model, so it can suggest records. The worker is not supposed to store the image. Nothing is written on this phone until you confirm.</p>
        <Button testId="consent-agree" onClick={agree}>I agree for this profile</Button>
        <Button tone="ghost" onClick={() => { pendingAction.current = null; setPhase('landing') }}>Not now</Button>
      </main>
    )
  }

  if (phase === 'analyzing') {
    return (
      <main className="page" data-testid="capture-analyzing">
        <h1>Reading it</h1>
        <p className="muted">Waiting on the worker. Nothing is saved yet.</p>
        <Button tone="ghost" onClick={() => setPhase('landing')}>Cancel</Button>
      </main>
    )
  }

  if (phase === 'error') {
    return (
      <main className="page">
        <h1>Capture didn’t finish</h1>
        <p className="error">{error}</p>
        <Button onClick={() => setPhase('landing')}>Try again</Button>
        <Link to="/eat">Log it yourself</Link>
      </main>
    )
  }

  if (phase === 'review' && result) {
    const unknown = result.kind === 'unknown' || items.length === 0
    return (
      <main className="page" data-testid="capture-review">
        <h1>Check before saving</h1>
        {fixture ? <p className="pill" data-testid="fixture-label">Test fixture, not a live model</p> : null}
        {duplicate ? <p className="error">This image matches one you already sent. Save only if it is a new log.</p> : null}
        {result.question ? <p>{result.question}</p> : null}
        {items.map((item, index) => (
          <ItemEditor key={`${item.recordType}-${index}`} item={item} fromText={fromText} units={data.profile.units} onChange={(next) => {
            const copy = items.slice()
            copy[index] = next
            setItems(copy)
          }} />
        ))}
        {unknown ? null : <Button testId="confirm-capture" disabled={items.some((item) => missingCaptureFields(item).length > 0)} onClick={() => void confirm()}>Save confirmed records</Button>}
        <Button tone="ghost" onClick={() => { setPhase('landing'); setResult(null); setItems([]) }}>Cancel</Button>
      </main>
    )
  }

  return (
    <main className="page capture-page">
      <header className="topbar"><h1>Capture</h1></header>
      <section className="viewfinder" aria-hidden="true"><Icon name="camera" size={36} /></section>
      <p className="muted">One photo or sentence. You don’t pick a category. Nothing is saved until you confirm.</p>
      <div className="pair">
        <label className="btn" data-testid="take-photo">Take or upload
          <input className="file" type="file" accept="image/*" capture="environment" onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) begin(() => sendFile(file))
          }} />
        </label>
        <Button tone="soft" onClick={() => begin(scanBarcode)}>Scan barcode</Button>
      </div>
      <label className="field">Barcode number
        <input value={barcode} inputMode="numeric" onChange={(event) => setBarcode(event.target.value)} placeholder="Type it if the camera can’t scan" />
      </label>
      <Button tone="ghost" onClick={() => barcode && begin(() => lookupBarcode(barcode).then((next) => openResult(next, false, '', false)))}>Look up barcode</Button>
      <label className="field">Describe it
        <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="I drank a 16-ounce Coke Zero" />
      </label>
      <div className="pair">
        <Button onClick={() => text.trim() && begin(() => sendText(text.trim()))}>Send text</Button>
        <Button tone="ghost" onClick={() => begin(listen)}>Voice</Button>
      </div>
      <p className="fine">Voice uses the Web Speech API. iOS Safari usually does not provide it, so type the note instead. Barcode scanning uses BarcodeDetector when the browser has it, otherwise ZXing reads the camera. iPhone Safari often has the camera but not BarcodeDetector. If the camera is blocked, type the number.</p>
      <nav className="menu-list">
        <Link to="/eat">Manual food or drink</Link>
        <Link to="/move">Manual workout</Link>
        <Link to="/body">Manual weight</Link>
      </nav>
      {undoReady ? <Button tone="ghost" testId="undo-capture" onClick={() => void undo()}>Undo last save</Button> : null}
      {import.meta.env.DEV ? (
        <div className="pair">
          <Button tone="ghost" testId="stub-food" onClick={() => openResult(STUBS.food, true, '', false)}>Stub: food</Button>
          <Button tone="ghost" testId="stub-scale" onClick={() => openResult(STUBS.scale, true, '', false)}>Stub: scale</Button>
          <Button tone="ghost" testId="stub-steps" onClick={() => openResult(STUBS.steps, true, '', false)}>Stub: steps</Button>
          <Button tone="ghost" testId="stub-workout" onClick={() => openResult(STUBS.workout, true, '', false)}>Stub: workout</Button>
          <Button tone="ghost" testId="stub-workout-missing" onClick={() => openResult(STUBS['workout-missing'], true, '', false)}>Stub: missing minutes</Button>
          <Button tone="ghost" testId="stub-old-date" onClick={() => openResult(STUBS['old-date'], true, '', false)}>Stub: old date</Button>
        </div>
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

  async function listen() {
    const Speech = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition
    if (!Speech) throw new Error('This browser has no speech recognition. iOS Safari often does not. Type the note instead.')
    const heard = await new Promise<string>((resolve, reject) => {
      const rec = new Speech()
      rec.onresult = (event) => resolve(event.results[0]?.[0]?.transcript ?? '')
      rec.onerror = () => reject(new Error('Voice capture failed. Type it instead.'))
      rec.start()
    })
    if (!heard.trim()) throw new Error('No speech was heard.')
    await sendText(heard.trim())
  }
}

interface SpeechRec {
  start: () => void
  onresult: (event: { results: { 0: { 0: { transcript: string } } } }) => void
  onerror: () => void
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
      {item.futureDate ? (
        <p className="error">That date is in the future, so this will save as today.
          <button type="button" className="text-btn" onClick={() => patch({ date: item.futureDate, futureDate: undefined })}>Keep {item.futureDate}</button>
        </p>
      ) : null}
      {item.staleDate ? (
        <p className="error" data-testid="stale-date">This is from {item.staleDate}. <button type="button" className="text-btn" onClick={() => patch({ date: item.staleDate, staleDate: undefined })}>Keep it?</button></p>
      ) : null}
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
          <label className="field">Quantity<input inputMode="decimal" value={item.quantity ?? 1} onChange={(event) => onChange({ ...scaleItem(item, Number(event.target.value) || 1), futureDate: item.futureDate, staleDate: item.staleDate })} /></label>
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
