import { useEffect, useState } from 'react'
import { PASSPHRASE_PROMPT, analyzeCapture, exchangePassphrase } from '../capture/client.ts'
import { foodBaseFromTotal } from '../capture/save.ts'
import { lookupBarcode, loadFoodItem, searchFoods } from '../food/client.ts'
import { alignDetailServings, defaultServing, foodSourceLabel, isPer100g, preferRealServings, totalsForQuantity } from '../food/model.ts'
import { configuredMeal } from '../food/plate.ts'
import type { ConfigPart } from '../food/plate.ts'
import type { FoodHit, FoodSearchPayload, FoodServing, FoodSource } from '../food/model.ts'
import { Icon } from '../components/Icon.tsx'
import { Chip } from '../components/system.tsx'
import { Button, Field, Sheet } from '../components/ui.tsx'
import { MEAL_LABEL, MEAL_ORDER } from '../domain/types.ts'
import type { FavoriteFood, FoodEntry, MealType } from '../domain/types.ts'
import { useRally } from '../state/store.tsx'

const UNAVAILABLE: Record<string, string> = {
  usda: 'USDA FoodData Central is not connected yet.',
  fatsecret: 'fatsecret is not connected yet.',
}

export function FoodSearch({
  meal,
  onMeal,
  favorites,
  recent,
  onCustom,
}: {
  meal: MealType
  onMeal: (meal: MealType) => void
  favorites: FavoriteFood[]
  recent: FoodEntry[]
  onCustom: () => void
}) {
  const rally = useRally()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<FoodSearchPayload | null>(null)
  const [note, setNote] = useState('')
  const [phrase, setPhrase] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [barcode, setBarcode] = useState('')
  const [custom, setCustom] = useState('')
  const [addons, setAddons] = useState<ConfigPart[]>([])
  const [addonName, setAddonName] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [resolved, setResolved] = useState<Record<string, FoodServing[]>>({})

  useEffect(() => {
    const text = query.trim()
    setGroup(null)
    setResolved({})
    if (text.length < 2) {
      setResult(null)
      setNote('')
      return
    }
    let cancel = false
    const timer = setTimeout(() => {
      void searchFoods(text).then((payload) => {
        if (!cancel) {
          setResult(payload)
          setNote('')
        }
      }).catch((error: Error) => {
        if (!cancel) setNote(error.message)
      })
    }, 350)
    return () => {
      cancel = true
      clearTimeout(timer)
    }
  }, [query])

  const needle = query.trim().toLowerCase()
  const localFavorites = favorites.filter((food) => !needle || food.name.toLowerCase().includes(needle))
  const localRecent = recent.filter((food) => !needle || food.name.toLowerCase().includes(needle))
  const selected = result?.groups.find((item) => item.name === group)

  useEffect(() => {
    if (!selected) return
    let cancel = false
    for (const hit of selected.items) {
      const current = defaultServing(hit.servings)
      if (!current || !isPer100g(current.label) || hit.servings.some((serving) => !isPer100g(serving.label))) continue
      if (hit.source !== 'usda' && hit.source !== 'fatsecret') continue
      const key = `${hit.source}:${hit.externalId}`
      void loadFoodItem(hit.source, hit.externalId).then((detail) => {
        const servings = detail.item?.servings
        if (cancel || !servings?.length) return
        setResolved((prev) => prev[key] ? prev : { ...prev, [key]: preferRealServings(alignDetailServings(hit.servings, servings)) })
      }).catch(() => {})
    }
    return () => { cancel = true }
  }, [selected])

  function hitKey(hit: FoodHit) {
    return `${hit.source}:${hit.externalId}`
  }

  function shownServing(hit: FoodHit) {
    return defaultServing(resolved[hitKey(hit)] ?? hit.servings)
  }

  function rememberServing(hit: FoodHit, servings: FoodServing[]) {
    setResolved((current) => ({ ...current, [hitKey(hit)]: servings }))
  }

  function waitingForServing(hit: FoodHit) {
    const listed = defaultServing(hit.servings)
    if (!listed || !isPer100g(listed.label) || hit.servings.some((serving) => !isPer100g(serving.label))) return false
    if (hit.source !== 'usda' && hit.source !== 'fatsecret') return false
    return resolved[hitKey(hit)] == null
  }

  function logSaved(food: { name: string; calories: number; protein?: number; carbs?: number; fat?: number; servingLabel?: string; source?: FoodEntry['source']; externalId?: string; servingId?: string }) {
    void rally.addFood({
      name: food.name,
      calories: food.calories,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat,
      quantity: 1,
      servingLabel: food.servingLabel,
      meal,
      source: food.source,
      externalId: food.externalId,
      servingId: food.servingId,
    })
  }

  async function openHit(hit: FoodHit) {
    const shown = shownServing(hit)
    if (!shown) return
    const initial = resolved[hitKey(hit)] ?? hit.servings
    setDraft({ hit, servings: initial, servingId: shown.id, quantity: '1', meal })
    if (hit.source !== 'usda' && hit.source !== 'fatsecret') return
    try {
      const detail = await loadFoodItem(hit.source, hit.externalId)
      const item = detail.item
      if (item?.servings.length) {
        const servings = preferRealServings(alignDetailServings(hit.servings, item.servings))
        const same = servings.find((serving) => serving.label.trim().toLowerCase() === shown.label.trim().toLowerCase())
        const pick = same && !isPer100g(shown.label) ? same : defaultServing(servings) ?? servings[0]
        setDraft((current) => current && current.hit.externalId === hit.externalId
          ? { ...current, hit: { ...item, servings }, servings, servingId: pick?.id ?? current.servingId }
          : current)
        rememberServing(hit, servings)
      }
    } catch {
      setNote('The serving list did not load. The default serving is still here.')
    }
  }

  async function estimate() {
    const text = query.trim()
    if (text.length < 2) return
    setNote('')
    try {
      const captured = await analyzeCapture({ text, channel: 'text' })
      const item = captured.items.find((row) => row.recordType === 'food')
      if (!item) {
        setNote("Couldn't find a food in that note.")
        return
      }
      const base = foodBaseFromTotal(item)
      const per: FoodServing = {
        id: 'estimate',
        label: item.portion || '1 serving',
        calories: base.perCalories ?? item.calories ?? 0,
        protein: base.perProtein ?? item.protein,
        carbs: base.perCarbs ?? item.carbs,
        fat: base.perFat ?? item.fat,
      }
      setDraft({
        hit: { source: 'ai-estimate', externalId: '', name: item.name, brand: '', servings: [per] },
        servings: [per],
        servingId: per.id,
        quantity: String(base.quantity || 1),
        meal,
      })
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'The estimate failed.')
    }
  }

  async function scan() {
    setNote('')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    } catch {
      setNote('The camera did not open. Type the barcode instead.')
      return
    }
    const video = document.createElement('video')
    video.playsInline = true
    video.muted = true
    video.setAttribute('style', 'position:fixed;width:1px;height:1px;opacity:0')
    video.srcObject = stream
    document.body.appendChild(video)
    try {
      await video.play()
      const Detector = (window as unknown as { BarcodeDetector?: new () => { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector
      let code = ''
      if (Detector) {
        code = (await new Detector().detect(video))[0]?.rawValue ?? ''
      } else {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        code = (await new BrowserMultiFormatReader().decodeOnceFromVideoElement(video)).getText()
      }
      if (!code) {
        setNote('No barcode in view. Type the number instead.')
        return
      }
      setBarcode(code)
      await openBarcode(code)
    } catch {
      setNote('No barcode in view. Type the number instead.')
    } finally {
      video.remove()
      stream.getTracks().forEach((track) => track.stop())
    }
  }

  async function openBarcode(code: string) {
    try {
      const payload = await lookupBarcode(code)
      await openHit(payload.item)
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'The barcode lookup failed.')
    }
  }

  const serving = draft?.servings.find((item) => item.id === draft.servingId) ?? draft?.servings[0]
  const quantity = Number(draft?.quantity) || 1
  const totals = serving ? totalsForQuantity(serving, quantity) : null

  return (
    <section className="food-search stack">
      <div className="chips">
        {MEAL_ORDER.map((item) => (
          <Chip key={item} selected={meal === item} onClick={() => onMeal(item)}>{MEAL_LABEL[item]}</Chip>
        ))}
      </div>
      <Field label="Search foods">
        <input data-testid="food-search" value={query} placeholder="chicken, fries, yogurt" onChange={(event) => setQuery(event.target.value)} />
      </Field>
      {localFavorites.length ? (
        <div>
          <h2>Favorites</h2>
          <div className="food-local">
            {localFavorites.map((food) => (
              <button key={food.id} type="button" className="mini" onClick={() => logSaved(food)}>
                <strong>{food.name}</strong>
                <span>{food.calories} cal</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {localRecent.length ? (
        <div>
          <h2>Recent</h2>
          <div className="food-local">
            {localRecent.map((food) => (
              <button key={food.id} type="button" className="mini" onClick={() => logSaved(food)}>
                <strong>{food.name}</strong>
                <span>{food.calories} cal</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {note ? <p className="error" data-testid="food-note">{note}</p> : null}
      {note === PASSPHRASE_PROMPT || /passphrase was not accepted/i.test(note) ? (
        <form className="stack" onSubmit={(event) => {
          event.preventDefault()
          const value = phrase
          setPhrase('')
          void exchangePassphrase(value).then(() => setNote('')).catch((error: Error) => setNote(error.message))
        }}>
          <Field label="Household passphrase">
            <input type="password" autoComplete="current-password" data-testid="food-passphrase" value={phrase} onChange={(event) => setPhrase(event.target.value)} />
          </Field>
          <Button type="submit" testId="food-connect">Continue</Button>
        </form>
      ) : null}
      {result?.unavailable.map((source) => <p key={source} className="muted" data-testid={`food-unavailable-${source}`}>{UNAVAILABLE[source]}</p>)}
      {selected ? (
        <div className="stack">
          <button type="button" className="text-btn" onClick={() => setGroup(null)}>All groups</button>
          <h2>{selected.name}</h2>
          {selected.items.map((hit) => {
            const serving = shownServing(hit)
            return <HitRow key={`${hit.source}-${hit.externalId}`} hit={hit} serving={serving} waiting={waitingForServing(hit)} onOpen={() => void openHit(hit)} onStar={() => star(rally, hit, meal, serving)} />
          })}
        </div>
      ) : result?.groups.map((item) => (
        <button key={`${item.kind}-${item.name}`} type="button" className="row as-button" onClick={() => setGroup(item.name)}>
          <div>
            <strong>{item.name}</strong>
            <p>{item.items.length} {item.items.length === 1 ? 'item' : 'items'} · {item.kind === 'brand' ? 'Brand' : 'Foods'}</p>
          </div>
          <Icon name="chevron" />
        </button>
      ))}
      {query.trim().length >= 2 && result && result.groups.length === 0 && localFavorites.length === 0 && localRecent.length === 0 ? (
        <div className="stack" data-testid="food-empty">
          <p>Nothing matched.</p>
          <Button tone="soft" testId="estimate-food" onClick={() => void estimate()}>Estimate with AI</Button>
          <Button tone="ghost" testId="add-custom-food" onClick={onCustom}>Add custom food</Button>
        </div>
      ) : null}
      <div className="food-barcode">
        <Button tone="soft" onClick={() => void scan()}><Icon name="barcode" size={16} /> Scan barcode</Button>
        <Field label="Barcode number">
          <input inputMode="numeric" value={barcode} placeholder="Type it if the camera can’t scan" onChange={(event) => setBarcode(event.target.value)} />
        </Field>
        <Button tone="ghost" onClick={() => barcode.trim() && void openBarcode(barcode.trim())}>Look up</Button>
      </div>
      <p className="attr-row">
        <a href="https://fdc.nal.usda.gov/">USDA FoodData Central</a>
        <a href="https://world.openfoodfacts.org/">Open Food Facts</a>
        <a href="https://platform.fatsecret.com">Powered by fatsecret Platform API</a>
      </p>
      <Sheet open={draft != null} title={draft?.hit.name ?? 'Food'} onClose={() => setDraft(null)}>
        {draft && serving && totals ? (() => {
          const one = totalsForQuantity(serving, 1)
          const entree: ConfigPart = { name: draft.hit.name, role: 'item', calories: one.calories, protein: one.protein ?? 0, carbs: one.carbs, fat: one.fat, verified: draft.hit.source !== 'ai-estimate' }
          const plate = configuredMeal([entree, ...addons], quantity, [])
          return (
          <div className="stack">
            <p className="pill">{foodSourceLabel(draft.hit.source)}{draft.hit.glutenFree ? ' · Gluten-free' : ''}</p>
            <Field label="Serving">
              <select value={draft.servingId} onChange={(event) => setDraft({ ...draft, servingId: event.target.value })}>
                {draft.servings.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
            <Field label="Quantity">
              <input inputMode="decimal" data-testid="food-quantity" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} />
            </Field>
            <Field label="Add a side, sauce, or drink">
              <input data-testid="meal-addon" value={addonName} placeholder="Name from the search, or a note" onChange={(event) => setAddonName(event.target.value)} />
            </Field>
            <Button tone="ghost" onClick={() => {
              const name = addonName.trim()
              if (!name) return
              const known = result?.groups.flatMap((group) => group.items).find((item) => item.name.toLowerCase() === name.toLowerCase())
              const match = known ? defaultServing(known.servings) : undefined
              setAddons((current) => [...current, match && known
                ? { name: known.name, role: 'side', calories: totalsForQuantity(match, 1).calories, protein: totalsForQuantity(match, 1).protein ?? 0, carbs: totalsForQuantity(match, 1).carbs, fat: totalsForQuantity(match, 1).fat, verified: known.source !== 'ai-estimate' }
                : { name, role: 'sauce', calories: 0, protein: 0, verified: false }])
              setAddonName('')
            }}>Add to this meal</Button>
            {addons.map((part) => (
              <p key={part.name} className="muted">{part.name}{part.verified ? ` · ${part.calories} cal` : ' · No verified nutrition. Not added to the calories.'} <button type="button" className="text-btn" onClick={() => setAddons((current) => current.filter((item) => item.name !== part.name))}>Remove</button></p>
            ))}
            <Field label="Customizations"><input value={custom} placeholder="no sauce, extra rice" onChange={(event) => setCustom(event.target.value)} /></Field>
            <p data-testid="food-total">{quantity} × {totalsForQuantity(serving, 1).calories} cal{addons.length ? ' plus the parts above' : ''} = {plate.calories} cal{plate.estimated ? ' · Estimate' : ''}</p>
            <div className="chips">
              {MEAL_ORDER.map((item) => (
                <Chip key={item} selected={draft.meal === item} onClick={() => setDraft({ ...draft, meal: item })}>{MEAL_LABEL[item]}</Chip>
              ))}
            </div>
            <Button testId="log-searched-food" onClick={() => {
              const base = plate.parts.map((part) => part.name).join(', ')
              const name = custom.trim() ? `${base}, ${custom.trim()}` : base
              void rally.addFood({
                name,
                calories: plate.calories,
                protein: plate.protein,
                carbs: plate.carbs,
                fat: plate.fat,
                meal: draft.meal,
                quantity,
                servingLabel: serving.label,
                source: diarySource(draft.hit.source),
                externalId: draft.hit.externalId || undefined,
                servingId: serving.id,
                saveFavorite: plate.parts.length > 1 || Boolean(custom.trim()),
              })
              onMeal(draft.meal)
              setCustom('')
              setAddons([])
              setDraft(null)
            }}>Log it</Button>
          </div>
          )
        })() : null}
      </Sheet>
    </section>
  )
}

function HitRow({ hit, serving, waiting, onOpen, onStar }: { hit: FoodHit; serving?: FoodServing; waiting: boolean; onOpen: () => void; onStar: () => void }) {
  return (
    <div className="row">
      <button type="button" className="food-hit" onClick={onOpen}>
        <strong>{hit.name}</strong>
        <p>{foodSourceLabel(hit.source)}{waiting ? ' · …' : serving ? ` · ${serving.label} · ${totalsForQuantity(serving, 1).calories} cal` : ''}{hit.glutenFree ? ' · Gluten-free' : ''}</p>
      </button>
      <button type="button" className="icon-btn" aria-label={`Save ${hit.name} to favorites`} onClick={onStar}><Icon name="star" size={18} /></button>
    </div>
  )
}

function star(rally: ReturnType<typeof useRally>, hit: FoodHit, meal: MealType, serving = defaultServing(hit.servings)) {
  if (!serving) return
  void rally.saveFavorite({
    name: hit.brand ? `${hit.name} (${hit.brand})` : hit.name,
    calories: serving.calories,
    protein: serving.protein,
    carbs: serving.carbs,
    fat: serving.fat,
    meal,
    source: diarySource(hit.source),
    externalId: hit.externalId || undefined,
    servingId: serving.id,
  })
}

function diarySource(source: FoodSource): FoodEntry['source'] {
  if (source === 'ai-estimate') return 'ai-estimate'
  return source
}

interface Draft {
  hit: FoodHit
  servings: FoodServing[]
  servingId: string
  quantity: string
  meal: MealType
}
