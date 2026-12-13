import { useState } from 'react'
import { Icon } from '../components/Icon.tsx'
import { Button, Field } from '../components/ui.tsx'
import { WeightChart } from '../components/WeightChart.tsx'
import { formatLength, formatWeight, lengthUnit, weightUnit } from '../domain/units.ts'
import { useRally } from '../state/store.tsx'

export function BodyScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [weight, setWeight] = useState('')
  const [fat, setFat] = useState('')
  const [muscle, setMuscle] = useState('')
  const [water, setWater] = useState('')
  const [bone, setBone] = useState('')
  const [visceral, setVisceral] = useState('')
  const [note, setNote] = useState('')
  const [waist, setWaist] = useState('')
  const [chest, setChest] = useState('')
  const [hips, setHips] = useState('')
  const [neck, setNeck] = useState('')
  if (!data) return null
  const units = data.profile.units
  const points = data.weights.slice().sort((a, b) => a.date.localeCompare(b.date)).map((entry) => ({ date: entry.date, kg: entry.weightKg }))
  const lines = data.goals.filter((goal) => goal.kind === 'weight' && goal.target != null).map((goal) => ({ label: goal.title, kg: goal.target as number }))
  const latest = data.weights.slice().sort((a, b) => b.date.localeCompare(a.date))[0]
  const measure = data.measurements.slice().sort((a, b) => b.date.localeCompare(a.date))[0]

  return (
    <main className="page">
      <header className="topbar"><h1>Body</h1></header>
      <p className="hero-number"><strong>{latest ? formatWeight(latest.weightKg, units) : 'No weigh-in'}</strong></p>
      <WeightChart points={points} lines={lines} units={units} />
      <form className="card" onSubmit={(event) => { event.preventDefault(); void saveWeight() }}>
        <h2>Log weight</h2>
        <Field label={`Weight (${weightUnit(units)})`}>
          <input inputMode="decimal" data-testid="weight-input" value={weight} onChange={(event) => setWeight(event.target.value)} />
        </Field>
        <details>
          <summary>Smart scale fields</summary>
          <div className="split">
            <Field label="Body fat %"><input inputMode="decimal" value={fat} onChange={(event) => setFat(event.target.value)} /></Field>
            <Field label={`Muscle (${weightUnit(units)})`}><input inputMode="decimal" value={muscle} onChange={(event) => setMuscle(event.target.value)} /></Field>
          </div>
          <div className="split">
            <Field label="Water %"><input inputMode="decimal" value={water} onChange={(event) => setWater(event.target.value)} /></Field>
            <Field label={`Bone (${weightUnit(units)})`}><input inputMode="decimal" value={bone} onChange={(event) => setBone(event.target.value)} /></Field>
          </div>
          <Field label="Visceral fat"><input inputMode="decimal" value={visceral} onChange={(event) => setVisceral(event.target.value)} /></Field>
        </details>
        <Field label="Note"><input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        <Button testId="save-weight" type="submit">Save weight</Button>
      </form>
      <form className="card" onSubmit={(event) => { event.preventDefault(); void saveMeasure() }}>
        <h2>Measurements ({lengthUnit(units)})</h2>
        <div className="split">
          <Field label="Waist"><input inputMode="decimal" value={waist} onChange={(event) => setWaist(event.target.value)} /></Field>
          <Field label="Chest"><input inputMode="decimal" value={chest} onChange={(event) => setChest(event.target.value)} /></Field>
        </div>
        <div className="split">
          <Field label="Hips"><input inputMode="decimal" value={hips} onChange={(event) => setHips(event.target.value)} /></Field>
          <Field label="Neck"><input inputMode="decimal" value={neck} onChange={(event) => setNeck(event.target.value)} /></Field>
        </div>
        <Button type="submit" tone="soft">Save measurements</Button>
        {measure ? <p className="muted">Latest waist {measure.waistCm != null ? formatLength(measure.waistCm, units) : '—'}</p> : null}
      </form>
      <section className="stack">
        {data.weights.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map((entry) => (
          <article key={entry.id} className="row">
            <div>
              <strong>{formatWeight(entry.weightKg, units)}</strong>
              <p>{entry.date}{entry.bodyFatPct != null ? ` · ${entry.bodyFatPct}% fat` : ''}</p>
            </div>
            <button type="button" className="icon-btn" aria-label="Remove weight" onClick={() => void rally.removeWeight(entry.id)}><Icon name="trash" /></button>
          </article>
        ))}
      </section>
    </main>
  )

  async function saveWeight() {
    if (!Number(weight)) return
    await rally.addWeight({
      weight: Number(weight),
      bodyFatPct: fat ? Number(fat) : undefined,
      muscle: muscle ? Number(muscle) : undefined,
      waterPct: water ? Number(water) : undefined,
      bone: bone ? Number(bone) : undefined,
      visceralFat: visceral ? Number(visceral) : undefined,
      note: note || undefined,
    })
    setWeight('')
    setNote('')
  }

  async function saveMeasure() {
    await rally.addMeasurement({
      waist: waist ? Number(waist) : undefined,
      chest: chest ? Number(chest) : undefined,
      hips: hips ? Number(hips) : undefined,
      neck: neck ? Number(neck) : undefined,
    })
  }
}
