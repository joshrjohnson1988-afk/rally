import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, Empty, Meter, Sheet, StatusPill } from '../components/ui.tsx'
import { addDays, formatShortDate, todayIso, weekEnd, weekStart, weekdayLong, weekdayShort } from '../domain/dates.ts'
import { deriveWeekGoals, evaluateWeekGoal } from '../domain/goals.ts'
import { goalFromInput, goalToInput, goalUnitLabel } from '../domain/goalEdit.ts'
import { summarizeWeek } from '../domain/weekStats.ts'
import { formatWater, formatWeight } from '../domain/units.ts'
import type { WeekGoal } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

export function WeekScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [offset, setOffset] = useState(0)
  const [editing, setEditing] = useState(false)
  const [checking, setChecking] = useState(false)
  const [drafts, setDrafts] = useState<WeekGoal[]>([])
  const [hits, setHits] = useState<Record<string, boolean>>({})
  const [notes, setNotes] = useState('')
  const today = todayIso()
  const anchor = data ? addDays(weekStart(today, data.settings.weekStartsOn), offset * 7) : today
  const stats = useMemo(() => (data ? summarizeWeek(data, anchor, today) : null), [data, anchor, today])
  if (!data || !stats || !data.program) {
    return <main className="page"><h1>Week</h1><Empty title="No challenge yet" body="Add one from Goals." /></main>
  }
  const plan = data.weeks.find((week) => week.weekStart === anchor)
  const indexLabel = `Week of ${formatShortDate(anchor)}`
  const closed = today > weekEnd(anchor)

  function openEditor() {
    const seeded = plan?.goals ?? deriveWeekGoals(data!.goals, Math.max(1, plan?.weekIndex ?? 1), data!.program?.lengthWeeks ?? 8, () => crypto.randomUUID())
    setDrafts(seeded)
    setEditing(true)
  }

  function openCheckIn() {
    const initial: Record<string, boolean> = {}
    for (const goal of plan?.goals ?? []) {
      const evaluation = evaluateWeekGoal(goal, data!, anchor, today)
      initial[goal.id] = goal.manual ? goal.checked : evaluation.status === 'hit'
    }
    setHits(initial)
    setNotes(plan?.checkIn?.notes ?? '')
    setChecking(true)
  }

  return (
    <main className="page">
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setOffset((value) => value - 1)}>‹</button>
        <div><h1>Week</h1><p className="kicker">{indexLabel}</p></div>
        <button type="button" className="icon-btn" aria-label="Next week" onClick={() => setOffset((value) => value + 1)} disabled={offset >= 0}>›</button>
      </header>
      <section className="stat-grid">
        <Stat label="Calories" value={stats.avgCalories != null ? stats.avgCalories.toLocaleString() : '—'} hint={`${stats.loggedFoodDays} days logged`} />
        <Stat label="Protein" value={stats.avgProtein != null ? `${stats.avgProtein}g` : '—'} hint="average" />
        <Stat label="Water" value={formatWater(stats.totalWaterMl, data.profile.units)} hint="total" />
        <Stat label="Soda" value={String(stats.sodaRegular)} hint={`${stats.sodaZero} zero`} />
        <Stat label="Workouts" value={String(stats.workoutDays)} hint={`${stats.workoutMinutes} min`} />
        <Stat label="Bedtime" value={`${stats.bedtimeHits}/${stats.bedtimeLogged || 0}`} hint="nights on time" />
        <Stat label="Night snacks" value={String(stats.nightSnacks)} hint="this week" />
        <Stat label="Steps" value={stats.avgSteps != null ? stats.avgSteps.toLocaleString() : '—'} hint={`${stats.stepDays} days`} />
      </section>
      {stats.weightFirst && stats.weightLast ? (
        <p className="muted">Weight {formatWeight(stats.weightFirst.weightKg, data.profile.units)} → {formatWeight(stats.weightLast.weightKg, data.profile.units)}</p>
      ) : null}
      <section>
        <h2>Night snacks</h2>
        <div className="bars">
          {stats.nightBars.map((bar) => (
            <div key={bar.date} className={bar.count ? 'bar-col has' : 'bar-col'}>
              <span style={{ height: `${bar.count ? Math.min(100, bar.count * 28 + 8) : 8}%` }} />
              <em>{weekdayShort(bar.date).slice(0, 1)}</em>
            </div>
          ))}
        </div>
      </section>
      <section className="stack">
        <header className="row-head">
          <h2>Goals</h2>
          <button type="button" className="text-btn" onClick={openEditor}>{plan ? 'Edit' : 'Set goals'}</button>
        </header>
        {plan?.checkIn ? <p className="muted">Checked in {formatShortDate(plan.checkIn.completedAt.slice(0, 10))}.</p> : null}
        {plan ? plan.goals.map((goal) => {
          const evaluation = evaluateWeekGoal(goal, data, anchor, today)
          const locked = plan.checkIn?.results.find((result) => result.goalId === goal.id)
          return (
            <article key={goal.id} className="goal-row">
              <div>
                <strong>{goal.title}</strong>
                <p>{locked?.detail || evaluation.detail}</p>
                <Meter value={evaluation.progress} status={evaluation.status} />
              </div>
              {goal.manual && !plan.checkIn ? (
                <button type="button" className={goal.checked ? 'pill is-hit' : 'pill'} onClick={() => void rally.toggleWeekGoal(plan.id, goal.id)}>{goal.checked ? 'Hit' : 'Check'}</button>
              ) : (
                <StatusPill status={locked ? (locked.hit ? 'locked-hit' : 'locked-miss') : evaluation.status} />
              )}
            </article>
          )
        }) : <Empty title="No goals for this week" body={`Weeks start on ${weekdayLong(data.settings.weekStartsOn)}. Set this one when you're ready.`} />}
        {plan && !plan.checkIn ? <Button tone="soft" onClick={openCheckIn}>{closed || today === weekEnd(anchor) ? 'Check in' : 'Check in early'}</Button> : null}
        {plan?.checkIn ? <Button tone="ghost" onClick={openCheckIn}>Edit check-in</Button> : null}
      </section>
      <Sheet open={editing} title="This week's goals" onClose={() => setEditing(false)}>
        <div className="stack">
          {drafts.map((goal, index) => (
            <article key={goal.id} className="card compact">
              <FieldLike label={goal.title} unit={goalUnitLabel(goal.kind, data.profile.units, goal.unit)}>
                {goal.kind === 'bedtime' ? (
                  <input type="time" value={goal.targetTime ?? '22:30'} onChange={(event) => updateDraft(index, { targetTime: event.target.value })} />
                ) : (
                  <input
                    inputMode="decimal"
                    value={goalToInput(goal.kind, goal.target, data.profile.units)}
                    onChange={(event) => updateDraft(index, { target: goalFromInput(goal.kind, event.target.value, data.profile.units) })}
                  />
                )}
              </FieldLike>
              <button type="button" className="text-btn" onClick={() => setDrafts((current) => current.filter((_, item) => item !== index))}>Remove</button>
            </article>
          ))}
          <Button tone="ghost" onClick={() => setDrafts((current) => [...current, { id: crypto.randomUUID(), kind: 'custom', title: 'Custom', direction: 'at_least', manual: true, checked: false }])}>Add a custom goal</Button>
          <Button onClick={() => { void rally.saveWeekGoals(anchor, drafts); setEditing(false) }}>Save week</Button>
        </div>
      </Sheet>
      <Sheet open={checking} title="Check in" onClose={() => setChecking(false)}>
        <div className="stack">
          {(plan?.goals ?? []).map((goal) => (
            <label key={goal.id} className="check">
              <input type="checkbox" checked={Boolean(hits[goal.id])} onChange={(event) => setHits((current) => ({ ...current, [goal.id]: event.target.checked }))} />
              {goal.title}
            </label>
          ))}
          <label className="field"><span>Note</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <Button onClick={() => {
            if (!plan) return
            void rally.saveCheckIn(plan.id, {
              completedAt: new Date().toISOString(),
              notes,
              results: plan.goals.map((goal) => {
                const evaluation = evaluateWeekGoal(goal, data, anchor, today)
                return { goalId: goal.id, hit: Boolean(hits[goal.id]), actual: evaluation.actual, detail: evaluation.detail }
              }),
            })
            setChecking(false)
          }}>Save check-in</Button>
        </div>
      </Sheet>
    </main>
  )

  function updateDraft(index: number, patch: Partial<WeekGoal>) {
    setDrafts((current) => current.map((goal, item) => (item === index ? { ...goal, ...patch } : goal)))
  }
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <article className="stat"><span>{label}</span><strong>{value}</strong><em>{hint}</em></article>
}

function FieldLike({ label, unit, children }: { label: string; unit?: string; children: ReactNode }) {
  return <label className="field"><span>{label}{unit ? ` (${unit})` : ''}</span>{children}</label>
}
