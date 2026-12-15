import { useState } from 'react'
import { Button, Empty } from '../components/ui.tsx'
import { addDays, formatShortDate, todayIso, weekStart } from '../domain/dates.ts'
import { MEAL_LABEL } from '../domain/types.ts'
import { mealAlternatives } from '../meals/generate.ts'
import type { Recipe } from '../meals/types.ts'
import { DEFAULT_USUAL, mergePortionMemory, writePortionMemory } from '../nutrition/engine.ts'
import { householdPlanAvailable, shouldReplaceWithSuggestions, SUGGEST_PROMPT } from '../nutrition/planActions.ts'
import { useRally } from '../state/store.tsx'

export function PlanScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [offset, setOffset] = useState(0)
  const [suggesting, setSuggesting] = useState(false)
  const [swap, setSwap] = useState<{ planId: string; mealId: string; slot: Recipe['slot'] } | null>(null)
  if (!data) return null
  const start = addDays(weekStart(todayIso(), data.settings.weekStartsOn), offset * 7)
  const plans = data.mealPlans.filter((plan) => plan.weekStart === start)
  const plan = plans.find((item) => item.generatorId === 'household-dec-2026') ?? plans.find((item) => item.generatorId === 'import') ?? plans[0]
  const imported = plan?.generatorId === 'import'
  const household = plan?.generatorId === 'household-dec-2026'
  const libraryPlan = Boolean(plan && !imported && !household)
  const request = {
    weekStart: start,
    calorieTarget: data.settings.calorieTarget,
    proteinTarget: data.settings.proteinTargetG,
    dietaryNeeds: data.profile.dietaryNeeds,
    allergies: data.profile.allergies,
    preferences: data.profile.foodPreferences,
  }
  const options = swap ? mealAlternatives(request, swap.slot, '') : []

  return (
    <main className="page">
      <header className="topbar">
        <button type="button" className="icon-btn" aria-label="Previous week" onClick={() => setOffset((value) => value - 1)}>‹</button>
        <div>
          <h1>Meals</h1>
          <p className="kicker">{formatShortDate(start)} · {household ? 'Household plan' : imported ? 'Imported plan' : plan ? 'Suggested' : 'No plan'}</p>
        </div>
        <button type="button" className="icon-btn" aria-label="Next week" onClick={() => setOffset((value) => value + 1)}>›</button>
      </header>
      <p className="lede">The family plan lives here. Import a week from a link. Suggest meals only if you want a fallback from the built-in library.</p>
      <div className="stack" data-testid="plan-actions">
        {householdPlanAvailable(todayIso()) ? <Button testId="household-plan" onClick={() => { writePortionMemory(mergePortionMemory(data.profile.id, DEFAULT_USUAL)); void rally.saveHouseholdPlan() }}>Add the Dec 14–24 plan</Button> : null}
        <Button tone="ghost" testId="generate-plan" onClick={() => {
          if (!shouldReplaceWithSuggestions(window.confirm(SUGGEST_PROMPT))) return
          setSuggesting(true)
          void rally.generateMeals(start).finally(() => setSuggesting(false))
        }}>
          {suggesting ? 'Suggesting…' : libraryPlan ? 'Suggest again' : 'Suggest meals'}
        </Button>
        {plan ? <Button tone="ghost" testId="clear-week-plan" onClick={() => void rally.clearWeekPlan(start)}>Clear this week's plan</Button> : null}
        <Button tone="ghost" testId="household-targets" onClick={() => void rally.saveSettings({ calorieTarget: 2050, proteinTargetG: 170 })}>Use 2,050 kcal and 170 g protein on this profile</Button>
      </div>
      {!plan ? (
        <Empty title="No plan this week" body="Paste a setup link that includes mealPlan, or suggest a week from the library." />
      ) : null}
      {plan?.notes.map((note) => <p key={note} className="muted">{note}</p>)}
      {plan?.days.map((day) => (
        <section key={day.date} className="card">
          <h2>{day.date === todayIso() ? 'Today' : formatShortDate(day.date)}</h2>
          {day.meals.map((meal) => {
            const eaten = data.foods.some((food) => food.date === day.date && food.name === meal.name)
            return (
              <article key={meal.id} className="plan-meal">
                <div>
                  <span>{MEAL_LABEL[meal.slot]}</span>
                  <strong>{meal.name}</strong>
                  {meal.portion ? <p>{meal.portion}</p> : null}
                  <p className="muted">{meal.skipped ? 'Skipped · not eaten. ' : meal.substituted ? `Substituted${meal.originalName ? ` for ${meal.originalName}` : ''}. ` : 'Planned. '}{meal.calories} cal · {meal.protein}g protein{meal.ingredients.length ? ` · ${meal.ingredients.join(', ')}` : ''}</p>
                </div>
                <div className="pair">
                  <button type="button" onClick={() => setSwap({ planId: plan.id, mealId: meal.id, slot: meal.slot })}>Swap</button>
                  <button type="button" data-testid="plan-half" onClick={() => void rally.scalePlannedPortion(plan.id, meal.id, (meal.scale ?? 1) === 0.5 ? 1 : 0.5)}>{(meal.scale ?? 1) === 0.5 ? 'Full portion' : 'Half portion'}</button>
                  <button type="button" className="text-btn" onClick={() => void rally.skipPlannedMeal(plan.id, meal.id)}>{meal.skipped ? 'Unskip' : 'Skip'}</button>
                  <button type="button" data-testid="ate-this" disabled={eaten || meal.skipped} onClick={() => void rally.logPlannedMeal(plan.id, meal.id)}>{eaten ? 'Ate' : 'Ate this'}</button>
                </div>
              </article>
            )
          })}
        </section>
      ))}
      {swap ? (
        <section className="card">
          <header className="row-head"><h2>Swap</h2><button type="button" className="text-btn" onClick={() => setSwap(null)}>Close</button></header>
          {options.map((recipe) => (
            <button key={recipe.id} type="button" className="row as-button" onClick={() => { void rally.swapMeal(swap.planId, swap.mealId, recipe.id); setSwap(null) }}>
              <div><strong>{recipe.name}</strong><p>{recipe.calories} cal · {recipe.protein}g</p></div>
            </button>
          ))}
        </section>
      ) : null}
    </main>
  )
}
