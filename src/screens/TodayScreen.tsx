import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon.tsx'
import { Card, ProgressBar, ProgressRing, SectionHeader, StatTile } from '../components/system.tsx'
import { DateStepper, Meter, StatusPill } from '../components/ui.tsx'
import { buildDashboard } from '../domain/dashboard.ts'
import { MEAL_LABEL } from '../domain/types.ts'
import { formatHourLabel } from '../domain/dates.ts'
import type { ProfileData } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

export function TodayScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [stepsOpen, setStepsOpen] = useState(false)
  const [steps, setSteps] = useState('')
  const model = useMemo(() => (data ? buildDashboard(data, rally.viewDate) : null), [data, rally.viewDate])
  if (!data || !model) return null
  const workoutToday = data.workouts.filter((workout) => workout.date === rally.viewDate)

  return (
    <main className="page">
      <header className="topbar">
        <div>
          <p className="brand">Rally</p>
          <p className="kicker">{model.weekLabel ?? 'No challenge yet'}</p>
        </div>
        <Link to="/settings" className="icon-btn" aria-label="Settings">
          <Icon name="more" />
        </Link>
      </header>
      <DateStepper date={rally.viewDate} onShift={rally.shiftDate} />
      <h1 className="greeting">{model.greeting}, <em>{data.profile.name}</em></h1>
      <section className="rings" aria-label="Today's targets">
        <ProgressRing tone="cal" label={model.calories.label} display={model.calories.display} sub={model.calories.sub} value={model.calories.value} max={model.calories.max} />
        <ProgressRing tone="pro" label={model.protein.label} display={model.protein.display} sub={model.protein.sub} value={model.protein.value} max={model.protein.max} />
        <ProgressRing tone="water" label={model.water.label} display={model.water.display} sub={model.water.sub} value={model.water.value} max={model.water.max} />
      </section>
      <PlannedToday data={data} date={rally.viewDate} onEat={(planId, mealId) => void rally.logPlannedMeal(planId, mealId)} />
      <section className="tile-grid">
        <article className={model.sodaRegular > 0 ? 'tile hot' : 'tile good'}>
          <header><span>Soda</span><strong>{model.sodaRegular}</strong></header>
          <p>{model.sodaRegular === 0 ? 'Regular is at zero.' : 'Streak resets on a regular soda.'}</p>
          <div className="pair">
            <button type="button" data-testid="soda-regular" onClick={() => void rally.addDrink('soda')}>+ Regular</button>
            <button type="button" data-testid="soda-zero" onClick={() => void rally.addDrink('soda-zero')}>+ Zero</button>
          </div>
          {model.sodaZero > 0 ? <small>{model.sodaZero} zero{model.strictSoda ? ' · counts against the streak' : ' · streak still safe'}</small> : null}
        </article>
        <article className={model.workout?.done ? 'tile good' : 'tile'}>
          <header><span>Move</span><strong>{model.workout?.done ? 'Done' : 'Open'}</strong></header>
          <p>{workoutToday.length ? `${model.workout?.minutes} min · ${model.workout?.label}` : 'A walk counts.'}</p>
          {model.workout?.done ? <Link to="/move" className="text-link">Add another</Link> : (
            <button type="button" data-testid="quick-walk" onClick={() => void rally.addWorkout({ type: 'walk', minutes: 30 })}>Log a 30 min walk</button>
          )}
        </article>
        <article className="tile wide">
          <header><span>Steps</span><strong>{model.steps.toLocaleString()}</strong></header>
          <p>Aim {model.stepsTarget.toLocaleString()}</p>
          <ProgressBar value={model.steps / Math.max(1, model.stepsTarget)} tone="activity" label="Steps" />
          <button type="button" onClick={() => { setSteps(model.steps ? String(model.steps) : ''); setStepsOpen(true) }}>Update steps</button>
        </article>
        <article className="tile">
          <header><span>Water</span><Icon name="drop" /></header>
          <div className="pair">
            {(data.profile.units === 'us' ? [8, 16] : [250, 500]).map((amount) => (
              <button key={amount} type="button" data-testid={amount === 8 || amount === 250 ? 'water-add' : undefined} onClick={() => void rally.addDrink('water', { amountMl: data.profile.units === 'us' ? amount * 29.5735295625 : amount })}>
                +{amount}{data.profile.units === 'us' ? ' oz' : ' ml'}
              </button>
            ))}
          </div>
        </article>
      </section>
      <section className="streaks" aria-label="Streaks">
        <StatTile label="Soda-free days" value={String(model.streaks.soda)} tone="lime" />
        <StatTile label="Workout weeks" value={String(model.streaks.workouts)} tone="activity" />
        <StatTile label="Bedtime nights" value={String(model.streaks.bedtime)} tone="water" />
      </section>
      <Card>
        <SectionHeader
          title="Night snacks"
          action={<span className={model.nightSnacks ? 'pill is-miss' : 'pill is-hit'}>{model.nightSnacks}</span>}
        />
        <p className="muted">{model.nightSnackLabel}. Logging earlier for a past day does not count.</p>
      </Card>
      <section>
        <header className="row-head">
          <h2>This week</h2>
          {!model.hasWeekPlan ? <Link to="/week">Set goals</Link> : <Link to="/week">Week</Link>}
        </header>
        {model.checkInDue ? <Link className="banner" to="/week">Check-in day. Close the week.</Link> : null}
        {!model.hasWeekPlan ? <p className="muted">No goals saved for this week yet.</p> : null}
        <div className="stack">
          {model.weekGoals.map(({ goal, evaluation, lockedHit }) => (
            <article key={goal.id} className="goal-row">
              <div>
                <strong>{goal.title}</strong>
                <p>{evaluation.detail}</p>
                <Meter value={evaluation.progress} status={evaluation.status} />
              </div>
              <StatusPill status={lockedHit == null ? evaluation.status : lockedHit ? 'locked-hit' : 'locked-miss'} />
            </article>
          ))}
        </div>
      </section>
      <section>
        <header className="row-head"><h2>Today</h2><Link to="/eat">Add food</Link></header>
        {model.meals.map((group) => (
          <div key={group.meal} className="meal-line">
            <span>{MEAL_LABEL[group.meal]}</span>
            <em>{group.items.length ? group.items.map((item) => item.name).join(', ') : 'Nothing yet'}</em>
            <strong>{group.calories ? group.calories : ''}</strong>
          </div>
        ))}
      </section>
      {model.overall.length ? (
        <section>
          <header className="row-head"><h2>Overall</h2><Link to="/goals">Goals</Link></header>
          {model.overall.slice(0, 4).map(({ goal, evaluation }) => (
            <article key={goal.id} className="goal-row">
              <div>
                <strong>{goal.title}</strong>
                <p>{evaluation.detail}</p>
                <Meter value={evaluation.progress} />
              </div>
            </article>
          ))}
        </section>
      ) : null}
      {stepsOpen ? (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault()
            void rally.setSteps(Number(steps) || 0)
            setStepsOpen(false)
          }}
        >
          <FieldSteps steps={steps} setSteps={setSteps} onClose={() => setStepsOpen(false)} />
        </form>
      ) : null}
      <p className="fine">After {formatHourLabel(data.settings.nightSnackHour)} counts as a night snack when you log it the same day.</p>
    </main>
  )
}

