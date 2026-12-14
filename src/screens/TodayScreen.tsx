import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, Wordmark } from '../components/Icon.tsx'
import { Sparkline } from '../components/Sparkline.tsx'
import { ProgressBar, ProgressRing } from '../components/system.tsx'
import { DateStepper, Sheet } from '../components/ui.tsx'
import { MEAL_LABEL } from '../domain/types.ts'
import type { ProfileData } from '../domain/types.ts'
import { buildToday } from '../domain/today.ts'
import { formatWater, formatWeight } from '../domain/units.ts'
import { useRally } from '../state/store.tsx'

export function TodayScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [quick, setQuick] = useState<'steps' | null>(null)
  const [steps, setSteps] = useState('')
  const model = useMemo(() => (data ? buildToday(data, rally.viewDate) : null), [data, rally.viewDate])
  if (!data || !model) return null
  const units = data.profile.units

  return (
    <main className="page today">
      <header className="topbar">
        <Wordmark />
      </header>
      <h1 className="greeting">{model.greeting}, <em>{data.profile.name}</em></h1>
      <DateStepper date={rally.viewDate} onShift={rally.shiftDate} />
      <ChallengeCard model={model} />
      <Link to="/eat" className="hero-card hero-split" aria-label="Open nutrition">
        <ProgressRing
          tone="cal"
          label="Calories"
          display={Math.round(model.eaten.calories).toLocaleString()}
          sub={`${model.remainingCalories >= 0 ? model.remainingCalories.toLocaleString() : Math.abs(model.remainingCalories).toLocaleString()} ${model.remainingCalories >= 0 ? 'left' : 'over'}`}
          value={model.eaten.calories}
          max={model.calories.max}
        />
        <div className="macro-row">
          <Macro label="Protein" grams={model.eaten.protein} max={model.protein.max} tone="protein" />
          <Macro label="Carbs" grams={model.eaten.carbs} max={Math.max(1, model.calories.max / 4)} tone="water" />
          <Macro label="Fat" grams={model.eaten.fat} max={Math.max(1, model.calories.max / 9)} tone="activity" />
        </div>
      </Link>
      <section className="metric-grid" aria-label="Activity">
        <article className="metric-card tone-water">
          <header><span><Icon name="drop" size={18} /> Water</span><strong>{formatWater(model.water.value, units)}</strong></header>
          <p className="muted">of {formatWater(model.water.max, units)}</p>
          <ProgressBar value={model.water.value / Math.max(1, model.water.max)} tone="water" label="Water" />
          <div className="pair">
            <button type="button" className="quick-add" data-testid="water-add" onClick={() => void rally.addDrink('water', { amountMl: units === 'us' ? 8 * 29.5735295625 : 250 })}>+{units === 'us' ? '8 oz' : '250 ml'}</button>
          </div>
        </article>
        <article className="metric-card">
          <header><span><Icon name="steps" size={18} /> Steps</span><strong>{model.steps.toLocaleString()}</strong></header>
          <p className="muted">of {model.stepsTarget.toLocaleString()}</p>
          <ProgressBar value={model.steps / Math.max(1, model.stepsTarget)} tone="activity" label="Steps" />
          <button type="button" className="quick-add" onClick={() => { setSteps(model.steps ? String(model.steps) : ''); setQuick('steps') }}>Update</button>
        </article>
        <article className="metric-card tone-activity">
          <header><span><Icon name="move" size={18} /> Move</span><strong>{model.workout?.minutes ?? 0}m</strong></header>
          <p className="muted">{model.workout?.done ? model.workout.label : 'Not logged'}</p>
          <ProgressBar value={model.workout?.done ? 1 : 0} tone="activity" label="Movement" />
          <button type="button" className="quick-add" data-testid="quick-walk" onClick={() => void rally.addWorkout({ type: 'walk', minutes: 30 })}>+ 30 min walk</button>
        </article>
        <article className="metric-card">
          <header><span><Icon name="flame" size={18} /> Soda</span><strong>{model.sodaRegular}</strong></header>
          <p className="muted">{model.sodaRegular === 0 ? 'None today' : 'Counts against the goal'}</p>
          <div className="pair">
            <button type="button" className="quick-add" data-testid="soda-regular" onClick={() => void rally.addDrink('soda')}>+1</button>
            <button type="button" className="quick-add" data-testid="soda-zero" onClick={() => void rally.addDrink('soda-zero')}>Zero</button>
          </div>
        </article>
      </section>
      <Link to="/progress" className="hero-card">
        <header className="row-head"><h2>Weight</h2><span className="muted">Progress</span></header>
        {model.weight.points.length < 2 ? (
          <p className="muted">Log at least two weigh-ins. A single number is not a trend.</p>
        ) : (
          <>
            <p>
              <strong>{model.weight.currentKg != null ? formatWeight(model.weight.currentKg, units) : '—'}</strong>
              <span className="muted"> {model.weight.changeKg != null ? `${model.weight.changeKg > 0 ? '+' : ''}${formatWeight(model.weight.changeKg, units)} from start` : ''}</span>
            </p>
            <p className="muted">
              Start {model.weight.startKg != null ? formatWeight(model.weight.startKg, units) : '—'}
              {model.weight.goalKg != null ? ` · Goal ${formatWeight(model.weight.goalKg, units)}` : ''}
            </p>
            <Sparkline points={model.weight.points} units={units} />
          </>
        )}
      </Link>
      <section className="hero-card">
        <h2>Daily habits</h2>
        {model.habits.map((habit) => (
          <div key={habit.id} className="habit">
            <div>
              <strong>{habit.label}</strong>
              <p className="muted">{habit.detail}</p>
            </div>
            <span className={habit.done ? 'pill is-hit' : 'pill'}>{habit.done ? 'Done' : 'Open'}</span>
          </div>
        ))}
      </section>
      <section className="hero-card">
        <header className="row-head">
          <h2>Today's focus</h2>
          <span className="pill">Rule-based</span>
        </header>
        {model.focus.map((item) => (
          <p key={item.title}><strong>{item.title}.</strong> <span className="muted">{item.detail}</span></p>
        ))}
      </section>
      <section className="hero-card">
        <h2>Recent</h2>
        {model.timeline.length === 0 ? <p className="muted">Meals, drinks, workouts, and measurements show up here after you log them.</p> : model.timeline.map((event) => (
          <div key={event.id} className="habit">
            <div><strong>{event.title}</strong><p className="muted">{event.detail}</p></div>
          </div>
        ))}
      </section>
      <PlannedToday data={data} date={rally.viewDate} onEat={(planId, mealId) => void rally.logPlannedMeal(planId, mealId)} />
      <Sheet open={quick === 'steps'} title="Steps" onClose={() => setQuick(null)}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void rally.setSteps(Number(steps) || 0)
            setQuick(null)
          }}
        >
          <label className="field">
            <span>Steps today</span>
            <input inputMode="numeric" value={steps} onChange={(event) => setSteps(event.target.value)} />
          </label>
          <button type="submit" className="btn">Save steps</button>
        </form>
      </Sheet>
    </main>
  )
}

