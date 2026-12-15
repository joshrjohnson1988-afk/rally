import { describe, expect, it, vi } from 'vitest'
import type { CaptureItem } from '../capture/protocol.ts'
import { defaultMealForHour } from '../domain/dates.ts'
import { applyCorrection, applyDatabaseHit, applyPortion, bowlAddonChoices, choosePortion, confirmBlock, DEFAULT_USUAL, draftCalorieRange, flagImplausible, formatQuantity, fruitPlateProteinQuestion, macroEnergyShares, materialQuestions, mealKcal, mealProtein, mergePortionMemory, planOverlap, portionChoices, releaseModelNutrition, resolveCaptureItem, separateVisibleFoods, sourceHonesty, suggestPlanMeal, validateMeal, visualPortion, writePortionMemory } from './engine.ts'
import { householdMealPlans, ingredientsAsCapture } from './householdPlan.ts'
import { GENERIC_FOODS } from './reference.ts'
import type { FoodHit } from '../food/model.ts'

function food(partial: Partial<CaptureItem> & { name: string }): CaptureItem {
  return { recordType: 'food', basis: 'estimate', confidence: 0.6, quantity: 1, ...partial }
}

const bowl: CaptureItem[] = [
  food({ name: 'strawberries', quantity: 1, unit: 'cup', visibility: 'visible' }),
  food({ name: 'granola', quantity: 0.25, unit: 'cup', visibility: 'visible' }),
  food({ name: 'peanut butter', quantity: 1, unit: 'tbsp', visibility: 'visible' }),
  food({ name: 'Greek yogurt', quantity: 2, unit: 'tbsp', visibility: 'hidden_possible', form: 'base', calories: 40, protein: 4 }),
]

