import { useMemo, useState } from 'react'
import { formatHeight, formatLength, formatWater, formatWeight, mlToOz } from '../domain/units.ts'
import { materializeSetup } from '../import/setup.ts'
import type { Goal, MeasurementEntry, Units } from '../domain/types.ts'
import { Button } from '../components/ui.tsx'
import { useRally } from '../state/store.tsx'

export function ImportScreen() {
  const rally = useRally()
  const pending = rally.pending
  const [error, setError] = useState('')
  const made = useMemo(() => {
    if (!pending) return null
    try {
      return materializeSetup(pending)
    } catch (caught) {
      return caught instanceof Error ? caught.message : 'Could not read that setup.'
    }
  }, [pending])

  if (!pending) return null
  if (typeof made === 'string' || !made) {
    return (
      <main className="page onboard">
        <p className="brand">Rally</p>
        <h1>That setup didn't apply</h1>
        <p className="error">{made || error}</p>
        <Button onClick={rally.clearPending}>Close</Button>
      </main>
    )
  }

  const units = made.profile.units
  return (
    <main className="page onboard">
      <p className="brand">Rally</p>
      <h1>Apply this setup?</h1>
      <p className="lede">Nothing is saved until you confirm. Logs already on this phone stay put if you update the current profile.</p>
      <article className="card">
        <h2>{made.profile.name}</h2>
        <p>{made.profile.age} · {made.profile.sex} · {formatHeight(made.profile.heightCm, units)} · {formatWeight(made.weight.weightKg, units)}</p>
        <p>{made.profile.activityLevel} activity{made.profile.dietaryNeeds.length ? ` · ${made.profile.dietaryNeeds.join(', ')}` : ''}</p>
        <p className="strong">{made.program.name} · {made.program.lengthWeeks} weeks from {made.program.startDate}</p>
        <p>{made.settings.calorieTarget.toLocaleString()} cal · {made.settings.proteinTargetG} g protein · {formatWater(made.settings.waterTargetMl, units)} water</p>
        <ul className="plain">
          {made.goals.map((goal) => <li key={goal.id}>{describeGoal(goal, units)}</li>)}
        </ul>
        {made.measurement ? <p>Body check-in {made.measurement.date}: {describeCheckIn(made.weight.weightKg, made.measurement, units)}</p> : null}
        {made.mealPlans.length ? <p>{made.mealPlans.map((plan) => `Meal plan week of ${plan.weekStart}: ${plan.days.reduce((sum, day) => sum + day.meals.length, 0)} meals`).join('. ')}. Logs stay. A repeat week replaces that week only.</p> : null}
      </article>
      {error ? <p className="error">{error}</p> : null}
      <div className="actions column">
        <Button testId="import-apply" onClick={() => apply('create')}>Save as a new profile</Button>
        {rally.profiles.length > 0 ? <Button tone="ghost" onClick={() => apply('update')}>Update {rally.bundle?.profile.name ?? 'current profile'}</Button> : null}
        <Button tone="ghost" onClick={rally.clearPending}>Cancel</Button>
      </div>
    </main>
  )

  async function apply(mode: 'create' | 'update') {
    try {
      setError('')
      await rally.applyPending(mode)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not apply that setup.')
    }
  }
}

function describeCheckIn(weightKg: number, measurement: MeasurementEntry, units: Units): string {
  const parts = [formatWeight(weightKg, units)]
  const lengths: [string, number | undefined][] = [
    ['waist', measurement.waistCm],
    ['chest', measurement.chestCm],
    ['hips', measurement.hipsCm],
    ['neck', measurement.neckCm],
    ['arm', measurement.armCm],
    ['thigh', measurement.thighCm],
  ]
  for (const [label, value] of lengths) {
    if (value != null) parts.push(`${label} ${formatLength(value, units)}`)
  }
  return parts.join(' · ')
}

function describeGoal(goal: Goal, units: Units): string {
  if (goal.kind === 'weight' && goal.target != null) return `${goal.title}: ${formatWeight(goal.target, units)}${goal.horizonWeeks ? ` over ${goal.horizonWeeks} weeks` : ''}`
  if (goal.kind === 'bedtime') return `${goal.title}: ${goal.perWeek ?? 5} nights`
  if (goal.kind === 'workouts_per_week') return `${goal.title}: ${goal.minimum && goal.minimum !== goal.target ? `${goal.minimum}–${goal.target}` : goal.target} days`
  if (goal.kind === 'no_soda') return `${goal.title}${goal.strict ? ' (including zero-sugar)' : ''}`
  if (goal.kind === 'water' && goal.target != null) return `${goal.title}: ${Math.round(units === 'us' ? mlToOz(goal.target) : goal.target)} ${units === 'us' ? 'oz' : 'ml'}`
  if (goal.manual) return `${goal.title}${goal.target != null ? `: ${goal.target} ${goal.unit ?? ''}`.trim() : ''}`
  if (goal.target != null) return `${goal.title}: ${Math.round(goal.target)}`
  return goal.title
}