function PlannedToday({ data, date, onEat }: { data: ProfileData; date: string; onEat: (planId: string, mealId: string) => void }) {
  const imported = data.mealPlans.find((plan) => plan.generatorId === 'import' && plan.days.some((day) => day.date === date))
  const plan = imported ?? data.mealPlans.find((item) => item.days.some((day) => day.date === date))
  const meals = plan?.days.find((day) => day.date === date)?.meals ?? []
  if (!meals.length) return null
  return (
    <section className="card">
      <header className="row-head">
        <h2>Today's meals</h2>
        <Link to="/plan">{plan?.generatorId === 'import' ? 'Plan' : 'Suggested'}</Link>
      </header>
      {meals.map((meal) => {
        const eaten = data.foods.some((food) => food.date === date && food.name === meal.name)
        return (
          <article key={meal.id} className="plan-meal">
            <div>
              <span>{MEAL_LABEL[meal.slot]}</span>
              <strong>{meal.name}</strong>
              <p>{meal.portion}</p>
              <p className="muted">{meal.calories} cal · {meal.protein}g protein</p>
            </div>
            <button type="button" data-testid="ate-this" disabled={eaten} onClick={() => onEat(plan!.id, meal.id)}>{eaten ? 'Ate' : 'Ate this'}</button>
          </article>
        )
      })}
    </section>
  )
}

function FieldSteps({ steps, setSteps, onClose }: { steps: string; setSteps: (value: string) => void; onClose: () => void }) {
  return (
    <div className="card">
      <label className="field">
        <span>Steps today</span>
        <input inputMode="numeric" value={steps} onChange={(event) => setSteps(event.target.value)} autoFocus />
      </label>
      <div className="pair">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit">Save</button>
      </div>
    </div>
  )
}
