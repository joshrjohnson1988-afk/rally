import { useState } from 'react'
import { Field, Meter } from '../components/ui.tsx'
import { evaluateOverall, GOAL_PRESETS, defaultDirection } from '../domain/goals.ts'
import { goalFromInput, goalToInput, goalUnitLabel } from '../domain/goalEdit.ts'
import { todayIso } from '../domain/dates.ts'
import type { Goal, GoalKind } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

export function GoalsScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [adding, setAdding] = useState<GoalKind | ''>('')
  if (!data || !data.program) return <main className="page"><h1>Goals</h1></main>
  const today = todayIso()

  return (
    <main className="page">
      <header className="topbar"><h1>Goals</h1></header>
      <form className="card" onSubmit={(event) => event.preventDefault()}>
        <Field label="Challenge">
          <input defaultValue={data.program.name} onBlur={(event) => void rally.saveProgram({ name: event.target.value })} />
        </Field>
        <div className="split">
          <Field label="Weeks">
            <input inputMode="numeric" defaultValue={data.program.lengthWeeks} onBlur={(event) => void rally.saveProgram({ lengthWeeks: Number(event.target.value) || 8 })} />
          </Field>
          <Field label="Start">
            <input type="date" defaultValue={data.program.startDate} onBlur={(event) => void rally.saveProgram({ startDate: event.target.value })} />
          </Field>
        </div>
      </form>
      <section className="stack">
        {data.goals.map((goal) => {
          const evaluation = evaluateOverall(goal, data, today)
          return (
            <article key={goal.id} className="card compact">
              <header className="row-head">
                <strong>{goal.title}</strong>
                <button type="button" className="text-btn" onClick={() => void rally.removeGoal(goal.id)}>Remove</button>
              </header>
              <p>{evaluation.detail}</p>
              <Meter value={evaluation.progress} />
              {goal.kind !== 'bedtime' && goal.kind !== 'no_soda' ? (
                <Field label={`Target (${goalUnitLabel(goal.kind, data.profile.units, goal.unit)})`}>
                  <input
                    inputMode="decimal"
                    defaultValue={goalToInput(goal.kind, goal.target, data.profile.units)}
                    onBlur={(event) => void rally.saveGoal({ ...goal, target: goalFromInput(goal.kind, event.target.value, data.profile.units) })}
                  />
                </Field>
              ) : null}
              {goal.manual ? (
                <Field label="Progress so far">
                  <input
                    inputMode="decimal"
                    defaultValue={goal.manualCurrent ?? ''}
                    onBlur={(event) => void rally.saveGoal({ ...goal, manualCurrent: event.target.value === '' ? undefined : Number(event.target.value) })}
                  />
                </Field>
              ) : null}
            </article>
          )
        })}
      </section>
      <div className="chips">
        {GOAL_PRESETS.map((preset) => (
          <button key={preset.kind} type="button" className="chip" onClick={() => void add(preset.kind)}>{preset.label}</button>
        ))}
      </div>
      {adding ? <p className="muted">Added {adding}.</p> : null}
    </main>
  )

  async function add(kind: GoalKind) {
    const goal: Omit<Goal, 'id' | 'profileId' | 'programId' | 'createdAt' | 'updatedAt'> = {
      kind,
      title: GOAL_PRESETS.find((preset) => preset.kind === kind)?.label ?? 'Goal',
      direction: defaultDirection(kind),
      manual: kind === 'custom',
      target: kind === 'workouts_per_week' ? 3 : kind === 'steps' ? data?.settings.stepsTarget : undefined,
      targetTime: kind === 'bedtime' ? data?.settings.bedtimeTarget : undefined,
      perWeek: kind === 'bedtime' ? data?.settings.bedtimeNightsTarget : undefined,
      strict: kind === 'no_soda' ? data?.settings.strictSoda : undefined,
    }
    await rally.addGoal(goal)
    setAdding(kind)
  }
}
