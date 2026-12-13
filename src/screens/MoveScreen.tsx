import { useState } from 'react'
import { Icon } from '../components/Icon.tsx'
import { Button, DateStepper, Empty, Field } from '../components/ui.tsx'
import { weekDots } from '../domain/dashboard.ts'
import { weekStart } from '../domain/dates.ts'
import { WORKOUT_TYPES, workoutLabel } from '../domain/workouts.ts'
import type { WorkoutType } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

export function MoveScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [type, setType] = useState<WorkoutType>('walk')
  const [minutes, setMinutes] = useState('30')
  const [calories, setCalories] = useState('')
  const [note, setNote] = useState('')
  if (!data) return null
  const start = weekStart(rally.viewDate, data.settings.weekStartsOn)
  const dots = weekDots(data, start, rally.viewDate)
  const list = data.workouts.filter((workout) => workout.date >= start && workout.date <= rally.viewDate).sort((a, b) => b.date.localeCompare(a.date) || b.loggedAt.localeCompare(a.loggedAt))
  const weight = data.weights.slice().sort((a, b) => b.date.localeCompare(a.date))[0]?.weightKg

  return (
    <main className="page">
      <header className="topbar"><h1>Move</h1></header>
      <DateStepper date={rally.viewDate} onShift={rally.shiftDate} />
      <div className="dots-row">
        {dots.map((dot) => (
          <div key={dot.date} className={dot.workout ? 'day-dot on' : 'day-dot'}>
            <span>{dot.label.slice(0, 1)}</span>
            <i />
          </div>
        ))}
      </div>
      <form className="card" onSubmit={(event) => { event.preventDefault(); void save() }}>
        <h2>Log a workout</h2>
        <div className="chips">
          {WORKOUT_TYPES.map((item) => (
            <button key={item.id} type="button" className={type === item.id ? 'chip on' : 'chip'} onClick={() => setType(item.id)}>{item.label}</button>
          ))}
        </div>
        <div className="split">
          <Field label="Minutes"><input inputMode="numeric" value={minutes} onChange={(event) => setMinutes(event.target.value)} /></Field>
          <Field label="Calories burned" hint={weight ? 'Leave blank to estimate from your weight.' : 'Optional.'}>
            <input inputMode="numeric" value={calories} placeholder="Estimate" onChange={(event) => setCalories(event.target.value)} />
          </Field>
        </div>
        <Field label="Note"><input value={note} onChange={(event) => setNote(event.target.value)} /></Field>
        <Button testId="log-workout" type="submit">Log {workoutLabel(type).toLowerCase()}</Button>
      </form>
      <section className="stack">
        {list.length ? list.map((workout) => (
          <article key={workout.id} className="row">
            <div>
              <strong>{workoutLabel(workout.type)}</strong>
              <p>{workout.date} · {workout.minutes} min{workout.caloriesBurned ? ` · ~${workout.caloriesBurned} cal` : ''}</p>
            </div>
            <button type="button" className="icon-btn" aria-label="Remove workout" onClick={() => void rally.removeWorkout(workout.id)}><Icon name="trash" /></button>
          </article>
        )) : <Empty title="No workouts this week" body="Three or four days is the usual aim. Rest days are part of it." />}
      </section>
    </main>
  )

  async function save() {
    await rally.addWorkout({
      type,
      minutes: Number(minutes) || 0,
      caloriesBurned: calories ? Number(calories) : undefined,
      note: note || undefined,
    })
    setNote('')
  }
}
