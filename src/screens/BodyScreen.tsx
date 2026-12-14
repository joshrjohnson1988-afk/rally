import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Icon } from '../components/Icon.tsx'
import { Button, Field, Sheet } from '../components/ui.tsx'
import { WeightChart } from '../components/WeightChart.tsx'
import { bodyMassIndex, navyBodyFatPercent, targetsDiffer, targetsFromMeasurement } from '../domain/bodyMetrics.ts'
import { coachSummary, mergeCheckIns } from '../domain/coachSummary.ts'
import { daysBetween, todayIso } from '../domain/dates.ts'
import type { CheckInRow } from '../domain/coachSummary.ts'
import { checkInBlockReason } from '../domain/checkInSave.ts'
import { formatLength, formatWeight, lengthUnit, weightUnit } from '../domain/units.ts'
import { useRally } from '../state/store.tsx'

export function BodyScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [date, setDate] = useState(todayIso())
  const [weight, setWeight] = useState('')
  const [fat, setFat] = useState('')
  const [muscle, setMuscle] = useState('')
  const [water, setWater] = useState('')
  const [bone, setBone] = useState('')
  const [visceral, setVisceral] = useState('')
  const [bmiField, setBmiField] = useState('')
  const [waist, setWaist] = useState('')
  const [chest, setChest] = useState('')
  const [hips, setHips] = useState('')
  const [neck, setNeck] = useState('')
  const [arm, setArm] = useState('')
  const [thigh, setThigh] = useState('')
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const photoInput = useRef<HTMLInputElement>(null)
  const [checkInError, setCheckInError] = useState('')
  const [confirm, setConfirm] = useState<{ calorieTarget: number; proteinTarget: number; rationale: string } | null>(null)
  const [shareNote, setShareNote] = useState('')
  if (!data) return null
  const units = data.profile.units
  const points = data.weights.filter((entry) => entry.weightKg > 0).slice().sort((a, b) => a.date.localeCompare(b.date)).map((entry) => ({ date: entry.date, kg: entry.weightKg }))
  const lines = data.goals.filter((goal) => goal.kind === 'weight' && goal.target != null).map((goal) => ({ label: goal.title, kg: goal.target as number }))
  const rows = mergeCheckIns(data.weights, data.measurements)
  const latest = rows.at(-1)
  const goal = data.goals.find((item) => item.kind === 'weight' && item.target != null)
  const live = latest?.weightKg != null
    ? targetsFromMeasurement({
        sex: data.profile.sex,
        age: data.profile.age,
        heightCm: data.profile.heightCm,
        weightKg: latest.weightKg,
        activity: data.profile.activityLevel,
        goalWeightKg: goal?.target,
        direction: goal?.direction,
        weeks: goal?.horizonWeeks ?? data.program?.lengthWeeks,
      })
    : null
  const navy = latest?.neckCm != null && latest.waistCm != null
    ? navyBodyFatPercent({
        sex: data.profile.sex,
        heightCm: data.profile.heightCm,
        neckCm: latest.neckCm,
        waistCm: latest.waistCm,
        hipsCm: latest.hipsCm,
      })
    : null
  const bmi = latest?.bmi ?? (latest?.weightKg != null ? bodyMassIndex(latest.weightKg, data.profile.heightCm) : null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const details = [fat, muscle, water, bone, visceral, bmiField, waist, chest, hips, neck, arm, thigh, note]
    const blocked = checkInBlockReason({ weight, photoCount: photos.length, details })
    if (blocked) {
      setCheckInError(blocked)
      return
    }
    setCheckInError('')
    const hasWeight = Number(weight) > 0
    const files = await Promise.all(photos.map(async (file) => ({ mime: file.type || 'image/jpeg', blob: file })))
    const saved = await rally.saveBodyCheckIn({
      date,
      weight: hasWeight ? Number(weight) : undefined,
      bodyFatPct: num(fat),
      muscle: num(muscle),
      waterPct: num(water),
      bone: num(bone),
      visceralFat: num(visceral),
      bmi: num(bmiField),
      waist: num(waist),
      chest: num(chest),
      hips: num(hips),
      neck: num(neck),
      arm: num(arm),
      thigh: num(thigh),
      note: note || undefined,
      photos: files,
    })
    setPhotos([])
    if (photoInput.current) photoInput.current.value = ''
    if (typeof saved === 'string' && saved.includes('photo')) setCheckInError(saved)
    if (!hasWeight) return
    const weightKg = units === 'us' ? Number(weight) * 0.45359237 : Number(weight)
    const next = targetsFromMeasurement({
      sex: data!.profile.sex,
      age: data!.profile.age,
      heightCm: data!.profile.heightCm,
      weightKg,
      activity: data!.profile.activityLevel,
      goalWeightKg: goal?.target,
      direction: goal?.direction,
      weeks: goal?.horizonWeeks ?? data!.program?.lengthWeeks,
    })
    const today = todayIso()
    const lastPrompt = localStorage.getItem('rally-target-prompt')
    if (targetsDiffer(data!.settings, next) && (!lastPrompt || daysBetween(lastPrompt, today) >= 7)) {
      localStorage.setItem('rally-target-prompt', today)
      setConfirm(next)
    }
  }

  async function share() {
    const text = coachSummary(data!, todayIso())
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Rally check-in', text })
        setShareNote('Shared.')
        return
      }
    } catch {
      /* The share sheet was cancelled, or it failed. Fall through to the clipboard. */
    }
    await navigator.clipboard.writeText(text)
    setShareNote('Copied. Paste it into chat.')
  }

  return (
    <main className="page">
      <header className="topbar">
        <h1>Body</h1>
        <Button tone="soft" testId="share-coach" onClick={() => void share()}>Share with coach</Button>
      </header>
      {shareNote ? <p className="muted">{shareNote}</p> : null}
      <p className="hero-number"><strong>{latest?.weightKg != null ? formatWeight(latest.weightKg, units) : 'No weigh-in'}</strong></p>
      <WeightChart points={points} lines={lines} units={units} />
      {live ? (
        <section className="stat-grid">
          <article className="stat"><span>BMR</span><strong>{live.bmr}</strong><em>Mifflin–St Jeor</em></article>
          <article className="stat"><span>TDEE</span><strong>{live.tdee}</strong><em>{data.profile.activityLevel}</em></article>
          <article className="stat"><span>Calories</span><strong>{live.calorieTarget}</strong><em>suggested</em></article>
          <article className="stat"><span>Protein</span><strong>{live.proteinTarget}g</strong><em>0.8–1 g/lb</em></article>
          <article className="stat"><span>BMI</span><strong>{bmi ?? '—'}</strong><em>{latest?.bmi != null ? 'scale' : 'calculated'}</em></article>
          <article className="stat"><span>Navy fat</span><strong>{navy != null ? `${navy}%` : '—'}</strong><em>{data.profile.sex === 'female' ? 'needs hips' : 'neck + waist'}</em></article>
        </section>
      ) : null}
      {live ? <p className="muted">{live.rationale} Saved targets stay at {data.settings.calorieTarget} cal and {data.settings.proteinTargetG} g until you confirm a change.</p> : null}
      <form className="card" onSubmit={(event) => void save(event)}>
        <h2>Check-in</h2>
        <div className="split">
          <Field label="Date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
          <Field label={`Weight (${weightUnit(units)})`}><input inputMode="decimal" data-testid="weight-input" value={weight} onChange={(event) => setWeight(event.target.value)} /></Field>
        </div>
        <div className="split">
          <Field label={`Waist (${lengthUnit(units)})`}><input inputMode="decimal" value={waist} onChange={(event) => setWaist(event.target.value)} /></Field>
          <Field label={`Chest (${lengthUnit(units)})`}><input inputMode="decimal" value={chest} onChange={(event) => setChest(event.target.value)} /></Field>
        </div>
        <div className="split">
          <Field label={`Hips (${lengthUnit(units)})`}><input inputMode="decimal" value={hips} onChange={(event) => setHips(event.target.value)} /></Field>
          <Field label={`Neck (${lengthUnit(units)})`}><input inputMode="decimal" value={neck} onChange={(event) => setNeck(event.target.value)} /></Field>
        </div>
        <div className="split">
          <Field label={`Arm (${lengthUnit(units)})`}><input inputMode="decimal" value={arm} onChange={(event) => setArm(event.target.value)} /></Field>
          <Field label={`Thigh (${lengthUnit(units)})`}><input inputMode="decimal" value={thigh} onChange={(event) => setThigh(event.target.value)} /></Field>
        </div>
        <details>
          <summary>Smart scale</summary>
          <div className="split">
            <Field label="Body fat %"><input inputMode="decimal" value={fat} onChange={(event) => setFat(event.target.value)} /></Field>
            <Field label={`Muscle (${weightUnit(units)})`}><input inputMode="decimal" value={muscle} onChange={(event) => setMuscle(event.target.value)} /></Field>
          </div>
          <div className="split">
            <Field label="BMI"><input inputMode="decimal" value={bmiField} onChange={(event) => setBmiField(event.target.value)} /></Field>
            <Field label="Water %"><input inputMode="decimal" value={water} onChange={(event) => setWater(event.target.value)} /></Field>
          </div>
          <div className="split">
            <Field label={`Bone (${weightUnit(units)})`}><input inputMode="decimal" value={bone} onChange={(event) => setBone(event.target.value)} /></Field>
            <Field label="Visceral fat"><input inputMode="decimal" value={visceral} onChange={(event) => setVisceral(event.target.value)} /></Field>
          </div>
        </details>
        <Field label="Progress photos" hint="Stored only on this phone.">
          <input ref={photoInput} type="file" accept="image/*" multiple onChange={(event) => setPhotos([...(event.target.files ?? [])])} />
        </Field>
        <Field label="Note"><input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        {checkInError ? <p className="error" data-testid="checkin-error">{checkInError}</p> : null}
        <Button testId="save-weight" type="submit">Save check-in</Button>
      </form>
      <PhotoStrip photos={data.photos} onRemove={(id) => void rally.removePhoto(id)} />
      <section className="stack">
        <h2>History</h2>
        {rows.slice().reverse().map((row) => <HistoryRow key={row.date} row={row} rows={rows} units={units} />)}
      </section>
      <Sheet open={confirm != null} title="Update daily targets?" onClose={() => setConfirm(null)}>
        {confirm ? (
          <>
            <p>{confirm.rationale}</p>
            <p>Calories {data.settings.calorieTarget} → {confirm.calorieTarget}. Protein {data.settings.proteinTargetG} g → {confirm.proteinTarget} g.</p>
            <div className="pair">
              <Button onClick={() => { void rally.saveSettings({ calorieTarget: confirm.calorieTarget, proteinTargetG: confirm.proteinTarget }); setConfirm(null) }}>Use these</Button>
              <Button tone="ghost" onClick={() => setConfirm(null)}>Keep current</Button>
            </div>
          </>
        ) : null}
      </Sheet>
    </main>
  )
}

