import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon.tsx'
import { ProgressRing, SegmentedControl } from '../components/system.tsx'
import { Button, DateStepper, Empty, Field, Sheet } from '../components/ui.tsx'
import { isNightSnack, recentFoods } from '../domain/food.ts'
import { defaultMealForHour, formatTimeLabel } from '../domain/dates.ts'
import { afterUnconsumedPlan, aheadText, buildNutritionDay, copyFoods, dayNutritionStates, foodsByMeal } from '../domain/nutritionDay.ts'
import { formatWater } from '../domain/units.ts'
import { MEAL_LABEL, MEAL_ORDER } from '../domain/types.ts'
import type { FoodEntry, MealType, ProfileData } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'
import { editorServingCount, rescaleLoggedQuantity } from '../food/model.ts'
import { loggedFoodAmount } from '../nutrition/engine.ts'
import { clearOpenDraft, readOpenDrafts, saveOpenDrafts } from '../pwa/drafts.ts'
import { readSavedMeals, recognizeSavedMeal, upsertSavedMeal } from '../nutrition/savedMeals.ts'
import { FoodSearch } from './FoodSearch.tsx'
import { VoiceButton } from '../components/VoiceButton.tsx'
import { VOICE_ARM, VOICE_COST, VOICE_PENDING } from '../capture/voice.ts'
import { consentKey } from '../capture/client.ts'

