import { useMemo, useState } from 'react'
import { ACTIVITY_LEVELS, suggestCalories, suggestProtein, suggestWaterMl } from '../domain/nutrition.ts'
import { GOAL_PRESETS, defaultDirection } from '../domain/goals.ts'
import type { ActivityLevel, GoalKind, Sex, Units } from '../domain/types.ts'
import { ftInToCm, lbToKg, mlToOz, ozToMl, roundTo } from '../domain/units.ts'
import type { SetupFile, SetupGoal } from '../import/setup.ts'
import { weekdayLong } from '../domain/dates.ts'
import { todayIso } from '../domain/dates.ts'
import { isStandaloneDisplay } from '../import/url.ts'
import { backupSummary, restoreSummaryText } from '../data/backup.ts'
import { Button, Field } from '../components/ui.tsx'
import { useRally } from '../state/store.tsx'

const DIETS = ['gluten-free', 'dairy-free', 'vegetarian', 'vegan', 'pescatarian', 'nut-free', 'egg-free', 'soy-free', 'low-carb']

export function OnboardingScreen() {
  const rally = useRally()
  const [step, setStep] = useState(0)
  const [units, setUnits] = useState<Units>(navigator.language === 'en-US' ? 'us' : 'metric')
  const [name, setName] = useState('')
  const [sex, setSex] = useState<Sex | ''>('')
  const [age, setAge] = useState('')
  const [feet, setFeet] = useState('')
  const [inches, setInches] = useState('')
  const [heightCm, setHeightCm] = useState('')
  const [weight, setWeight] = useState('')
  const [activity, setActivity] = useState<ActivityLevel | ''>('')
  const [diets, setDiets] = useState<string[]>([])
  const [allergies, setAllergies] = useState('')
  const [preferences, setPreferences] = useState('')
  const [programName, setProgramName] = useState('My challenge')
  const [weeks, setWeeks] = useState('8')
  const [startDate, setStartDate] = useState(todayIso())
  const [weekStartsOn, setWeekStartsOn] = useState(1)
  const [checkIn, setCheckIn] = useState(0)
  const [goals, setGoals] = useState<SetupGoal[]>([])
  const [calories, setCalories] = useState('')
  const [protein, setProtein] = useState('')
  const [water, setWater] = useState('')
  const [error, setError] = useState('')
  const [setupCode, setSetupCode] = useState('')
  const [clipboardError, setClipboardError] = useState('')
  const standalone = isStandaloneDisplay()

  const suggestion = useMemo(() => {
    if (!sex || !activity) return null
    const kg = units === 'us' ? lbToKg(Number(weight) || 0) : Number(weight) || 0
    const cm = units === 'us' ? ftInToCm(Number(feet) || 0, Number(inches) || 0) : Number(heightCm) || 0
    if (kg <= 0 || cm <= 0) return null
    const loss = goals.find((goal) => goal.kind === 'weight' && goal.direction !== 'increase' && goal.target && goal.start)
    const toKg = (value: number, unit?: string) => (unit === 'kg' || (unit !== 'lb' && units === 'metric') ? value : lbToKg(value))
    return suggestCalories({
      sex,
      weightKg: kg,
      heightCm: cm,
      age: Number(age) || 30,
      activity,
      weightGoal: loss?.target != null && loss.start != null
        ? {
            direction: loss.direction ?? 'decrease',
            startKg: toKg(loss.start, loss.unit),
            targetKg: toKg(loss.target, loss.unit),
            weeks: loss.horizonWeeks ?? (Number(weeks) || 8),
          }
        : undefined,
    })
  }, [sex, activity, units, weight, feet, inches, heightCm, goals, age, weeks])

  function next() {
    const problem = validate(step)
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    if (step === 3) {
      const kg = units === 'us' ? lbToKg(Number(weight)) : Number(weight)
      const cutting = goals.some((goal) => goal.kind === 'weight' && (goal.direction ?? 'decrease') === 'decrease')
      if (!calories && suggestion) setCalories(String(suggestion.suggested))
      if (!protein) setProtein(String(suggestProtein(kg, cutting)))
      if (!water) setWater(String(units === 'us' ? Math.round(mlToOz(suggestWaterMl(kg))) : suggestWaterMl(kg)))
    }
    if (step === 4) {
      void finish()
      return
    }
    setStep((value) => value + 1)
  }

  async function finish() {
    const file: SetupFile = {
      version: 1,
      profile: {
        name: name.trim(),
        sex: sex as Sex,
        age: Number(age),
        activityLevel: activity as ActivityLevel,
        units,
        dietaryNeeds: diets,
        allergies,
        foodPreferences: preferences,
        ...(units === 'us'
          ? { heightIn: Number(feet) * 12 + Number(inches), weightLb: Number(weight) }
          : { heightCm: Number(heightCm), weightKg: Number(weight) }),
      },
      settings: {
        calorieTarget: Number(calories),
        proteinTargetG: Number(protein),
        ...(units === 'us' ? { waterTargetOz: Number(water) } : { waterTargetMl: Number(water) }),
        weekStartsOn,
        checkInWeekday: checkIn,
        nightSnackHour: 20,
      },
      program: { name: programName.trim() || 'My challenge', lengthWeeks: Number(weeks) || 8, startDate },
      goals,
    }
    await rally.finishOnboarding(file)
  }

  function validate(current: number): string {
    if (current === 0) {
      if (!name.trim()) return 'Add your name.'
      if (!sex) return 'Choose a sex so the calorie estimate can use the right formula.'
      if (!Number(age) || Number(age) < 13) return 'Add your age.'
      if (units === 'us' && (!Number(feet) || Number(weight) <= 0)) return 'Add height and weight.'
      if (units === 'metric' && (!Number(heightCm) || Number(weight) <= 0)) return 'Add height and weight.'
    }
    if (current === 1 && !activity) return 'Pick the activity level that fits right now.'
    if (current === 4 && (!Number(calories) || !Number(protein) || !Number(water))) return 'Set a calorie, protein, and water target.'
    return ''
  }

  function toggleDiet(diet: string) {
    setDiets((current) => (current.includes(diet) ? current.filter((item) => item !== diet) : [...current, diet]))
  }

  function addGoal(kind: GoalKind) {
    setGoals((current) => [
      ...current,
      {
        kind,
        title: kind === 'weight' && current.some((goal) => goal.kind === 'weight') ? 'Long-term weight' : presetTitle(kind),
        direction: defaultDirection(kind),
        unit: kind === 'weight' ? (units === 'us' ? 'lb' : 'kg') : kind === 'waist' ? (units === 'us' ? 'in' : 'cm') : kind === 'custom' ? '' : undefined,
        start: kind === 'weight' ? Number(weight) || undefined : undefined,
        target: kind === 'workouts_per_week' ? 4 : kind === 'night_snacks' ? 0 : kind === 'steps' ? 8000 : undefined,
        minimum: kind === 'workouts_per_week' ? 3 : undefined,
        nightsPerWeek: kind === 'bedtime' ? 5 : undefined,
        targetTime: kind === 'bedtime' ? '22:30' : undefined,
        horizonWeeks: kind === 'weight' ? Number(weeks) || 8 : undefined,
        strict: false,
        manual: kind === 'custom',
      },
    ])
  }

  return (
    <main className="page onboard">
      <p className="brand">Rally</p>
      <div className="dots" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((dot) => <span key={dot} className={dot === step ? 'on' : ''} />)}
      </div>
      {step === 0 ? (
        <section>
          <h1>Who is this for?</h1>
          <p className="lede">A private log on this phone. No account. Your goals, not a template.</p>
          <section className="card">
            <h2>Paste setup code</h2>
            <p className="muted">The installed app keeps its own data, separate from Safari. Paste the code after #import=, or the whole link. You'll confirm before anything is saved.</p>
            <textarea
              data-testid="setup-code"
              value={setupCode}
              placeholder="z.… or https://…/#import=…"
              onChange={(event) => setSetupCode(event.target.value)}
            />
            {rally.setupError ? <p className="error" role="alert">{rally.setupError}</p> : null}
            {clipboardError ? <p className="error" role="alert">{clipboardError}</p> : null}
            <div className="actions column">
              <Button testId="import-setup" onClick={() => rally.stageSetupText(setupCode)}>Import</Button>
              {standalone && rally.profiles.length === 0 ? (
                <Button tone="ghost" testId="paste-clipboard" onClick={() => void pasteFromClipboard()}>Paste from clipboard</Button>
              ) : null}
            </div>
          </section>
          <section className="card">
            <h2>Restore from backup</h2>
            <p className="muted">A new phone starts empty. Choose a version 3 backup from the old phone. You'll see the counts before anything is written.</p>
            <label className="btn btn-ghost file-btn">
              Choose backup
              <input className="file" data-testid="restore-backup" type="file" accept="application/json" onChange={(event) => {
                const file = event.target.files?.[0]
                if (!file) return
                void file.text().then((text) => rally.stageBackupText(text))
              }} />
            </label>
            {rally.backupError ? <p className="error">{rally.backupError}</p> : null}
            {rally.backup ? (
              <div className="restore-bar">
                <Button testId="restore-replace" onClick={() => void rally.applyBackup('replace', true)}>Restore</Button>
              </div>
            ) : null}
            {rally.backup ? (
              <ul data-testid="backup-summary">
                {Object.entries(rally.backup.summary ?? backupSummary(rally.backup)).map(([kind, count]) => <li key={kind}>{kind}: {count} in this file</li>)}
              </ul>
            ) : null}
          </section>
          <Field label="Name">
            <input data-testid="profile-name" value={name} placeholder="Alex" onChange={(event) => setName(event.target.value)} />
          </Field>
          <div className="seg" role="group" aria-label="Sex">
            {(['female', 'male', 'other'] as Sex[]).map((option) => (
              <button key={option} type="button" className={sex === option ? 'on' : ''} onClick={() => setSex(option)}>
                {option === 'other' ? 'Other' : option[0]?.toUpperCase() + option.slice(1)}
              </button>
            ))}
          </div>
          <div className="split">
            <Field label="Age">
              <input inputMode="numeric" value={age} placeholder="34" onChange={(event) => setAge(event.target.value)} />
            </Field>
            <Field label="Units">
              <div className="seg">
                <button type="button" className={units === 'us' ? 'on' : ''} onClick={() => switchUnits('us')}>US</button>
                <button type="button" className={units === 'metric' ? 'on' : ''} onClick={() => switchUnits('metric')}>Metric</button>
              </div>
            </Field>
          </div>
          {units === 'us' ? (
            <div className="split">
              <Field label="Height">
                <div className="split tight">
                  <input inputMode="numeric" aria-label="Feet" value={feet} placeholder="5" onChange={(event) => setFeet(event.target.value)} />
                  <input inputMode="numeric" aria-label="Inches" value={inches} placeholder="10" onChange={(event) => setInches(event.target.value)} />
                </div>
              </Field>
              <Field label="Weight (lb)">
                <input inputMode="decimal" data-testid="profile-weight" value={weight} placeholder="180" onChange={(event) => setWeight(event.target.value)} />
              </Field>
            </div>
          ) : (
            <div className="split">
              <Field label="Height (cm)">
                <input inputMode="decimal" value={heightCm} placeholder="170" onChange={(event) => setHeightCm(event.target.value)} />
              </Field>
              <Field label="Weight (kg)">
                <input inputMode="decimal" data-testid="profile-weight" value={weight} placeholder="80" onChange={(event) => setWeight(event.target.value)} />
              </Field>
            </div>
          )}
        </section>
      ) : null}
      {step === 1 ? (
        <section>
          <h1>How active are you now?</h1>
          <p className="lede">This sets the starting calorie estimate. You can change it later.</p>
          <div className="choice-list">
            {ACTIVITY_LEVELS.map((level) => (
              <button key={level.id} type="button" className={activity === level.id ? 'choice on' : 'choice'} onClick={() => setActivity(level.id)}>
                <strong>{level.label}</strong>
                <span>{level.hint}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {step === 2 ? (
        <section>
          <h1>How do you eat?</h1>
          <p className="lede">Meal plans stay inside these lines. Gluten-free is a first-class filter.</p>
          <div className="chips">
            {DIETS.map((diet) => (
              <button key={diet} type="button" className={diets.includes(diet) ? 'chip on' : 'chip'} onClick={() => toggleDiet(diet)}>
                {diet}
              </button>
            ))}
          </div>
          <Field label="Allergies" hint="Comma separated. These meals get left out.">
            <input value={allergies} placeholder="peanuts, shellfish" onChange={(event) => setAllergies(event.target.value)} />
          </Field>
          <Field label="Foods you like, or want to avoid">
            <textarea value={preferences} placeholder="Home-cooked meals. No mushrooms." onChange={(event) => setPreferences(event.target.value)} />
          </Field>
        </section>
      ) : null}
      {step === 3 ? (
        <section>
          <h1>What are your goals?</h1>
          <p className="lede">Pick any mix. A weekly check-in will ask how the week went.</p>
          <Field label="Challenge name">
            <input value={programName} onChange={(event) => setProgramName(event.target.value)} />
          </Field>
          <div className="split">
            <Field label="Weeks">
              <input inputMode="numeric" value={weeks} onChange={(event) => setWeeks(event.target.value)} />
            </Field>
            <Field label="Starts">
              <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </Field>
          </div>
          <div className="split">
            <Field label="Week starts">
              <select value={weekStartsOn} onChange={(event) => setWeekStartsOn(Number(event.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6].map((day) => <option key={day} value={day}>{weekdayLong(day)}</option>)}
              </select>
            </Field>
            <Field label="Check-in day">
              <select value={checkIn} onChange={(event) => setCheckIn(Number(event.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6].map((day) => <option key={day} value={day}>{weekdayLong(day)}</option>)}
              </select>
            </Field>
          </div>
          <div className="chips">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset.kind}
                type="button"
                className="chip"
                onClick={() => addGoal(preset.kind)}
                disabled={preset.kind !== 'weight' && preset.kind !== 'custom' && goals.some((goal) => goal.kind === preset.kind)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="stack">
            {goals.map((goal, index) => (
              <article key={`${goal.kind}-${index}`} className="card compact">
                <header className="row-head">
                  <strong>{goal.title}</strong>
                  <button type="button" className="text-btn" onClick={() => setGoals((current) => current.filter((_, item) => item !== index))}>Remove</button>
                </header>
                {goal.kind !== 'no_soda' && goal.kind !== 'bedtime' ? (
                  <Field label={targetFieldLabel(goal)}>
                    <input
                      inputMode="decimal"
                      value={goal.target ?? ''}
                      onChange={(event) => updateGoal(index, { target: event.target.value === '' ? undefined : Number(event.target.value) })}
                    />
                  </Field>
                ) : null}
                {goal.kind === 'bedtime' ? (
                  <div className="split">
                    <Field label="In bed by">
                      <input type="time" value={goal.targetTime ?? '22:30'} onChange={(event) => updateGoal(index, { targetTime: event.target.value })} />
                    </Field>
                    <Field label="Nights a week">
                      <input inputMode="numeric" value={goal.nightsPerWeek ?? 5} onChange={(event) => updateGoal(index, { nightsPerWeek: Number(event.target.value) })} />
                    </Field>
                  </div>
                ) : null}
                {goal.kind === 'workouts_per_week' ? (
                  <Field label="Count the week as a hit at" hint="The higher number stays the aim.">
                    <input inputMode="numeric" value={goal.minimum ?? ''} onChange={(event) => updateGoal(index, { minimum: Number(event.target.value) })} />
                  </Field>
                ) : null}
                {goal.kind === 'weight' ? (
                  <Field label="Pace this goal over (weeks)" hint="Use a longer pace for a long-term number.">
                    <input inputMode="numeric" value={goal.horizonWeeks ?? ''} onChange={(event) => updateGoal(index, { horizonWeeks: Number(event.target.value) })} />
                  </Field>
                ) : null}
                {goal.kind === 'no_soda' ? (
                  <label className="check">
                    <input type="checkbox" checked={Boolean(goal.strict)} onChange={(event) => updateGoal(index, { strict: event.target.checked })} />
                    Zero-sugar also breaks the streak
                  </label>
                ) : null}
                {goal.kind === 'custom' ? (
                  <Field label="Unit">
                    <input value={goal.unit ?? ''} placeholder="dinners" onChange={(event) => updateGoal(index, { unit: event.target.value, manual: true })} />
                  </Field>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}
      {step === 4 ? (
        <section>
          <h1>Daily targets</h1>
          <p className="lede">{suggestion?.rationale ?? 'Edit these any time. Exercise is not subtracted from the calorie target.'}</p>
          <Field label="Calories">
            <input inputMode="numeric" data-testid="calorie-target" value={calories} onChange={(event) => setCalories(event.target.value)} />
          </Field>
          <div className="split">
            <Field label="Protein (g)">
              <input inputMode="numeric" value={protein} onChange={(event) => setProtein(event.target.value)} />
            </Field>
            <Field label={units === 'us' ? 'Water (oz)' : 'Water (ml)'}>
              <input inputMode="numeric" value={water} onChange={(event) => setWater(event.target.value)} />
            </Field>
          </div>
          {suggestion ? <p className="muted">Maintenance is about {suggestion.maintenance.toLocaleString()} calories. Floor notes appear if a pace would go too low.</p> : null}
        </section>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="actions">
        {step > 0 ? <Button tone="ghost" onClick={() => { setError(''); setStep((value) => value - 1) }}>Back</Button> : null}
        {rally.profiles.length > 0 && step === 0 ? <Button tone="ghost" onClick={rally.cancelAnotherProfile}>Cancel</Button> : null}
        <Button testId="onboarding-next" onClick={next}>{step === 4 ? 'Start tracking' : 'Continue'}</Button>
      </div>
    </main>
  )

  async function pasteFromClipboard() {
    setClipboardError('')
    try {
      const text = await navigator.clipboard.readText()
      setSetupCode(text)
      rally.stageSetupText(text)
    } catch {
      setClipboardError('Could not read the clipboard. Paste the code into the box instead.')
    }
  }

  function updateGoal(index: number, patch: Partial<SetupGoal>) {
    setGoals((current) => current.map((goal, item) => (item === index ? { ...goal, ...patch } : goal)))
  }

  function switchUnits(next: Units) {
    if (next === units) return
    const currentWeight = Number(weight)
    if (currentWeight) setWeight(String(roundTo(next === 'us' ? currentWeight / 0.45359237 : currentWeight * 0.45359237, 0.1)))
    if (next === 'metric' && feet) setHeightCm(String(Math.round(ftInToCm(Number(feet) || 0, Number(inches) || 0))))
    if (next === 'us' && heightCm) {
      const total = Math.round(Number(heightCm) / 2.54)
      setFeet(String(Math.floor(total / 12)))
      setInches(String(total % 12))
    }
    if (water) setWater(String(next === 'us' ? Math.round(mlToOz(Number(water))) : Math.round(ozToMl(Number(water)))))
    setGoals((current) => current.map((goal) => convertGoalUnits(goal, units, next)))
    setUnits(next)
  }
}

function targetFieldLabel(goal: SetupGoal): string {
  if (goal.kind === 'workouts_per_week') return 'Days per week'
  if (goal.kind === 'steps') return 'Daily steps'
  if (goal.kind === 'night_snacks') return 'Max this week'
  if (goal.kind === 'custom') return 'Target'
  return `Target${goal.unit ? ` (${goal.unit})` : ''}`
}

export function RestoreDone() {
  const rally = useRally()
  const summary = rally.restoreSummary
  if (!summary) return null
  return (
    <main className="page onboard">
      <p className="brand">Rally</p>
      <h1>Backup restored</h1>
      <p data-testid="backup-verified">{restoreSummaryText(summary.before, summary.after)}</p>
      <ul data-testid="backup-verified-list">
        {Object.entries(summary.before).filter(([kind, count]) => count > 0 || (summary.after[kind] ?? 0) > 0).map(([kind, count]) => (
          <li key={kind}>{kind}: {summary.after[kind] ?? 0}/{count}</li>
        ))}
      </ul>
      <Button testId="open-restored" onClick={rally.dismissRestore}>Open Rally</Button>
    </main>
  )
}

function presetTitle(kind: GoalKind): string {
  return GOAL_PRESETS.find((preset) => preset.kind === kind)?.label ?? 'Goal'
}

function convertGoalUnits(goal: SetupGoal, from: Units, to: Units): SetupGoal {
  if (from === to) return goal
  const convert = (value?: number) => {
    if (value == null) return value
    if (goal.kind === 'weight') return roundTo(to === 'us' ? value / 0.45359237 : value * 0.45359237, 0.1)
    if (goal.kind === 'waist') return roundTo(to === 'us' ? value / 2.54 : value * 2.54, 0.1)
    if (goal.kind === 'water') return Math.round(to === 'us' ? mlToOz(value) : ozToMl(value))
    return value
  }
  return {
    ...goal,
    target: convert(goal.target),
    start: convert(goal.start),
    unit: goal.kind === 'weight' ? (to === 'us' ? 'lb' : 'kg') : goal.kind === 'waist' ? (to === 'us' ? 'in' : 'cm') : goal.unit,
  }
}
