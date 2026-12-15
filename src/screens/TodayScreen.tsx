import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon, Wordmark } from '../components/Icon.tsx'
import { Sparkline } from '../components/Sparkline.tsx'
import { ProgressBar, ProgressRing } from '../components/system.tsx'
import { Sheet } from '../components/ui.tsx'
import { todayIso } from '../domain/dates.ts'
import { formatShortDate } from '../domain/dates.ts'
import { MEAL_LABEL } from '../domain/types.ts'
import type { ProfileData } from '../domain/types.ts'
import { loggedCalories } from '../domain/food.ts'
import { buildToday } from '../domain/today.ts'
import { formatWater, formatWeight } from '../domain/units.ts'
import { useRally } from '../state/store.tsx'
import { VoiceButton } from '../components/VoiceButton.tsx'
import { VOICE_ARM, VOICE_COST, VOICE_PENDING } from '../capture/voice.ts'
import { consentKey } from '../capture/client.ts'

export function TodayScreen() {
  const navigate = useNavigate()
  const rally = useRally()
  const data = rally.bundle
  const [quick, setQuick] = useState(false)
  const [steps, setSteps] = useState('')
  const model = useMemo(() => (data ? buildToday(data, rally.viewDate) : null), [data, rally.viewDate])
  if (!data || !model) return null
  const units = data.profile.units
  const waterAdd = units === 'us' ? 8 * 29.5735295625 : 250
  const today = todayIso()

  return (
    <main className="page today">
      <header className="topbar today-head">
        <Wordmark />
        <div className="date-pill" aria-label="Date">
          <button type="button" aria-label="Previous day" onClick={() => rally.shiftDate(-1)}>‹</button>
          <span>{rally.viewDate === today ? 'Today' : formatShortDate(rally.viewDate)}</span>
          <button type="button" aria-label="Next day" onClick={() => rally.shiftDate(1)} disabled={rally.viewDate >= today}>›</button>
        </div>
      </header>
      <h1 className="greeting">{model.greeting}, <em>{data.profile.name}</em></h1>
      <VoiceButton
        gate={() => {
          if (localStorage.getItem(consentKey(data.profile.id)) === 'yes') return true
          sessionStorage.setItem(VOICE_ARM, '1')
          navigate('/capture')
          return false
        }}
        onText={(text, cost) => {
          sessionStorage.setItem(VOICE_PENDING, text)
          if (cost != null) sessionStorage.setItem(VOICE_COST, String(cost))
          navigate('/capture')
        }}
      />
      <ChallengeCard model={model} units={units} />
      <Link to="/eat" className="hero-card nutrition-hero" aria-label="Open nutrition">
        <div>
          <p className="kicker">Calories</p>
          <ProgressRing
            hero
            tone="cal"
            label="Calories"
            display={loggedCalories([{ calories: model.eaten.calories }]).toLocaleString()}
            sub={model.remainingCalories >= 0 ? `${model.remainingCalories.toLocaleString()} left` : `${Math.abs(model.remainingCalories).toLocaleString()} over`}
            value={model.eaten.calories}
            max={model.calories.max}
          />
          <p className="muted" style={{ textAlign: 'center' }}>of {Math.round(model.calories.max).toLocaleString()}</p>
        </div>
        <div className="macro-row">
          <Macro label="Protein" grams={model.eaten.protein} target={data.settings.proteinTargetG} tone="protein" icon="beef" />
          <Macro label="Carbs" grams={model.eaten.carbs} target={data.settings.carbsTargetG} tone="carbs" icon="wheat" />
          <Macro label="Fat" grams={model.eaten.fat} target={data.settings.fatTargetG} tone="fat" icon="drop" />
        </div>
      </Link>
      <section className="metric-grid" aria-label="Activity">
        <Metric
          tone="water"
          icon="drop"
          label="Water"
          value={formatWater(model.water.value, units)}
          target={formatWater(model.water.max, units)}
          progress={model.water.value / Math.max(1, model.water.max)}
          done={model.water.value >= model.water.max}
          onAdd={() => void rally.addDrink('water', { amountMl: waterAdd })}
          addLabel="Add water"
          testId="water-add"
        />
        <Metric
          tone="activity"
          icon="steps"
          label="Steps"
          value={model.steps.toLocaleString()}
          target={model.stepsTarget.toLocaleString()}
          progress={model.steps / Math.max(1, model.stepsTarget)}
          done={model.steps >= model.stepsTarget && model.stepsTarget > 0}
          onAdd={() => { setSteps(model.steps ? String(model.steps) : ''); setQuick(true) }}
          addLabel="Update steps"
          testId="steps-add"
        />
        <Metric
          tone="activity"
          icon="move"
          label="Move"
          value={`${model.workout?.minutes ?? 0}m`}
          target={model.workout?.done ? model.workout.label : 'Not logged'}
          progress={model.workout?.done ? 1 : 0}
          done={Boolean(model.workout?.done)}
          onAdd={() => void rally.addWorkout({ type: 'walk', minutes: 30 })}
          addLabel="Log a 30 minute walk"
          testId="quick-walk"
        />
      </section>
      <div className="soda-row">
        <span>Regular <strong>{model.sodaRegular}</strong></span>
        <button type="button" className="btn btn-soft" data-testid="soda-regular" onClick={() => void rally.addDrink('soda')}>+ Regular</button>
        <span>Zero <strong>{model.sodaZero}</strong></span>
        <button type="button" className="btn btn-soft" data-testid="soda-zero" onClick={() => void rally.addDrink('soda-zero')}>+ Zero</button>
      </div>
      <Link to="/progress" className="hero-card">
        <header className="row-head"><h2>Weight</h2><Icon name="chevron" size={18} /></header>
        <div className="weight-readout" data-testid="today-weight">
          <p className="hero-number"><strong>{model.weight.currentKg != null ? formatWeight(model.weight.currentKg, units) : 'No weigh-in'}</strong></p>
          {model.weight.changeKg != null ? <p className="weight-change">{weightChangeLabel(model.weight.changeKg, units)}</p> : null}
        </div>
        {model.weight.points.length < 2 ? (
          <p className="muted">{model.weight.points.length === 0 ? 'No weigh-in yet.' : 'One weigh-in so far. A trend needs a second.'}</p>
        ) : (
          <Sparkline points={model.weight.points} units={units} />
        )}
        <div className="stat-chips">
          <span>Start {model.weight.startKg != null ? formatWeight(model.weight.startKg, units) : '—'}</span>
          <span>Now {model.weight.currentKg != null ? formatWeight(model.weight.currentKg, units) : '—'}</span>
          <span>Goal {model.weight.goalKg != null ? formatWeight(model.weight.goalKg, units) : '—'}</span>
        </div>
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
      <section className="hero-card focus-card">
        <span className="icon-chip protein" aria-hidden><Icon name="check" size={16} /></span>
        <div style={{ flex: 1 }}>
          <header className="row-head">
            <h2>Today's focus</h2>
            <span className="pill">Rule-based</span>
          </header>
          {model.focus.map((item) => (
            <p key={item.title}><strong>{item.title}.</strong> <span className="muted">{item.detail}</span></p>
          ))}
        </div>
        <Icon name="chevron" size={18} />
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
      <Sheet open={quick} title="Steps" onClose={() => setQuick(false)}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void rally.setSteps(Number(steps) || 0)
            setQuick(false)
          }}
        >
          <label className="field">
            <span>Steps today</span>
            <input inputMode="numeric" data-testid="steps-input" value={steps} onChange={(event) => setSteps(event.target.value)} />
          </label>
          <button type="submit" className="btn" data-testid="save-steps">Save steps</button>
        </form>
      </Sheet>
    </main>
  )
}

