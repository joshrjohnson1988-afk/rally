import { useState } from 'react'
import { Button, Empty } from '../components/ui.tsx'
import { MEAL_LABEL } from '../domain/types.ts'
import { todayIso, weekStart } from '../domain/dates.ts'
import { mealAlternatives } from '../meals/generate.ts'
import type { Recipe } from '../meals/types.ts'
import { useRally } from '../state/store.tsx'

export function PlanScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [swap, setSwap] = useState<{ planId: string; mealId: string; slot: Recipe['slot'] } | null>(null)
  if (!data) return null
  const start = weekStart(todayIso(), data.settings.weekStartsOn)
  const plan = data.mealPlans.find((item) => item.weekStart === start)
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
        <div>
          <h1>Meals</h1>
          <p className="kicker">{data.settings.calorieTarget.toLocaleString()} cal · {data.settings.proteinTargetG} g protein</p>
        </div>
      </header>
      <p className="lede">Built from the meal library and your diet. An AI planner can replace this generator later without changing the log.</p>
      {data.profile.dietaryNeeds.length ? <p className="muted">Filters: {data.profile.dietaryNeeds.join(', ')}</p> : null}
      <Button testId="generate-plan" onClick={() => void rally.generateMeals(start)}>{plan ? 'Regenerate week' : 'Build this week'}</Button>
      {plan?.notes.map((note) => <p key={note} className="muted">{note}</p>)}
      {!plan ? <Empty title="No plan yet" body="Generate a week, then log any meal in one tap." /> : null}
      {plan?.days.map((day) => (
        <section key={day.date} className="card">
          <h2>{day.date === todayIso() ? 'Today' : day.date}</h2>
          {day.meals.map((meal) => (
            <article key={meal.id} className="plan-meal">
              <div>
                <span>{MEAL_LABEL[meal.slot]}</span>
                <strong>{meal.name}</strong>
                <p>{meal.calories} cal · {meal.protein}p · {meal.carbs}c · {meal.fat}f</p>
                <p className="muted">{meal.ingredients.join(', ')}</p>
              </div>
              <div className="pair">
                <button type="button" onClick={() => setSwap({ planId: plan.id, mealId: meal.id, slot: meal.slot })}>Swap</button>
                <button type="button" data-testid="log-planned" onClick={() => void rally.logPlannedMeal(plan.id, meal.id)}>Log</button>
              </div>
            </article>
          ))}
        </section>
      ))}
      {swap ? (
        <section className="card">
          <header className="row-head"><h2>Swap</h2><button type="button" className="text-btn" onClick={() => setSwap(null)}>Close</button></header>
          {options.filter((recipe) => recipe.slot === swap.slot).map((recipe) => (
            <button key={recipe.id} type="button" className="row as-button" onClick={() => { void rally.swapMeal(swap.planId, swap.mealId, recipe.id); setSwap(null) }}>
              <div><strong>{recipe.name}</strong><p>{recipe.calories} cal · {recipe.protein}p</p></div>
            </button>
          ))}
        </section>
      ) : null}
    </main>
  )
}