function num(value: string): number | undefined {
  if (!value.trim()) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function HistoryRow({ row, rows, units }: { row: CheckInRow; rows: CheckInRow[]; units: 'us' | 'metric' }) {
  const start = rows[0]
  const week = rows.filter((item) => item.date <= addDaysSafe(row.date) && item.date !== row.date).at(-1)
  return (
    <article className="card compact">
      <strong>{row.date}</strong>
      <p>{line('Weight', row.weightKg, start?.weightKg, week?.weightKg, (value) => formatWeight(value, units))}</p>
      <p>{line('Waist', row.waistCm, start?.waistCm, week?.waistCm, (value) => formatLength(value, units))}</p>
      <p>{line('Chest', row.chestCm, start?.chestCm, week?.chestCm, (value) => formatLength(value, units))}</p>
      <p>{line('Hips', row.hipsCm, start?.hipsCm, week?.hipsCm, (value) => formatLength(value, units))}</p>
      <p>{line('Neck', row.neckCm, start?.neckCm, week?.neckCm, (value) => formatLength(value, units))}</p>
      <p>{line('Arm', row.armCm, start?.armCm, week?.armCm, (value) => formatLength(value, units))}</p>
      <p>{line('Thigh', row.thighCm, start?.thighCm, week?.thighCm, (value) => formatLength(value, units))}</p>
      {row.bodyFatPct != null ? <p>Scale fat {row.bodyFatPct}%</p> : null}
    </article>
  )
}

function addDaysSafe(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, (month ?? 1) - 1, (day ?? 1) - 7)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function line(label: string, current: number | undefined, start: number | undefined, week: number | undefined, format: (value: number) => string): string {
  if (current == null) return `${label}: —`
  const startText = start != null ? `start ${signed(current - start, format)}` : 'start —'
  const weekText = week != null ? `last week ${signed(current - week, format)}` : 'last week —'
  return `${label}: ${format(current)} · ${startText} · ${weekText}`
}

function signed(delta: number, format: (value: number) => string): string {
  if (Math.abs(delta) < 0.05) return 'no change'
  return `${delta > 0 ? '+' : '−'}${format(Math.abs(delta))}`
}

function PhotoStrip({ photos, onRemove }: { photos: { id: string; date: string; blob: Blob }[]; onRemove: (id: string) => void }) {
  const urls = useMemo(() => photos.map((photo) => ({ ...photo, url: URL.createObjectURL(photo.blob) })), [photos])
  useEffect(() => () => { for (const photo of urls) URL.revokeObjectURL(photo.url) }, [urls])
  if (!urls.length) return null
  return (
    <section>
      <h2>Photos</h2>
      <div className="photo-row">
        {urls.map((photo) => (
          <figure key={photo.id}>
            <img src={photo.url} alt={`Progress photo ${photo.date}`} />
            <button type="button" onClick={() => onRemove(photo.id)} aria-label="Remove photo"><Icon name="trash" /></button>
          </figure>
        ))}
      </div>
    </section>
  )
}