function weightChangeLabel(changeKg: number, units: 'us' | 'metric'): string {
  if (Math.abs(changeKg) < 0.05) return 'No change since start'
  const sign = changeKg > 0 ? '+' : '−'
  return `${sign}${formatWeight(Math.abs(changeKg), units)} since start`
}

function ChallengeCard({ model, units }: { model: NonNullable<ReturnType<typeof buildToday>>; units: 'us' | 'metric' }) {
  const challenge = model.challenge
  if (!challenge) return <p className="muted">No challenge yet. Add one from Goals.</p>
  const pct = Math.round(challenge.progress * 100)
  return (
    <section className="hero-card challenge-card">
      <header className="row-head">
        <span className="chip-flame">Soda-free streak: {model.streaks.soda} day{model.streaks.soda === 1 ? '' : 's'}</span>
        <strong>{challenge.ended ? 'Time elapsed' : challenge.started ? `Week ${challenge.weekIndex} of ${challenge.lengthWeeks}` : 'Not started'}</strong>
        <span>{challenge.started || challenge.ended ? `${pct}%` : ''}</span>
      </header>
      <p className="muted">{challenge.dayIndex == null ? 'Has not started' : `Day ${challenge.dayIndex} of ${challenge.totalDays}`} · time elapsed, not pounds lost</p>
      {model.weight.startKg != null && model.weight.currentKg != null && model.weight.goalKg != null ? (
        <p>Goal progress: {formatWeight(Math.abs(model.weight.startKg - model.weight.currentKg), units)} of {formatWeight(Math.abs(model.weight.startKg - model.weight.goalKg), units)} changed</p>
      ) : null}
      <ProgressBar value={challenge.progress} label="Elapsed challenge time" />
      <div className="milestone-row" aria-hidden="true">
        {challenge.milestones.map((mark) => <i key={mark.week} className={mark.reached ? 'on' : ''} />)}
      </div>
    </section>
  )
}

