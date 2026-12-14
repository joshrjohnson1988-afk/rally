import { useMemo, useState } from 'react'
import { searchCatalog } from '../data/catalog.ts'
import { Icon } from '../components/Icon.tsx'
import { Chip, SegmentedControl } from '../components/system.tsx'
import { Button, DateStepper, Empty, Field, Sheet } from '../components/ui.tsx'
import { isNightSnack, recentFoods } from '../domain/food.ts'
import { defaultMealForHour } from '../domain/dates.ts'
import { MEAL_LABEL, MEAL_ORDER } from '../domain/types.ts'
import type { MealType } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

type Catalog = ReturnType<typeof searchCatalog>[number]

export function EatScreen() {
  const rally = useRally()
  const data = rally.bundle
  const [tab, setTab] = useState<'food' | 'drinks'>('food')
  const [meal, setMeal] = useState<MealType>(defaultMealForHour(new Date().getHours()))
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ id: '', name: '', calories: '', protein: '', carbs: '', fat: '', favorite: true })
  const glutenFree = data?.profile.dietaryNeeds.includes('gluten-free') ?? false
  const foods = (data?.foods ?? []).filter((food) => food.date === rally.viewDate).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
  const drinks = (data?.drinks ?? []).filter((drink) => drink.date === rally.viewDate).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
  const favorites = [...(data?.favorites ?? [])].sort((a, b) => b.useCount - a.useCount || b.lastUsedAt.localeCompare(a.lastUsedAt))
  const recent = recentFoods(data?.foods ?? [])
  const catalog = useMemo(() => searchCatalog(query, glutenFree).slice(0, 20), [query, glutenFree])
  if (!data) return null
  const water = drinks.filter((drink) => drink.kind === 'water').reduce((sum, drink) => sum + drink.amountMl, 0)

  function openNew() {
    setDraft({ id: '', name: '', calories: '', protein: '', carbs: '', fat: '', favorite: true })
    setOpen(true)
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
      meal,
      saveFavorite: draft.favorite && !draft.id,
    })
    setOpen(false)
  }

  async function logCatalog(item: Catalog) {
    await rally.addFood({
      name: item.name,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      meal,
      saveFavorite: false,
    })
  }

  return (
    <main className="page">
      <header className="topbar"><h1>Eat</h1></header>
      <DateStepper date={rally.viewDate} onShift={rally.shiftDate} />
      <SegmentedControl
        label="Food or drinks"
        value={tab}
        options={[{ value: 'food', label: 'Food' }, { value: 'drinks', label: 'Drinks' }]}
        onChange={setTab}
      />
      {tab === 'food' ? (
        <>
          <div className="chips">
            {MEAL_ORDER.map((item) => (
              <Chip key={item} selected={meal === item} onClick={() => setMeal(item)}>{MEAL_LABEL[item]}</Chip>
            ))}
          </div>
          <Button testId="add-food" onClick={openNew}>Add {MEAL_LABEL[meal].toLowerCase()}</Button>
          {favorites.length ? (
            <section>
              <h2>Favorites</h2>
              <div className="scroller">
                {favorites.map((food) => (
                  <button key={food.id} type="button" className="mini" onClick={() => void rally.addFood({ name: food.name, calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat, meal })}>
                    <strong>{food.name}</strong>
                    <span>{food.calories} cal</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          {recent.length ? (
            <section>
              <h2>Recent</h2>
              <div className="scroller">
                {recent.slice(0, 8).map((food) => (
                  <button key={food.id} type="button" className="mini" onClick={() => void rally.addFood({ name: food.name, calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat, meal })}>
                    <strong>{food.name}</strong>
                    <span>{food.calories} cal</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          <section className="stack">
            {foods.length ? foods.map((food) => {
              const late = isNightSnack(food, data.settings.nightSnackHour)
              return (
                <article key={food.id} className="row">
                  <div>
                    <strong>{food.name}</strong>
                    <p>{MEAL_LABEL[food.meal]} · {food.calories} cal{food.protein != null ? ` · ${food.protein}p` : ''}{late ? ' · night snack' : ''}</p>
                  </div>
                  <button type="button" className="icon-btn" aria-label={`Remove ${food.name}`} onClick={() => void rally.removeFood(food.id)}><Icon name="trash" /></button>
                </article>
              )
            }) : <Empty title="Nothing logged" body="Tap a favorite or add something from the list." />}
          </section>
          <Field label="Search foods">
            <input value={query} placeholder="chicken, fries, yogurt" onChange={(event) => setQuery(event.target.value)} />
          </Field>
          <div className="stack">
            {catalog.map((item) => (
              <button key={item.id} type="button" className="row as-button" onClick={() => void logCatalog(item)}>
                <div>
                  <strong>{item.name}</strong>
                  <p>{item.serving} · {item.calories} cal{item.protein != null ? ` · ${item.protein}p` : ''}{!item.glutenFree ? ' · gluten' : ''}</p>
                </div>
                <Icon name="plus" />
              </button>
            ))}
          </div>
        </>
      ) : (
        <DrinksTab waterMl={water} drinks={drinks} units={data.profile.units} />
      )}
      <Sheet open={open} title={draft.id ? 'Edit food' : `Add ${MEAL_LABEL[meal].toLowerCase()}`} onClose={() => setOpen(false)}>
        <Field label="Name"><input data-testid="food-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
        <Field label="Calories"><input inputMode="numeric" data-testid="food-calories" value={draft.calories} onChange={(event) => setDraft({ ...draft, calories: event.target.value })} /></Field>
        <div className="split">
          <Field label="Protein"><input inputMode="decimal" data-testid="food-protein" value={draft.protein} onChange={(event) => setDraft({ ...draft, protein: event.target.value })} /></Field>
          <Field label="Carbs"><input inputMode="decimal" data-testid="food-carbs" value={draft.carbs} onChange={(event) => setDraft({ ...draft, carbs: event.target.value })} /></Field>
          <Field label="Fat"><input inputMode="decimal" data-testid="food-fat" value={draft.fat} onChange={(event) => setDraft({ ...draft, fat: event.target.value })} /></Field>
        </div>
        {!draft.id ? (
          <label className="check">
            <input type="checkbox" checked={draft.favorite} onChange={(event) => setDraft({ ...draft, favorite: event.target.checked })} />
            Save to favorites
          </label>
        ) : null}
        <Button testId="save-food" onClick={() => void saveFood()}>Log it</Button>
      </Sheet>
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