describe('nutrition engine', () => {
  it('drops model calories and rebuilds a yogurt bowl from the hidden base', () => {
    const stripped = releaseModelNutrition({
      format: 'rally-capture', kind: 'food', confidence: 0.4,
      items: [food({ name: 'Greek yogurt bowl', calories: 250, protein: 18, carbs: 20, fat: 8 })],
    })
    expect(stripped.items[0]?.calories).toBeUndefined()
    const resolved = bowl.map((item) => resolveCaptureItem(item))
    expect(resolved.find((item) => /yogurt/i.test(item.name))?.quantity).toBe(1)
    expect(resolved.find((item) => /yogurt/i.test(item.name))?.unit).toBe('cup')
    expect(mealKcal(resolved)).toBeGreaterThan(350)
    expect(mealKcal(resolved)).not.toBe(250)
    const remembered = bowl.map((item) => resolveCaptureItem(item, {
      profileId: 'a',
      usual: [{ match: 'greek yogurt', quantity: 1.5, unit: 'cup', slot: 'breakfast' }],
    }, 'breakfast'))
    expect(remembered.find((item) => /yogurt/i.test(item.name))?.quantity).toBe(1.5)
    expect(mealProtein(remembered)).toBeGreaterThan(35)
    const other = bowl.map((item) => resolveCaptureItem(item, { profileId: 'b', usual: [] }, 'breakfast'))
    expect(other.find((item) => /yogurt/i.test(item.name))?.quantity).toBe(1)
  })

  it('asks about oil and dressing only when the calories would move', () => {
    const oil = materialQuestions([food({ name: 'chicken skillet', unit: 'oz', quantity: 6 })])
    expect(oil.some((question) => /oil|butter/i.test(question))).toBe(true)
    const salad = materialQuestions([food({ name: 'greens', unit: 'cup', quantity: 2 })])
    expect(salad.some((question) => /dressing|oil/i.test(question))).toBe(true)
    const dressed = materialQuestions([food({ name: 'greens', unit: 'cup' }), food({ name: 'dressing', unit: 'tbsp', quantity: 1 })])
    expect(dressed.some((question) => /dressing/i.test(question))).toBe(false)
    const unsure = materialQuestions([food({ name: 'chicken breast', confidence: 0.4, calories: 180, unit: 'oz', quantity: 4 })])
    expect(unsure.some((question) => /Confirm chicken breast/.test(question))).toBe(true)
    const sure = materialQuestions([food({ name: 'chicken breast', confidence: 0.9, calories: 180, unit: 'oz', quantity: 4 })])
    expect(sure.some((question) => /Confirm chicken breast/.test(question))).toBe(false)
    expect(unsure.join(' ')).not.toMatch(/added oil|includes butter/i)
  })

  it('prefers a branded powder over a generic line and keeps a confirmed label', () => {
    const generic = resolveCaptureItem(food({ name: 'protein powder', quantity: 1, unit: 'scoop' }))
    const hit: FoodHit = {
      source: 'fatsecret', externalId: 'p1', name: 'Whey Isolate', brand: 'Example Brand',
      servings: [{ id: 's', label: '1 scoop', calories: 110, protein: 25, carbs: 2, fat: 1 }],
    }
    const branded = applyDatabaseHit(generic, hit)
    expect(branded.nutritionSource).toBe('brand')
    expect(branded.calories).toBe(110)
    expect(sourceHonesty('brand')).toBeNull()
    expect(sourceHonesty('restaurant')).toMatch(/Third-party/)
    expect(sourceHonesty('estimate')).toMatch(/Not a verified/)
    const label = resolveCaptureItem({ recordType: 'food', name: 'Greek yogurt', basis: 'extracted', confidence: 0.95, calories: 90, protein: 15, carbs: 4, fat: 0, quantity: 1 })
    expect(label.nutritionSource).toBe('label')
    expect(applyDatabaseHit(label, hit).calories).toBe(90)
    const mac = resolveCaptureItem(food({ name: 'baked mac and cheese', quantity: 1, unit: 'cup' }))
    expect(mac.calories).toBeGreaterThan(250)
    expect(mac.calories).toBeLessThan(450)
    expect(mac.fat ?? 0).toBeLessThan(20)
    expect(mac.nutritionSource).toBe('usda')
    const dryCup = applyDatabaseHit(food({ name: 'baked mac and cheese', quantity: 1, unit: 'cup', confidence: 0.9 }), {
      source: 'usda', externalId: 'dry', name: 'Macaroni and cheese, dry mix', brand: '',
      servings: [{ id: '1', label: '1 cup', calories: 967, protein: 20, carbs: 40, fat: 79 }],
    })
    expect(dryCup.calories).toBe(967)
    expect(dryCup.confidence).toBeLessThan(0.55)
    expect(dryCup.nutritionSource).toBe('estimate')
    expect(materialQuestions([dryCup]).some((question) => /kcal per cup/i.test(question))).toBe(true)
    expect(flagImplausible({ ...food({ name: 'Olive oil', quantity: 1, unit: 'tbsp', calories: 119, nutritionSource: 'usda' }) }).nutritionSource).toBe('usda')
    const fruity = flagImplausible(food({ name: 'pineapple', quantity: 1, unit: 'cup', calories: 249, protein: 73, nutritionSource: 'usda', confidence: 0.9 }))
    expect(fruity.nutritionSource).toBe('estimate')
    expect(fruity.confidence).toBeLessThan(0.55)
    expect(fruity.questions).toMatch(/protein/i)
    const plate = [
      food({ name: 'pineapple', calories: 120, protein: 18 }),
      food({ name: 'watermelon', calories: 129, protein: 20 }),
    ]
    expect(fruitPlateProteinQuestion(plate)).toMatch(/fruit/i)
    expect(materialQuestions(plate).some((question) => /protein/i.test(question))).toBe(true)
  })

  it('maps a visible count to grams and ignores a full-cup guess', () => {
    const bacon = resolveCaptureItem(food({ name: 'bacon', quantity: 1, unit: 'cup', visibleCount: 2, sizeClass: 'medium' }))
    expect(bacon.unit).toBe('g')
    expect(bacon.quantity).toBe(16)
    expect(bacon.calories ?? 0).toBeLessThan(120)
    const eggs = resolveCaptureItem(food({ name: 'eggs', quantity: 1, unit: 'cup', visibleCount: 2, sizeClass: 'medium' }))
    expect(eggs.quantity).toBe(100)
    expect(eggs.calories ?? 0).toBeGreaterThan(120)
    expect(eggs.calories ?? 0).toBeLessThan(180)
    const chunk = visualPortion({ name: 'pineapple', basis: 'estimate', sizeClass: 'small' })
    expect(chunk?.grams).toBeLessThan(80)
    expect(chunk?.grams).toBeGreaterThan(30)
    const unsure = resolveCaptureItem(food({ name: 'bacon', visibleCount: 2, sizeClass: 'medium', qtyLow: 1, qtyHigh: 4, confidence: 0.9 }))
    expect(unsure.questions).toMatch(/How much bacon/)
    expect(unsure.confidence).toBeLessThan(0.55)
    expect(portionChoices('bacon', 'g', { quantity: unsure.quantity, qtyLow: unsure.qtyLow, qtyHigh: unsure.qtyHigh }).map((choice) => choice.label)).toEqual([
      `${Math.round(unsure.qtyLow ?? 0)} g`,
      `${Math.round(unsure.quantity ?? 0)} g`,
      `${Math.round(unsure.qtyHigh ?? 0)} g`,
    ])
    const vague = visualPortion({ name: 'rice', basis: 'estimate', plateFraction: 0.2 })
    expect(vague).not.toBeNull()
    expect(vague?.wide).toBe(true)
    expect(vague!.high).toBeGreaterThan(vague!.grams)
    expect(vague!.low).toBeLessThan(vague!.grams)
    const counted = visualPortion({ name: 'eggs', basis: 'estimate', visibleCount: 2, sizeClass: 'medium' })
    expect(counted?.wide).toBe(false)
    const ranked = materialQuestions([
      food({ name: 'blueberries', questions: 'How much blueberries is on the plate?', calories: 30, quantity: 40, unit: 'g', qtyLow: 20, qtyHigh: 80 }),
      food({ name: 'ranch dressing', questions: 'How much ranch dressing is on the plate?', calories: 140, quantity: 15, unit: 'g', qtyLow: 5, qtyHigh: 30 }),
    ])
    expect(ranked[0]).toMatch(/dressing/)
    expect(ranked.length).toBeLessThanOrEqual(2)
    const butterQuestions = materialQuestions([
      food({ name: 'butter', calories: 100, quantity: 1, unit: 'tsp', questions: 'How much butter was used?', visibility: 'hidden_possible' }),
      food({ name: 'eggs', calories: 180, quantity: 2, unit: 'each', confidence: 0.4 }),
    ])
    expect(butterQuestions.filter((question) => /butter/i.test(question))).toHaveLength(1)
    const grams = resolveCaptureItem(food({ name: 'Greek yogurt', quantity: 227, unit: 'g' }))
    const cups = resolveCaptureItem(food({ name: 'Greek yogurt', quantity: 1, unit: 'cup' }))
    expect(grams.unit).toBe('cup')
    expect(cups.unit).toBe('cup')
    expect(Math.abs((grams.calories ?? 0) - (cups.calories ?? 0)) / (cups.calories || 1)).toBeLessThan(0.1)
    const heap = resolveCaptureItem(food({ name: 'granola', quantity: 114, unit: 'g' }))
    const overCup = resolveCaptureItem(food({ name: 'granola', quantity: 0.93, unit: 'cup' }))
    expect(heap.unit).toBe('cup')
    expect(heap.quantity).toBe(0.25)
    expect(overCup.quantity).toBe(0.25)
    expect(Math.abs((heap.calories ?? 0) - (overCup.calories ?? 0)) / (overCup.calories || 1)).toBeLessThan(0.1)
    expect(portionChoices('granola', 'g').every((choice) => !choice.label.endsWith(' g'))).toBe(true)
    const sauced = resolveCaptureItem(food({ name: 'pasta with sauce', quantity: 100, unit: 'g' }))
    expect((sauced.calories ?? 0) / 100).toBeGreaterThan(1.6)
    expect((sauced.calories ?? 0) / 100).toBeLessThan(2)
    expect(bowlAddonChoices([food({ name: 'Greek yogurt', quantity: 1, unit: 'cup' })])?.map((choice) => choice.label)).toEqual(['none', '1 tbsp', '2 tbsp'])
    expect(bowlAddonChoices([food({ name: 'Greek yogurt' }), food({ name: 'peanut butter', quantity: 1, unit: 'tbsp' })])).toBeNull()
    const spoon = resolveCaptureItem(food({ name: 'peanut butter', quantity: 1, unit: 'tbsp', portionLocked: true, confidence: 0.9 }))
    const coffee = resolveCaptureItem(food({ name: 'black coffee', recordType: 'drink', quantity: 1, unit: 'cup', basis: 'estimate' }))
    expect(coffee.quantity).toBe(1)
    expect(coffee.unit).toBe('cup')
    expect(coffee.calories).toBeGreaterThanOrEqual(2)
    expect(coffee.calories).toBeLessThan(3)
    expect(coffee.nutritionSource).toBe('usda')
    const unknownDrink = resolveCaptureItem(food({ name: 'hibiscus punch', recordType: 'drink', quantity: 1, unit: 'cup', basis: 'estimate' }))
    expect(unknownDrink.nutritionSource).toBe('estimate')
    expect(unknownDrink.calories ?? 0).toBeGreaterThan(0)
    expect(unknownDrink.portion).toMatch(/cup/)
    expect(spoon.nutritionSource).toBe('usda')
    expect(spoon.confidence).toBeGreaterThanOrEqual(0.9)
    expect(spoon.questions ?? '').not.toMatch(/protein/i)
    expect(spoon.protein ?? 0).toBeGreaterThan(3)
    const berries = resolveCaptureItem(food({ name: 'strawberries', quantity: 0.35, unit: 'cup' }))
    expect(berries.unit).toBe('cup')
    expect(berries.quantity).toBe(0.25)
    expect(berries.portion).toMatch(/1\/4 cup/)
    const remembered = resolveCaptureItem(food({ name: 'granola', sizeClass: 'heap', visibleCount: 1, confidence: 0.9 }), {
      profileId: 'a', usual: [{ match: 'granola', quantity: 0.25, unit: 'cup' }],
    })
    expect(remembered.unit).toBe('cup')
    expect(remembered.quantity).toBe(0.25)
    expect(remembered.questions ?? '').not.toMatch(/How much/)
  })

  it('prices an unmatched gram portion by density, not 120 kcal per gram', () => {
    const salad = resolveCaptureItem(food({ name: 'salad', quantity: 105, unit: 'g' }))
    expect(salad.calories).toBeGreaterThan(15)
    expect(salad.calories).toBeLessThan(40)
    expect(salad.protein ?? 0).toBeGreaterThan(0)
    expect(salad.protein ?? 0).toBeLessThan(8)
    const meat = resolveCaptureItem(food({ name: 'meat', quantity: 70, unit: 'g' }))
    expect(meat.calories).toBeGreaterThan(100)
    expect(meat.calories).toBeLessThan(200)
    expect((meat.calories ?? 0) / 70).toBeLessThan(9)
    const unknown = resolveCaptureItem(food({ name: 'xyzzy glorp', quantity: 40, unit: 'g' }))
    expect(unknown.calories).toBeGreaterThan(40)
    expect(unknown.calories).toBeLessThan(90)
    expect((unknown.calories ?? 0) / 40).toBeLessThan(9)
  })

  it('keeps protein on a gram-sized USDA generic', () => {
    const potatoes = resolveCaptureItem(food({ name: 'roasted potatoes', quantity: 100, unit: 'g' }))
    expect(potatoes.nutritionSource).toBe('usda')
    expect(potatoes.protein).toBeGreaterThan(1)
    const romanesco = resolveCaptureItem(food({ name: 'romanesco', quantity: 80, unit: 'g' }))
    expect(romanesco.nutritionSource).toBe('usda')
    expect(romanesco.protein).toBeGreaterThan(1)
  })

  it('keeps a yogurt bowl as separate foods with the usual portion chips', () => {
    const parts = separateVisibleFoods(food({ name: 'Greek yogurt with strawberries and granola', quantity: 1, unit: 'cup' }))
    expect(parts.map((item) => item.name)).toEqual(['Greek yogurt', 'strawberries', 'granola'])
    const resolved = parts.map((item) => resolveCaptureItem(item))
    expect(resolved.find((item) => /yogurt/i.test(item.name))?.unit).toBe('cup')
    expect(resolved.find((item) => /granola/i.test(item.name))?.quantity).toBe(0.25)
    expect(mealKcal(resolved)).toBeGreaterThan(250)
    expect(mealKcal(resolved)).toBeLessThan(450)
    expect(separateVisibleFoods(food({ name: 'baked mac and cheese', quantity: 1, unit: 'cup' }))).toHaveLength(1)
  })

  it('blocks Confirm and log for an impossible item until it is edited or removed', () => {
    const runaway = food({ name: 'salad', quantity: 105, unit: 'g', calories: 12600, protein: 630, carbs: 0, fat: 0, nutritionSource: 'estimate' })
    const blocked = confirmBlock([runaway], true)
    expect(blocked.impossible).toBe(true)
    expect(blocked.message).toMatch(/impossible|don't match/)
    const fixed = resolveCaptureItem(food({ name: 'salad', quantity: 105, unit: 'g' }))
    expect(confirmBlock([fixed], false).impossible).toBe(false)
    const heavy = [
      food({ name: 'plate', calories: 2800, protein: 150, carbs: 300, fat: 100, nutritionSource: 'usda' }),
    ]
    expect(confirmBlock(heavy, false).plate).toBe(true)
    expect(confirmBlock(heavy, false).impossible).toBe(false)
    expect(confirmBlock(heavy, true).message).toBeNull()
  })

  it('rescales a serving in code and flags a bad estimate without rewriting a label', () => {
    const yogurt = resolveCaptureItem(food({ name: 'Greek yogurt', quantity: 1, unit: 'cup', visibility: 'visible' }))
    const doubled = applyPortion(yogurt, 2)
    expect(doubled.calories).toBe((yogurt.calories ?? 0) * 2)
    const flags = validateMeal([{ ...yogurt, calories: 250, protein: 43, carbs: 40, fat: 16, nutritionSource: 'estimate', confirmedLabel: false }], 250)
    expect(flags.some((flag) => /disagree|add to/i.test(flag))).toBe(true)
    const label = validateMeal([{ ...yogurt, calories: 90, protein: 15, carbs: 4, fat: 0, nutritionSource: 'label', confirmedLabel: true }])
    expect(label.some((flag) => /was not changed/i.test(flag))).toBe(false)
    const shares = macroEnergyShares(43, 40, 16)
    expect(shares.protein + shares.carbs + shares.fat).toBe(100)
  })

  it('edits the open draft instead of adding a second record', () => {
    let items = bowl.map((item) => resolveCaptureItem(item))
    const eggs = applyCorrection('Actually I had four eggs', items)
    expect(eggs.items.filter((item) => /egg/i.test(item.name))).toHaveLength(1)
    expect(eggs.items.find((item) => /egg/i.test(item.name))?.quantity).toBe(4)
    items = eggs.items
    const peanut = applyCorrection('two tablespoons of peanut butter', items)
    expect(peanut.items.filter((item) => /peanut/i.test(item.name))).toHaveLength(1)
    expect(peanut.items.find((item) => /peanut/i.test(item.name))?.quantity).toBe(2)
    const removed = applyCorrection('remove the granola', peanut.items)
    expect(removed.items.some((item) => /granola/i.test(item.name))).toBe(false)
    const half = applyCorrection('I only ate half', removed.items)
    expect(half.items[0]?.quantity).toBe((removed.items[0]?.quantity ?? 1) / 2)
    const moved = applyCorrection("this was yesterday's dinner", half.items, null, '2026-12-14')
    expect(moved.items[0]?.date).toBe('2026-12-13')
    expect(moved.items[0]?.meal).toBe('dinner')
    const drink = applyCorrection('add a Coke Zero', moved.items)
    expect(drink.items.filter((item) => item.recordType === 'drink')).toHaveLength(1)
    expect(drink.items.find((item) => item.recordType === 'drink')?.calories).toBe(0)
    const powder = applyCorrection('use my usual protein powder', drink.items, { profileId: 'a', usual: [{ match: 'protein powder', quantity: 1, unit: 'scoop' }] })
    expect(powder.items.filter((item) => /protein powder/i.test(item.name))).toHaveLength(1)
    expect(powder.items.find((item) => /protein powder/i.test(item.name))?.nutritionSource).toBe('saved')
  })

  it('changes only the item a clause names', () => {
    const plate = [
      food({ name: 'scrambled eggs', quantity: 2, unit: 'each', calories: 180 }),
      food({ name: 'toast', quantity: 1, unit: 'slice', calories: 80 }),
      food({ name: 'butter', quantity: 1, unit: 'tsp', calories: 36 }),
      food({ name: 'black coffee', recordType: 'drink', quantity: 1, unit: 'cup', calories: 5 }),
    ]
    const heard = [
      'Actually make that three eggs, and I only ate half the toast.',
      'Actually, make that three eggs, and I only ate half the toast.',
      'ACTUALLY, make that three eggs, and I only ate half the toast.',
      'Actually. Make that three eggs. And I only ate half the toast.',
      'Oh, wait, um, sorry, actually, make that three eggs, and I only ate half the toast.',
    ]
    for (const said of heard) {
      const spoken = applyCorrection(said, plate)
      expect(spoken.resolved, said).toBe(true)
      expect(spoken.items.find((item) => /egg/i.test(item.name))?.quantity, said).toBe(3)
      expect(spoken.items.find((item) => /egg/i.test(item.name))?.calories, said).toBe(270)
      expect(spoken.items.find((item) => /toast/i.test(item.name))?.quantity, said).toBe(0.5)
      expect(spoken.items.find((item) => /toast/i.test(item.name))?.calories, said).toBe(40)
      expect(spoken.items.find((item) => /^butter$/i.test(item.name))?.quantity, said).toBe(1)
      expect(spoken.items.find((item) => /coffee/i.test(item.name))?.quantity, said).toBe(1)
    }
    const doubled = plate.map((item) => /egg/i.test(item.name) ? { ...item, quantity: 4, calories: 360 } : item)
    expect(applyCorrection('make it 2 eggs', doubled).items.find((item) => /egg/i.test(item.name))?.quantity).toBe(2)
    const rice = [food({ name: 'rice', quantity: 1, unit: 'cup', calories: 200 }), food({ name: 'beans', quantity: 1, unit: 'cup', calories: 120 })]
    const halfRice = applyCorrection('half the rice', rice)
    expect(halfRice.items.find((item) => /rice/i.test(item.name))?.quantity).toBe(0.5)
    expect(halfRice.items.find((item) => /beans/i.test(item.name))?.quantity).toBe(1)
    const whole = applyCorrection('I only ate half', plate)
    expect(whole.items.every((item, index) => item.quantity === (plate[index]?.quantity ?? 1) / 2)).toBe(true)
    const without = applyCorrection('no butter', plate)
    expect(without.items.some((item) => /^butter$/i.test(item.name))).toBe(false)
    expect(without.items.find((item) => /egg/i.test(item.name))?.quantity).toBe(2)
    const unclear = applyCorrection('Actually make that three eggs, and rearrange the plate.', plate)
    expect(unclear.resolved).toBe(false)
    expect(unclear.items.find((item) => /egg/i.test(item.name))?.quantity).toBe(2)
    expect(unclear.items.find((item) => /toast/i.test(item.name))?.quantity).toBe(1)
  })

  it('recomputes a point calorie range after a correction', () => {
    const plate = [
      food({ name: 'scrambled eggs', quantity: 2, unit: 'each', calories: 160, caloriesLow: 160, caloriesHigh: 160, qtyLow: 2, qtyHigh: 2 }),
      food({ name: 'toast', quantity: 1, unit: 'slice', calories: 96, caloriesLow: 96, caloriesHigh: 96, qtyLow: 1, qtyHigh: 1 }),
      food({ name: 'butter', quantity: 1, unit: 'tsp', calories: 67, caloriesLow: 67, caloriesHigh: 67, qtyLow: 1, qtyHigh: 1 }),
      food({ name: 'black coffee', recordType: 'drink', quantity: 1, unit: 'cup', calories: 2, caloriesLow: 2, caloriesHigh: 2 }),
    ]
    expect(draftCalorieRange(plate)).toEqual({ low: 323, high: 323 })
    const corrected = applyCorrection('Actually, make that three eggs, and I only ate half the toast.', plate)
    expect(corrected.resolved).toBe(true)
    expect(draftCalorieRange(corrected.items)).toEqual({ low: 355, high: 355 })
    const wide = draftCalorieRange([food({ name: 'rice', calories: 200, caloriesLow: 120, caloriesHigh: 280, quantity: 1, unit: 'cup', qtyLow: 0.6, qtyHigh: 1.4 })])
    expect(wide).toEqual({ low: 120, high: 280 })
  })

  it('recognizes a repeated plan meal and keeps another profile’s plan separate', () => {
    expect(planOverlap(['greek yogurt', 'strawberries', 'granola'], 'Greek Yogurt Bowl with Strawberries, Granola and Peanut Butter')).toBeGreaterThan(0.4)
    const first = householdMealPlans('profile-a', 1, '2026-12-14T00:00:00.000Z')
    const second = householdMealPlans('profile-b', 1, '2026-12-14T00:00:00.000Z')
    expect(first[0]?.profileId).toBe('profile-a')
    expect(second[0]?.profileId).toBe('profile-b')
    expect(first[0]?.id).not.toBe(second[0]?.id)
    const breakfast = first.flatMap((plan) => plan.days).find((day) => day.date === '2026-12-14')?.meals[0]
    expect(breakfast?.calories).toBeGreaterThan(400)
    expect(breakfast?.note).toMatch(/Not eaten until you confirm/)
    expect(first.every((plan) => plan.days.every((day) => day.date >= '2026-12-14' && day.date <= '2026-12-24'))).toBe(true)
  })

  it('rebuilds the recorded yogurt-bowl photo instead of leaving yogurt at 0', () => {
    expect(GENERIC_FOODS.length).toBeGreaterThanOrEqual(150)
    const recorded = {
      result: { format: 'rally-capture' as const, kind: 'food' as const, confidence: 0.95, items: [
        { recordType: 'food' as const, name: 'Yogurt', basis: 'estimate' as const, confidence: 0.9, form: 'base', visibility: 'visible' as const, questions: 'What type of yogurt is this and what is the exact portion?' },
        { recordType: 'food' as const, name: 'Strawberries', basis: 'estimate' as const, confidence: 0.95, form: 'topping', visibility: 'visible' as const },
        { recordType: 'food' as const, name: 'Granola', basis: 'estimate' as const, confidence: 0.9, form: 'topping', visibility: 'visible' as const },
      ] },
      usage: { inputTokens: 1936, outputTokens: 236, estimatedUsd: 0.0011708 },
    }
    const stripped = releaseModelNutrition(recorded.result)
    expect(stripped.items.every((item) => item.calories == null)).toBe(true)
    const photo = stripped.items.map((item) => resolveCaptureItem(item))
    expect(photo.find((item) => /yogurt/i.test(item.name))?.calories).toBeGreaterThan(50)
    const granola = photo.find((item) => /granola/i.test(item.name))
    expect(granola?.quantity).toBe(0.25)
    expect(granola?.unit).toBe('cup')
    expect(granola?.calories).toBeGreaterThan(80)
    expect(granola?.calories).toBeLessThan(180)
    expect(photo.every((item) => (item.calories ?? 0) > 0 && item.nutritionSource && item.nutritionSource !== 'estimate')).toBe(true)
    expect(mealKcal(photo)).toBeGreaterThan(250)
    expect(mealKcal(photo)).toBeLessThan(450)
    const plans = householdMealPlans('profile-a', 1, '2026-12-14T08:00:00.000Z')
    const breakfast = plans.flatMap((plan) => plan.days).find((day) => day.date === '2026-12-14')?.meals[0]
    expect(breakfast).toBeTruthy()
    const suggestion = suggestPlanMeal(photo, breakfast ? [breakfast] : [], 'breakfast')
    expect(suggestion?.name).toMatch(/Yogurt/)
    expect(suggestPlanMeal(
      [food({ name: 'baked mac and cheese' })],
      [{ slot: 'snack', name: 'Cottage Cheese and Pineapple', ingredients: ['cottage cheese', 'pineapple'] }],
      'snack',
    )).toBeNull()
    const confirmed = ingredientsAsCapture(breakfast!)
    expect(confirmed.some((item) => /peanut/i.test(item.name))).toBe(true)
    expect(mealKcal(confirmed)).toBeGreaterThanOrEqual(440)
    expect(mealKcal(confirmed)).toBeLessThanOrEqual(500)
    expect(mealProtein(confirmed)).toBeGreaterThanOrEqual(38)
    expect(mealProtein(confirmed)).toBeLessThanOrEqual(48)
    const yogurt = resolveCaptureItem(food({ name: 'Greek yogurt', quantity: 1, unit: 'cup', portionLocked: true }))
    const berry = resolveCaptureItem(food({ name: 'Strawberries', quantity: 1, unit: 'cup', portionLocked: true }))
    const spread = resolveCaptureItem(food({ name: 'peanut butter', quantity: 1, unit: 'tbsp', portionLocked: true }))
    for (const choice of portionChoices('Greek yogurt', 'cup')) {
      const next = applyPortion(yogurt, choice.quantity)
      expect(next.portion).toBe(formatQuantity(choice.quantity, 'cup'))
      expect(next.calories).toBeCloseTo((yogurt.perCalories ?? 0) * choice.quantity, 0)
    }
    const granolaChips = portionChoices('Granola', 'g', { quantity: 114, qtyLow: 68, qtyHigh: 182 })
    expect(granolaChips.map((choice) => choice.label)).toEqual(['2 tbsp', '1/4 cup', '1/2 cup'])
    expect(granolaChips.some((choice) => choice.label.endsWith(' g'))).toBe(false)
    for (const choice of granolaChips) {
      const next = choosePortion(granola!, choice)
      expect(next.unit).toBe(choice.unit)
      expect(next.quantity).toBe(choice.quantity)
    }
    for (const choice of portionChoices('peanut butter', 'tbsp')) {
      expect(applyPortion(spread, choice.quantity).calories).toBeCloseTo((spread.perCalories ?? 0) * choice.quantity, 0)
    }
    expect(applyPortion(berry, 0.5).calories).toBeCloseTo((berry.perCalories ?? 0) * 0.5, 0)
    expect(applyPortion(berry, 1).calories).toBeCloseTo(berry.perCalories ?? 0, 0)
  })

  it('keeps a saved portion and fills only the missing defaults', () => {
    const memory = {
      getItem: (key: string) => memory.rows.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.rows.set(key, value) },
      removeItem: (key: string) => { memory.rows.delete(key) },
      rows: new Map<string, string>(),
    }
    vi.stubGlobal('localStorage', memory)
    writePortionMemory({ profileId: 'p', usual: [{ match: 'Greek yogurt', quantity: 2, unit: 'cup', slot: 'breakfast' }, { match: 'chia', quantity: 1, unit: 'tbsp' }] })
    const merged = mergePortionMemory('p', DEFAULT_USUAL)
    const yogurt = merged.usual.find((row) => row.match === 'Greek yogurt' && row.slot === 'breakfast')
    expect(yogurt).toEqual({ match: 'Greek yogurt', quantity: 2, unit: 'cup', slot: 'breakfast' })
    expect(merged.usual.filter((row) => row.match.toLowerCase() === 'greek yogurt')).toHaveLength(2)
    expect(merged.usual.some((row) => row.match === 'oats' && row.quantity === 0.5)).toBe(true)
    expect(merged.usual.some((row) => row.match === 'chia')).toBe(true)
    vi.unstubAllGlobals()
  })

  it('picks the meal from the clock', () => {
    expect(defaultMealForHour(8, 0)).toBe('breakfast')
    expect(defaultMealForHour(10, 29)).toBe('breakfast')
    expect(defaultMealForHour(10, 30)).toBe('lunch')
    expect(defaultMealForHour(14, 59)).toBe('lunch')
    expect(defaultMealForHour(15, 0)).toBe('snack')
    expect(defaultMealForHour(16, 29)).toBe('snack')
    expect(defaultMealForHour(16, 30)).toBe('dinner')
  })
})
