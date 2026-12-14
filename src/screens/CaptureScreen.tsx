import { useState } from 'react'
import { Link } from 'react-router-dom'
import { analyzeCapture, compressImage, consentKey } from '../capture/client.ts'
import { itemFingerprint, scaleItem } from '../capture/protocol.ts'
import type { CaptureItem, CaptureResult } from '../capture/protocol.ts'
import { Icon } from '../components/Icon.tsx'
import { Button } from '../components/ui.tsx'
import type { MealType, WorkoutType } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

type Phase = 'landing' | 'consent' | 'analyzing' | 'review' | 'error'

const FIXTURES: Record<string, CaptureResult> = import.meta.env.DEV ? {
  food: {
    format: 'rally-capture',
    kind: 'food',
    confidence: 0.62,
    items: [{
      recordType: 'food', name: 'Scrambled eggs', basis: 'estimate', confidence: 0.62,
      calories: 280, caloriesLow: 220, caloriesHigh: 340, protein: 18, carbs: 2, fat: 20,
      portion: '3 eggs', quantity: 1, meal: 'breakfast',
    }],
  },
  steps: {
    format: 'rally-capture',
    kind: 'steps',
    confidence: 0.9,
    items: [{
      recordType: 'steps', name: 'Daily steps', basis: 'extracted', confidence: 0.9,
      steps: 8420, stepsAreDailyTotal: true, date: '2026-12-14',
    }],
  },
} : {}