function Macro({
  label,
  grams,
  target,
  tone,
  icon,
}: {
  label: string
  grams: number
  target?: number
  tone: 'protein' | 'carbs' | 'fat'
  icon: 'beef' | 'wheat' | 'drop'
}) {
  const max = target && target > 0 ? target : Math.max(grams, 1)
  return (
    <div className="macro-line">
      <span className={`icon-chip ${tone}`}><Icon name={icon} size={18} /></span>
      <div>
        <p><span>{label}</span><span>{Math.round(grams)}g{target ? ` / ${Math.round(target)}g` : ''}</span></p>
        <ProgressBar value={grams / max} tone={tone === 'carbs' ? 'activity' : tone} label={label} />
      </div>
    </div>
  )
}

function Metric({
  tone,
  icon,
  label,
  value,
  target,
  progress,
  done,
  onAdd,
  addLabel,
  testId,
}: {
  tone: 'water' | 'activity'
  icon: 'drop' | 'steps' | 'move'
  label: string
  value: string
  target: string
  progress: number
  done: boolean
  onAdd: () => void
  addLabel: string
  testId?: string
}) {
  return (
    <article className={`metric-card tone-${tone}`}>
      {done ? <span className="check-badge" aria-label="Complete"><Icon name="check" size={12} /></span> : null}
      <Icon name={icon} size={16} />
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <span className="muted">/ {target}</span>
      <ProgressBar value={progress} tone={tone === 'water' ? 'water' : 'activity'} label={label} />
      <button type="button" className="icon-plus" data-testid={testId} aria-label={addLabel} onClick={onAdd}>+</button>
    </article>
  )
}

function PlannedToday({ data, date, onEat }: { data: ProfileData; date: string; onEat: (planId: string, mealId: string) => void }) {
  const imported = data.mealPlans.find((plan) => plan.generatorId === 'import' && plan.days.some((day) => day.date === date))
  const plan = imported ?? data.mealPlans.find((item) => item.days.some((day) => day.date === date))
  const meals = plan?.days.find((day) => day.date === date)?.meals ?? []
  if (!meals.length) return null
  return (
    <section className="hero-card">
      <header className="row-head"><h2>Planned meals</h2><Link className="text-link" to="/plan">Plan</Link></header>
      {meals.map((meal) => {
        const eaten = data.foods.some((food) => food.date === date && food.name === meal.name)
        return (
          <div key={meal.id} className="habit">
            <div>
              <strong>{meal.name}</strong>
              <p className="muted">{MEAL_LABEL[meal.slot]} · {meal.calories} cal</p>
            </div>
            <button type="button" className="icon-plus" data-testid="ate-this" disabled={eaten} onClick={() => onEat(plan!.id, meal.id)}>{eaten ? '✓' : '+'}</button>
          </div>
        )
      })}
    </section>
  )
}