function ChallengeCard({ model }: { model: NonNullable<ReturnType<typeof buildToday>> }) {
  const challenge = model.challenge
  if (!challenge) return <p className="muted">No challenge yet. Add one from Goals.</p>
  return (
    <section className="hero-card">
      <header className="row-head">
        <h2>{challenge.name}</h2>
        <span className="muted">{challenge.ended ? 'Complete' : challenge.started ? `Week ${challenge.weekIndex} of ${challenge.lengthWeeks}` : 'Not started'}</span>
      </header>
      {challenge.started || challenge.ended ? (
        <p className="muted">Day {challenge.dayIndex} of {challenge.totalDays}</p>
      ) : (
        <p className="muted">{model.weekLabel}</p>
      )}
      <ProgressBar value={challenge.progress} label="Challenge progress" />
      <div className="milestone-row" aria-label="Weeks">
        {challenge.milestones.map((mark) => <i key={mark.week} className={mark.reached ? 'on' : ''} title={`Week ${mark.week}`} />)}
      </div>
    </section>
  )
}

function Macro({ label, grams, max, tone }: { label: string; grams: number; max: number; tone: 'protein' | 'water' | 'activity' }) {
  return (
    <div>
      <p><span>{label}</span><span>{Math.round(grams)} g</span></p>
      <ProgressBar value={grams / Math.max(1, max)} tone={tone} label={label} />
    </div>
  )
}

function PlannedToday({ data, date, onEat }: { data: ProfileData; date: string; onEat: (planId: string, mealId: string) => void }) {
  const imported = data.mealPlans.find((plan) => plan.generatorId === 'import' && plan.days.some((day) => day.date === date))
  const plan = imported ?? data.mealPlans.find((item) => item.days.some((day) => day.date === date))
  const meals = plan?.days.find((day) => day.date === date)?.meals ?? []
  if (!meals.length) return null
  return (
    <section className="hero-card">
      <header className="row-head"><h2>Planned meals</h2><Link to="/plan">Plan</Link></header>
      {meals.map((meal) => {
        const eaten = data.foods.some((food) => food.date === date && food.name === meal.name)
        return (
          <div key={meal.id} className="habit">
            <div>
              <strong>{meal.name}</strong>
              <p className="muted">{MEAL_LABEL[meal.slot]} · {meal.calories} cal</p>
            </div>
            <button type="button" className="quick-add" data-testid="ate-this" disabled={eaten} onClick={() => onEat(plan!.id, meal.id)}>{eaten ? 'Ate' : 'Ate this'}</button>
          </div>
        )
      })}
    </section>
  )
}
