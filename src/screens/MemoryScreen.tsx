import { useState } from 'react'
import { Button, Empty, Field } from '../components/ui.tsx'
import { readPortionMemory, writePortionMemory } from '../nutrition/engine.ts'
import type { UsualPortion } from '../nutrition/engine.ts'
import { mealCalories, readSavedMeals, scaleSavedMeal, writeSavedMeals } from '../nutrition/savedMeals.ts'
import type { SavedMeal } from '../nutrition/savedMeals.ts'
import { useRally } from '../state/store.tsx'

export function MemoryScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [memory, setMemory] = useState(() => data ? readPortionMemory(data.profile.id) : { profileId: '', usual: [] })
  const [meals, setMeals] = useState<SavedMeal[]>(() => data ? readSavedMeals(data.profile.id) : [])
  const [match, setMatch] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState('cup')
  if (!data) return null
  const profile = data.profile
  const favorites = data.favorites.filter((food) => food.profileId === profile.id)

  function save(usual: UsualPortion[]) {
    const next = { profileId: profile.id, usual }
    writePortionMemory(next)
    setMemory(next)
  }

  return (
    <main className="page">
      <header className="topbar"><h1>Memory</h1></header>
      <p className="lede">Saved portions and foods for {profile.name}. They are not used on another profile.</p>
      <section className="stack">
        <h2>Usual portions</h2>
        {memory.usual.length ? memory.usual.map((row, index) => (
          <article key={`${row.match}-${row.slot ?? 'any'}-${index}`} className="row">
            <div><strong>{row.match}</strong><p>{row.quantity} {row.unit}{row.slot ? ` · ${row.slot}` : ''}</p></div>
            <button type="button" className="text-btn" onClick={() => save(memory.usual.filter((_, item) => item !== index))}>Delete</button>
          </article>
        )) : <Empty title="No usual portions" body="Add one, or apply the household plan from Meals." />}
        <Field label="Food"><input value={match} onChange={(event) => setMatch(event.target.value)} /></Field>
        <div className="split">
          <Field label="Amount"><input inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
          <Field label="Unit"><input value={unit} onChange={(event) => setUnit(event.target.value)} /></Field>
        </div>
        <Button onClick={() => { if (!match.trim()) return; save([...memory.usual, { match: match.trim(), quantity: Number(quantity) || 1, unit: unit.trim() || 'each' }]); setMatch('') }}>Save portion</Button>
      </section>
      <section className="stack">
        <h2>Saved meals</h2>
        {meals.length ? meals.map((meal) => (
          <article key={meal.id} className="stack">
            <div><strong>{meal.name}</strong><p>{mealCalories(scaleSavedMeal(meal, 1))} cal · {meal.items.length} ingredients · {meal.yieldServings} serving</p></div>
            <div className="pair">
              <Button tone="soft" onClick={() => { for (const item of scaleSavedMeal(meal, 1)) void rally.addFood({ name: item.name, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat, quantity: item.quantity, servingLabel: `${item.quantity} ${item.unit}`, meal: 'breakfast', source: item.source, externalId: item.externalId }) }}>Log 1</Button>
              <Button tone="ghost" onClick={() => { for (const item of scaleSavedMeal(meal, meal.yieldServings / 2)) void rally.addFood({ name: item.name, calories: item.calories, protein: item.protein, carbs: item.carbs, fat: item.fat, quantity: item.quantity, servingLabel: `${item.quantity} ${item.unit}`, meal: 'breakfast', source: item.source, externalId: item.externalId }) }}>Log half</Button>
              <button type="button" className="text-btn" onClick={() => { const next = meals.filter((item) => item.id !== meal.id); writeSavedMeals(profile.id, next); setMeals(next) }}>Delete</button>
            </div>
          </article>
        )) : <Empty title="No saved meals" body="Save a breakfast, lunch, dinner, or snack from Eat." />}
      </section>
      <section className="stack">
        <h2>Saved foods</h2>
        {favorites.length ? favorites.map((food) => (
          <article key={food.id} className="row">
            <div><strong>{food.name}</strong><p>{food.calories} cal</p></div>
            <button type="button" className="text-btn" onClick={() => void rally.removeFavorite(food.id)}>Delete</button>
          </article>
        )) : <Empty title="No saved foods" body="Star a food while searching, or log one as a favorite." />}
      </section>
    </main>
  )
}