export function EatScreen() {
  const rally = useRally()
  const navigate = useNavigate()
  const data = rally.bundle
  const [tab, setTab] = useState<'food' | 'drinks'>('food')
  const [meal, setMeal] = useState<MealType>(defaultMealForHour(new Date().getHours(), new Date().getMinutes()))
  const savedFood = readOpenDrafts().foodEdit
  const [open, setOpen] = useState(Boolean(savedFood?.open))
  const [draft, setDraft] = useState(savedFood ?? { open: false, id: '', name: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', serving: '', favorite: true })
  const [undo, setUndo] = useState<{ label: string; testId: string; restore: () => void } | null>(null)
  const [copySlot, setCopySlot] = useState<MealType | null>(null)
  const [copyDate, setCopyDate] = useState(rally.viewDate)
  const [basis, setBasis] = useState<{ calories: number; protein?: number; carbs?: number; fat?: number; quantity?: number; servingLabel?: string } | null>(null)
  const foods = (data?.foods ?? []).filter((food) => food.date === rally.viewDate).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
  const drinks = (data?.drinks ?? []).filter((drink) => drink.date === rally.viewDate).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
  const favorites = [...(data?.favorites ?? [])].sort((a, b) => b.useCount - a.useCount || b.lastUsedAt.localeCompare(a.lastUsedAt))
  const recent = recentFoods(data?.foods ?? [])
  useEffect(() => {
    if (!open) {
      clearOpenDraft('foodEdit')
      return
    }
    saveOpenDrafts({ foodEdit: { ...draft, open: true } })
  }, [open, draft])
  if (!data) return null
  const water = drinks.filter((drink) => drink.kind === 'water').reduce((sum, drink) => sum + drink.amountMl, 0)

  function openNew() {
    setBasis(null)
    setDraft({ open: true, id: '', name: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', serving: '', favorite: true })
    setOpen(true)
  }

  function openEdit(food: FoodEntry) {
    setBasis({ calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat, quantity: food.quantity ?? 1, servingLabel: food.servingLabel })
    setDraft({
      open: true,
      id: food.id,
      name: food.name,
      calories: String(food.calories),
      protein: food.protein != null ? String(food.protein) : '',
      carbs: food.carbs != null ? String(food.carbs) : '',
      fat: food.fat != null ? String(food.fat) : '',
      quantity: String(editorServingCount(food.quantity, food.servingLabel)),
      serving: food.servingLabel ?? '',
      favorite: false,
    })
    setMeal(food.meal)
    setOpen(true)
  }

  function changeQuantity(value: string) {
    if (!basis) {
      setDraft({ ...draft, quantity: value })
      return
    }
    const scaled = rescaleLoggedQuantity(basis, Number(value) || 1)
    setDraft({
      ...draft,
      quantity: value,
      calories: String(scaled.calories),
      protein: scaled.protein != null ? String(scaled.protein) : '',
      carbs: scaled.carbs != null ? String(scaled.carbs) : '',
      fat: scaled.fat != null ? String(scaled.fat) : '',
    })
  }

  function changeAmount(field: 'calories' | 'protein' | 'carbs' | 'fat', value: string) {
    setDraft({ ...draft, [field]: value })
    if (!basis) return
    const quantity = Number(draft.quantity) || 1
    const numeric = value === '' ? undefined : Number(value)
    if (field === 'calories') setBasis({ ...basis, calories: Number(value) || 0, quantity })
    else setBasis({ ...basis, [field]: Number.isFinite(numeric) ? numeric : undefined, quantity })
  }

  async function saveFood() {
    if (!draft.name.trim() || !Number(draft.calories)) return
    await rally.addFood({
      id: draft.id || undefined,
      name: draft.name,
      calories: Number(draft.calories),
      protein: draft.protein ? Number(draft.protein) : undefined,
      carbs: draft.carbs ? Number(draft.carbs) : undefined,
      fat: draft.fat ? Number(draft.fat) : undefined,
      quantity: Number(draft.quantity) || 1,
      servingLabel: draft.serving || undefined,
      meal,
      saveFavorite: draft.favorite && !draft.id,
    })
    setOpen(false)
  }

  return (
    <main className="page eat-page">
      <header className="topbar"><h1>Eat</h1></header>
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
      <DateStepper date={rally.viewDate} onShift={rally.shiftDate} />
      <NutritionSummary data={data} date={rally.viewDate} />
      <SegmentedControl
        label="Food or drinks"
        value={tab}
        options={[{ value: 'food', label: 'Food' }, { value: 'drinks', label: 'Drinks' }]}
        onChange={setTab}
      />
      {tab === 'food' ? (
        <>
          <FoodSearch meal={meal} onMeal={setMeal} favorites={favorites} recent={recent} onCustom={openNew} />
          <Button testId="add-food" onClick={openNew}>Add {MEAL_LABEL[meal].toLowerCase()}</Button>
          {(() => {
            const known = recognizeSavedMeal(foods.map((item) => item.name), readSavedMeals(data.profile.id))
            return known ? <p className="muted" data-testid="saved-meal-suggestion">This looks like {known.name}. Log it again only if the ingredients and portions are unchanged.</p> : null
          })()}
          <section className="stack" data-testid="meal-timeline">
            {foodsByMeal(foods).length ? foodsByMeal(foods).map((group) => (
              <section key={group.slot}>
                <header className="row-head">
                  <h2>{group.label}</h2>
                  <button type="button" className="text-btn" onClick={() => { setCopySlot(group.slot); setCopyDate(rally.viewDate) }}>Copy</button>
                  <button type="button" className="text-btn" onClick={() => upsertSavedMeal(data.profile.id, {
                    id: crypto.randomUUID(),
                    profileId: data.profile.id,
                    name: group.label,
                    yieldServings: 1,
                    items: group.items.map((item) => ({
                      name: item.name,
                      quantity: item.quantity ?? 1,
                      unit: item.servingLabel || 'serving',
                      calories: item.nutritionSnapshot?.calories ?? item.calories,
                      protein: item.nutritionSnapshot?.protein ?? item.protein,
                      carbs: item.nutritionSnapshot?.carbs ?? item.carbs,
                      fat: item.nutritionSnapshot?.fat ?? item.fat,
                      source: item.nutritionSnapshot?.source ?? item.source,
                      externalId: item.nutritionSnapshot?.externalId ?? item.externalId,
                    })),
                  })}>Save meal</button>
                  <button type="button" className="text-btn" onClick={() => { const removed = group.items; setUndo({ label: 'Meal removed', testId: 'meal-undo', restore: () => { for (const item of removed) void rally.addFood(foodPayload(item, item.meal)) } }); for (const item of removed) void rally.removeFood(item.id) }}>Remove meal</button>
                </header>
                {copySlot === group.slot ? (
                  <form className="pair" onSubmit={(event) => {
                    event.preventDefault()
                    const copies = copyFoods(group.items, group.items.map((item) => item.id), copyDate, () => crypto.randomUUID(), new Date().toISOString())
                    setUndo({ label: 'Meal copied', testId: 'copy-undo', restore: () => { for (const item of copies) void rally.removeFood(item.id) } })
                    for (const item of copies) {
                      void rally.addFood({
                        id: item.id,
                        name: item.name,
                        calories: item.nutritionSnapshot?.calories ?? item.calories,
                        protein: item.nutritionSnapshot?.protein ?? item.protein,
                        carbs: item.nutritionSnapshot?.carbs ?? item.carbs,
                        fat: item.nutritionSnapshot?.fat ?? item.fat,
                        quantity: item.nutritionSnapshot?.quantity ?? item.quantity,
                        servingLabel: item.nutritionSnapshot?.servingLabel ?? item.servingLabel,
                        meal: item.meal,
                        date: item.date,
                        source: item.nutritionSnapshot?.source ?? item.source,
                        externalId: item.nutritionSnapshot?.externalId ?? item.externalId,
                        servingId: item.nutritionSnapshot?.servingId ?? item.servingId,
                      })
                    }
                    setCopySlot(null)
                  }}>
                    <Field label="Copy to"><input type="date" value={copyDate} onChange={(event) => setCopyDate(event.target.value)} /></Field>
                    <Button type="submit">Confirm copy</Button>
                  </form>
                ) : null}
                {group.items.map((food) => {
                  const late = isNightSnack(food, data.settings.nightSnackHour)
                  const amount = loggedFoodAmount(food.quantity, food.servingLabel)
                  const saved = food.nutritionSnapshot
                  return (
                    <article key={food.id} className="row">
                      <button type="button" className="food-hit" onClick={() => openEdit(food)}>
                        <strong>{food.name}</strong>
                        <p>{loggedClock(food.loggedAt)}{amount ? ` · ${amount}` : ''} · {saved?.calories ?? food.calories} cal{food.protein != null ? ` · ${food.protein}p` : ''}{food.source ? ` · ${food.source}` : ''}{late ? ' · night snack' : ''}</p>
                      </button>
                      <select className="meal-move" aria-label={`Move ${food.name}`} value={food.meal} onChange={(event) => { const from = food.meal; const next = event.target.value as MealType; if (next === from) return; setUndo({ label: `Moved to ${MEAL_LABEL[next]}`, testId: 'move-undo', restore: () => { void rally.addFood(foodPayload(food, from)) } }); void rally.addFood({
                        id: food.id,
                        name: food.name,
                        calories: saved?.calories ?? food.calories,
                        protein: saved?.protein ?? food.protein,
                        carbs: saved?.carbs ?? food.carbs,
                        fat: saved?.fat ?? food.fat,
                        quantity: saved?.quantity ?? food.quantity,
                        servingLabel: saved?.servingLabel ?? food.servingLabel,
                        meal: event.target.value as MealType,
                        date: food.date,
                        source: saved?.source ?? food.source,
                        externalId: saved?.externalId ?? food.externalId,
                        servingId: saved?.servingId ?? food.servingId,
                      }) }}>
                        {MEAL_ORDER.map((slot) => <option key={slot} value={slot}>{MEAL_LABEL[slot]}</option>)}
                      </select>
                      <button type="button" className="icon-btn" aria-label={`Remove ${food.name}`} onClick={() => { setUndo({ label: 'Removed', testId: 'food-undo', restore: () => { void rally.addFood(foodPayload(food, food.meal)) } }); void rally.removeFood(food.id) }}><Icon name="trash" /></button>
                    </article>
                  )
                })}
              </section>
            )) : <Empty title="Nothing logged" body="Tap a favorite or add something from the list." />}
          </section>
        </>
      ) : (
        <DrinksTab waterMl={water} drinks={drinks} units={data.profile.units} />
      )}
      <Sheet open={open} title={draft.id ? 'Edit food' : `Add ${MEAL_LABEL[meal].toLowerCase()}`} onClose={() => setOpen(false)}>
        <Field label="Name"><input data-testid="food-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
        <Field label="Serving"><input data-testid="food-serving" value={draft.serving} onChange={(event) => setDraft({ ...draft, serving: event.target.value })} /></Field>
        <Field label="Quantity"><input inputMode="decimal" data-testid="food-edit-quantity" value={draft.quantity} onChange={(event) => changeQuantity(event.target.value)} /></Field>
        <Field label="Calories"><input inputMode="numeric" data-testid="food-calories" value={draft.calories} onChange={(event) => changeAmount('calories', event.target.value)} /></Field>
        <div className="split">
          <Field label="Protein"><input inputMode="decimal" data-testid="food-protein" value={draft.protein} onChange={(event) => changeAmount('protein', event.target.value)} /></Field>
          <Field label="Carbs"><input inputMode="decimal" data-testid="food-carbs" value={draft.carbs} onChange={(event) => changeAmount('carbs', event.target.value)} /></Field>
          <Field label="Fat"><input inputMode="decimal" data-testid="food-fat" value={draft.fat} onChange={(event) => changeAmount('fat', event.target.value)} /></Field>
        </div>
        {!draft.id ? (
          <label className="check">
            <input type="checkbox" checked={draft.favorite} onChange={(event) => setDraft({ ...draft, favorite: event.target.checked })} />
            Save to favorites
          </label>
        ) : null}
        <Button testId="save-food" onClick={() => void saveFood()}>{draft.id ? 'Save' : 'Log it'}</Button>
      </Sheet>
      {undo ? (
        <div className="toast eat-undo" data-testid={undo.testId} role="status">
          <span>{undo.label}</span>
          <button type="button" onClick={() => { undo.restore(); setUndo(null) }}>Undo</button>
        </div>
      ) : null}
    </main>
  )
}

function DrinksTab({
  waterMl,
  drinks,
  units,
}: {
  waterMl: number
  drinks: { id: string; kind: string; name: string; calories: number; amountMl: number }[]
  units: 'us' | 'metric'
}) {
  const rally = useRally()
  const [name, setName] = useState('')
  const [calories, setCalories] = useState('')
  const regular = drinks.filter((drink) => drink.kind === 'soda').length
  const zero = drinks.filter((drink) => drink.kind === 'soda-zero').length
  const shown = units === 'us' ? Math.round(waterMl / 29.5735295625) : Math.round(waterMl)
  return (
    <section className="stack">
      <article className="card hero-number">
        <span>Water</span>
        <strong>{shown.toLocaleString()} <small>{units === 'us' ? 'oz' : 'ml'}</small></strong>
        <div className="pair">
          {(units === 'us' ? [8, 16, 24] : [250, 500, 750]).map((amount) => (
            <button key={amount} type="button" onClick={() => void rally.addDrink('water', { amountMl: units === 'us' ? amount * 29.5735295625 : amount })}>+{amount}</button>
          ))}
        </div>
      </article>
      <article className="card">
        <h2>Soda</h2>
        <div className="pair tall">
          <button type="button" className="soda" data-testid="soda-regular" onClick={() => void rally.addDrink('soda')}>
            <strong>{regular}</strong>
            <span>Regular · 140 cal</span>
          </button>
          <button type="button" className="soda zero" data-testid="soda-zero" onClick={() => void rally.addDrink('soda-zero')}>
            <strong>{zero}</strong>
            <span>Zero sugar</span>
          </button>
        </div>
      </article>
      <article className="card">
        <h2>Other drink</h2>
        <Field label="Name"><input value={name} placeholder="Latte" onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Calories"><input inputMode="numeric" value={calories} onChange={(event) => setCalories(event.target.value)} /></Field>
        <Button tone="soft" onClick={() => {
          if (!name.trim()) return
          void rally.addDrink('other', { name, calories: Number(calories) || 0 })
          setName('')
          setCalories('')
        }}>Add drink</Button>
      </article>
      {drinks.filter((drink) => drink.kind !== 'water').map((drink) => (
        <article key={drink.id} className="row">
          <div><strong>{drink.name}</strong><p>{drink.calories} cal</p></div>
          <button type="button" className="icon-btn" aria-label={`Remove ${drink.name}`} onClick={() => void rally.removeDrink(drink.id)}><Icon name="trash" /></button>
        </article>
      ))}
    </section>
  )
}

function loggedClock(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return formatTimeLabel(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`)
}

function aheadLabel(data: ProfileData, date: string, day: ReturnType<typeof buildNutritionDay>): string {
  const meals = data.mealPlans.flatMap((plan) => plan.days.filter((item) => item.date === date).flatMap((item) => item.meals))
  if (!meals.length) return ''
  const ahead = afterUnconsumedPlan(
    day.targetCalories,
    data.settings.proteinTargetG,
    day.eaten.calories,
    day.eaten.protein,
    meals.map((meal) => ({ name: meal.name, calories: meal.calories, protein: meal.protein, skipped: meal.skipped })),
    data.foods.filter((food) => food.date === date).map((food) => food.name),
  )
  return aheadText(ahead.calories, ahead.protein)
}

function foodPayload(food: FoodEntry, meal: MealType) {
  const saved = food.nutritionSnapshot
  return {
    id: food.id,
    name: food.name,
    calories: saved?.calories ?? food.calories,
    protein: saved?.protein ?? food.protein,
    carbs: saved?.carbs ?? food.carbs,
    fat: saved?.fat ?? food.fat,
    quantity: saved?.quantity ?? food.quantity,
    servingLabel: saved?.servingLabel ?? food.servingLabel,
    meal,
    date: food.date,
    source: saved?.source ?? food.source,
    externalId: saved?.externalId ?? food.externalId,
    servingId: saved?.servingId ?? food.servingId,
  }
}


function proteinRemain(day: ReturnType<typeof buildNutritionDay>): string {
  if (day.consumption === 'none') return 'Not logged'
  const left = Math.round(day.targetProtein - day.eaten.protein)
  return left < 0 ? `${Math.abs(left)} g over` : `${left} g left`
}

function NutritionSummary({ data, date }: { data: ProfileData; date: string }) {
  const day = buildNutritionDay(data, date)
  const meals = data.mealPlans.flatMap((plan) => plan.days.filter((item) => item.date === date).flatMap((item) => item.meals))
  const states = dayNutritionStates(day.targetCalories, day.targetProtein, day.eaten.calories, day.eaten.protein, meals, data.foods.filter((food) => food.date === date).map((food) => food.name))
  const eaten = day.consumption === 'none' ? 'Not logged' : `${day.eaten.calories.toLocaleString()} cal eaten`
  const remain = day.consumption === 'none' ? 'Not logged' : day.over ? `${Math.abs(day.remainingCalories).toLocaleString()} over` : `${day.remainingCalories.toLocaleString()} left`
  return (
    <section className="hero-card" data-testid="nutrition-day">
      <header className="row-head">
        <h2>Nutrition</h2>
        <Link className="text-link" to="/capture">Capture</Link>
      </header>
      <div className="rings two">
        <ProgressRing label="Calories" display={day.consumption === 'none' ? '—' : day.eaten.calories.toLocaleString()} sub={remain} value={day.consumption === 'none' ? 0 : day.eaten.calories} max={Math.max(day.targetCalories, 1)} tone="cal" />
        <ProgressRing label="Protein" display={day.consumption === 'none' ? '—' : `${Math.round(day.eaten.protein)} g`} sub={proteinRemain(day)} value={day.consumption === 'none' ? 0 : day.eaten.protein} max={Math.max(day.targetProtein, 1)} tone="pro" />
      </div>
      <p data-testid="nutrition-eaten">{eaten} · target {day.targetCalories.toLocaleString()} cal</p>
      <p data-testid="nutrition-protein">{day.consumption === 'none' ? 'Protein not logged' : `${Math.round(day.eaten.protein)} g protein of ${Math.round(day.targetProtein)} g`}{day.consumption === 'logged' ? ` · ${Math.round(day.eaten.carbs)} g carbs · ${Math.round(day.eaten.fat)} g fat` : ''}</p>
      {day.consumption === 'logged' ? null : <p className="muted">No food or caloric drink logged. This is not a zero-calorie day.</p>}
      <p className="muted" data-testid="nutrition-planned">{states.planned.calories ? `Planned ${Math.round(states.planned.calories).toLocaleString()} cal · ${Math.round(states.planned.protein)} g protein. Not counted as eaten.` : 'No planned meals.'}</p>
      <p className="muted" data-testid="nutrition-remaining">{states.remaining.meals.length ? `Still to eat: ${states.remaining.meals.map((meal) => meal.name).join(', ')} (${Math.round(states.remaining.calories).toLocaleString()} cal).` : 'No planned meals left today.'}</p>
      <p className="muted" data-testid="nutrition-ahead">{aheadLabel(data, date, day)}</p>
      <p className="muted">Water {formatWater(day.waterMl, data.profile.units)} · Soda {day.soda}. Search, barcode, and manual add are on this page.</p>
    </section>
  )
}