export function CaptureScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [phase, setPhase] = useState<Phase>('landing')
  const [error, setError] = useState('')
  const [result, setResult] = useState<CaptureResult | null>(null)
  const [fixture, setFixture] = useState(false)
  const [text, setText] = useState('')
  const [barcode, setBarcode] = useState('')
  const [pendingHash, setPendingHash] = useState('')
  const [duplicate, setDuplicate] = useState(false)
  const profileId = data?.profile.id ?? ''
  const consented = profileId ? localStorage.getItem(consentKey(profileId)) === 'yes' : false

  function begin(action: () => Promise<void>) {
    if (!consented) {
      setPhase('consent')
      return
    }
    setError('')
    setPhase('analyzing')
    void action().catch((caught: Error) => {
      setError(caught.message)
      setPhase('error')
    })
  }

  async function sendText(value: string) {
    const next = await analyzeCapture({ text: value })
    openResult(next, false, '')
  }

  async function sendFile(file: File) {
    const image = await compressImage(file)
    const seen = new Set(JSON.parse(localStorage.getItem(`rally-capture-hashes:${profileId}`) || '[]') as string[])
    setPendingHash(image.hash)
    setDuplicate(seen.has(image.hash))
    const next = await analyzeCapture({ imageBase64: image.base64, mime: 'image/jpeg' })
    openResult(next, false, image.hash)
  }

  function openResult(next: CaptureResult, fromFixture: boolean, hash: string) {
    setResult(next)
    setFixture(fromFixture)
    setPendingHash(hash)
    setPhase('review')
  }

  async function confirm() {
    if (!result || !data) return
    const ids: { kind: string; id: string }[] = []
    for (const item of result.items) {
      const id = crypto.randomUUID()
      const source = item.basis === 'extracted' ? 'ai-extracted' as const : 'ai-estimate' as const
      const date = item.date
      if (item.recordType === 'food') {
        await rally.addFood({ id, name: item.name, calories: item.calories ?? 0, protein: item.protein, carbs: item.carbs, fat: item.fat, meal: (item.meal ?? 'snack') as MealType, date, source })
      } else if (item.recordType === 'drink') {
        await rally.addDrink(item.drinkKind ?? 'other', { id, name: item.name, calories: item.calories, amountMl: item.amountMl, protein: item.protein, carbs: item.carbs, fat: item.fat, date, source })
      } else if (item.recordType === 'workout' && item.minutes) {
        await rally.addWorkout({ id, type: (item.workoutType ?? 'other') as WorkoutType, minutes: item.minutes, note: item.notes, date, source })
      } else if (item.recordType === 'steps' && item.steps != null) {
        await rally.setSteps(item.steps, { date, source })
      } else if (item.recordType === 'weight' && (item.weightLb != null || item.weightKg != null)) {
        const pounds = item.weightLb ?? (item.weightKg ?? 0) * 2.2046226218
        await rally.addWeight({ weight: data.profile.units === 'us' ? pounds : (item.weightKg ?? pounds / 2.2046226218), date, source, note: item.notes })
      } else if (item.recordType === 'sleep' && item.bedtime) {
        await rally.saveSleep({ date: date ?? rally.viewDate, bedtime: item.bedtime })
      } else if (item.recordType === 'measurement') {
        await rally.saveBodyCheckIn({ weight: item.weightLb ?? 0, waist: item.waistIn, date, note: item.notes, source })
      }
      ids.push({ kind: item.recordType, id })
      const print = itemFingerprint(item)
      const prints = new Set(JSON.parse(localStorage.getItem(`rally-capture-prints:${profileId}`) || '[]') as string[])
      prints.add(print)
      localStorage.setItem(`rally-capture-prints:${profileId}`, JSON.stringify([...prints]))
    }
    if (pendingHash) {
      const hashes = new Set(JSON.parse(localStorage.getItem(`rally-capture-hashes:${profileId}`) || '[]') as string[])
      hashes.add(pendingHash)
      localStorage.setItem(`rally-capture-hashes:${profileId}`, JSON.stringify([...hashes]))
    }
    sessionStorage.setItem('rally-capture-undo', JSON.stringify(ids))
    setPhase('landing')
    setResult(null)
  }

  async function undo() {
    const raw = sessionStorage.getItem('rally-capture-undo')
    if (!raw) return
    const ids = JSON.parse(raw) as { kind: string; id: string }[]
    for (const item of ids) {
      if (item.kind === 'food') await rally.removeFood(item.id)
      if (item.kind === 'drink') await rally.removeDrink(item.id)
      if (item.kind === 'workout') await rally.removeWorkout(item.id)
    }
    sessionStorage.removeItem('rally-capture-undo')
  }

  if (!data) return null

  if (phase === 'consent') {
    return (
      <main className="page">
        <h1>Send this capture?</h1>
        <p>The photo or note goes to your capture worker, then to the model, so it can suggest records. The worker is not supposed to store the image. Nothing is written on this phone until you confirm.</p>
        <Button onClick={() => { localStorage.setItem(consentKey(profileId), 'yes'); setPhase('landing') }}>I agree for this profile</Button>
        <Button tone="ghost" onClick={() => setPhase('landing')}>Not now</Button>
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
    const blocked = result.kind === 'unknown' || result.confidence < 0.45 || Boolean(result.question)
    return (
      <main className="page" data-testid="capture-review">
        <h1>Check before saving</h1>
        {fixture ? <p className="pill">Test fixture, not a live model</p> : null}
        {duplicate ? <p className="error">This image matches one you already sent. Save only if it is a new log.</p> : null}
        {result.question ? <p>{result.question}</p> : null}
        {result.items.map((item, index) => (
          <ItemEditor key={`${item.name}-${index}`} item={item} onChange={(next) => {
            const items = result.items.slice()
            items[index] = next
            setResult({ ...result, items })
          }} />
        ))}
        <Button testId="confirm-capture" disabled={blocked} onClick={() => void confirm()}>Save confirmed records</Button>
        <Button tone="ghost" onClick={() => { setPhase('landing'); setResult(null) }}>Cancel</Button>
        {sessionStorage.getItem('rally-capture-undo') ? <Button tone="ghost" onClick={() => void undo()}>Undo last save</Button> : null}
      </main>
    )
  }

  return (
    <main className="page capture-page">
      <header className="topbar"><h1>Capture</h1></header>
      <section className="viewfinder" aria-hidden="true"><Icon name="camera" size={36} /></section>
      <p className="muted">One photo or sentence. You don’t pick a category. Nothing is saved until you confirm.</p>
      <div className="pair">
        <label className="btn">Take or upload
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
      <Button tone="ghost" onClick={() => barcode && begin(() => lookupBarcode(barcode).then((next) => openResult(next, false, '')))}>Look up barcode</Button>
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
      {import.meta.env.DEV ? (
        <div className="pair">
          <Button tone="ghost" onClick={() => openResult(FIXTURES.food, true, '')}>Fixture: food</Button>
          <Button tone="ghost" onClick={() => openResult(FIXTURES.steps, true, '')}>Fixture: steps</Button>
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
        openResult(await lookupBarcode(code), false, '')
        return
      }
      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      const reader = new BrowserMultiFormatReader()
      const result = await reader.decodeOnceFromVideoElement(video)
      const code = result.getText()
      if (!code) throw new Error('No barcode in view. Type the number instead.')
      openResult(await lookupBarcode(code), false, '')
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

function ItemEditor({ item, onChange }: { item: CaptureItem; onChange: (item: CaptureItem) => void }) {
  const label = item.basis === 'extracted' ? 'Extracted' : 'Estimate'
  return (
    <article className="hero-card" data-testid="capture-item">
      <header className="row-head"><strong>{item.name}</strong><span className="pill">{label}</span></header>
      {item.caloriesLow != null && item.caloriesHigh != null ? <p className="muted">About {item.caloriesLow}–{item.caloriesHigh} cal. Not an exact count.</p> : null}
      <label className="field">Name<input value={item.name} onChange={(event) => onChange({ ...item, name: event.target.value })} /></label>
      <label className="field">Quantity<input inputMode="decimal" value={item.quantity ?? 1} onChange={(event) => onChange(scaleItem(item, Number(event.target.value) || 1))} /></label>
      <label className="field">Calories<input inputMode="decimal" value={item.calories ?? ''} onChange={(event) => onChange({ ...item, calories: Number(event.target.value) })} /></label>
      {item.steps != null ? <p>{item.stepsAreDailyTotal ? 'Daily total. Saving replaces today’s steps. It is not added on top.' : `${item.steps} steps`}</p> : null}
    </article>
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
