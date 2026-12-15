import { describe, expect, it } from 'vitest'
import { alignDetailServings, dedupeFoods, defaultServing, dropProteinlessWhenAnotherExists, editorServingCount, fatSecretErrorCode, foodMatchScore, groupFoods, parseFatSecretDescription, parseFatSecretFood, parseFatSecretSearch, parseOpenFoodFacts, parseUsdaSearch, preferRealServings, rescaleLoggedQuantity, totalsForQuantity } from './model.ts'
import type { FoodHit } from './model.ts'

const egg = (source: FoodHit['source'], servings: number): FoodHit => ({
  source,
  externalId: source,
  name: 'Egg',
  brand: '',
  servings: Array.from({ length: servings }, (_, index) => ({ id: String(index), label: '1 large', calories: 72, protein: 6, carbs: 0, fat: 5 })),
})

describe('food catalog math', () => {
  it('multiplies a per-serving base once', () => {
    const serving = { id: '1', label: '1 burger', calories: 220, protein: 12, carbs: 20, fat: 9 }
    expect(totalsForQuantity(serving, 2).calories).toBe(440)
    expect(totalsForQuantity(serving, 2).calories).not.toBe(880)
    expect(totalsForQuantity(serving, 1).protein).toBe(12)
    expect(rescaleLoggedQuantity({ calories: 220, protein: 12, carbs: 20, fat: 9, quantity: 1 }, 2)).toMatchObject({ calories: 440, protein: 24, carbs: 40, fat: 18, quantity: 2 })
    expect(rescaleLoggedQuantity({ calories: 440, protein: 24, quantity: 2 }, 1).calories).toBe(220)
    expect(rescaleLoggedQuantity({ calories: 440, quantity: 2 }, 3).calories).not.toBe(440 * 3)
    expect(editorServingCount(0.125, '1/8 cup')).toBe(1)
    const granola = rescaleLoggedQuantity({ calories: 72, protein: 2, carbs: 10, fat: 3, quantity: 0.125, servingLabel: '1/8 cup' }, 2)
    expect(granola).toMatchObject({ calories: 144, protein: 4, carbs: 20, fat: 6, quantity: 2 })
    expect(granola.calories).not.toBe(1152)
    expect(rescaleLoggedQuantity(granola, 1)).toMatchObject({ calories: 72, quantity: 1 })
  })

  it('dedupes the same food and groups brands', () => {
    const groups = groupFoods([
      egg('usda', 1),
      egg('fatsecret', 3),
      { source: 'fatsecret', externalId: 'm', name: 'Big Mac', brand: "McDonald's", servings: [{ id: 's', label: '1 item', calories: 590 }] },
    ])
    expect(groups[0]?.name).toBe('Foods')
    expect(groups[0]?.items).toHaveLength(1)
    expect(groups[0]?.items[0]?.source).toBe('fatsecret')
    expect(groups[1]?.name).toBe("McDonald's")
    const ranked = groupFoods([
      egg('usda', 1),
      { source: 'fatsecret', externalId: 'm', name: 'Big Mac', brand: "McDonald's", servings: [{ id: 's', label: '1 sandwich', calories: 590 }] },
    ], "mcdonald's")
    expect(ranked.map((group) => group.name)).toEqual(["McDonald's", 'Foods'])
    expect(groupFoods([
      egg('usda', 1),
      { source: 'fatsecret', externalId: 'w', name: 'Honey Butter Chicken Biscuit', brand: 'Whataburger', servings: [{ id: 's', label: '1 biscuit', calories: 500 }] },
    ], 'whataburger honey')[0]?.name).toBe('Whataburger')
    expect(groupFoods([
      { source: 'fatsecret', externalId: 'b', name: 'Chicken Burrito Bowl', brand: 'Better Bowls', servings: [{ id: 'b', label: '1 bowl', calories: 640 }] },
      { source: 'fatsecret', externalId: 'c', name: 'Chicken Burrito Bowl', brand: 'Chipotle Mexican Grill', servings: [{ id: 'c', label: '1 bowl', calories: 570 }] },
    ], 'chipotle chicken burrito bowl').map((group) => group.name)).toEqual(['Chipotle Mexican Grill', 'Better Bowls'])
    expect(preferRealServings([
      { id: 'g', label: '100 g', calories: 200 },
      { id: 's', label: '1 sandwich', calories: 590 },
    ])[0]?.label).toBe('1 sandwich')
    expect(defaultServing([
      { id: 'g', label: '100 g', calories: 147 },
      { id: 'large', label: '1 large', calories: 74 },
    ])?.label).toBe('1 large')
    expect(dedupeFoods([egg('usda', 2), egg('fatsecret', 2)])).toHaveLength(1)
    const same: FoodHit = { source: 'usda', externalId: '1', name: 'Chicken, breast, roasted', brand: '', servings: [{ id: '1', label: '1 breast', calories: 165 }] }
    const other: FoodHit = { ...same, source: 'fatsecret', externalId: '2' }
    expect(foodMatchScore(same, 'roasted chicken breast')).toBe(foodMatchScore(other, 'roasted chicken breast'))
    const closer = groupFoods([
      { source: 'fatsecret', externalId: 'n', name: 'Chicken Sandwich', brand: "McDonald's", servings: [{ id: 'n', label: '1 sandwich', calories: 400 }] },
      same,
    ], 'roasted chicken breast')
    expect(closer[0]?.name).toBe('Foods')
    expect(closer[0]?.items[0]?.source).toBe('usda')
    const eggs = groupFoods([
      { source: 'fatsecret', externalId: 'gv', name: 'Large Eggs', brand: 'Great Value', servings: [{ id: '1', label: '1 egg', calories: 70 }] },
      { source: 'fatsecret', externalId: 'ks', name: 'Eggs', brand: 'Kirkland', servings: [{ id: '2', label: '1 egg', calories: 70 }] },
      { source: 'usda', externalId: '171477', name: 'Egg, whole, raw', brand: '', servings: [{ id: '100', label: '100 g', calories: 143 }] },
    ], 'egg')
    expect(eggs[0]?.name).toBe('Foods')
  })

  it('reads a FatSecret description and a USDA search row', () => {
    const serving = parseFatSecretDescription('Per 1 large - Calories: 72kcal | Fat: 4.75g | Carbs: 0.36g | Protein: 6.28g', '9')
    expect(serving).toMatchObject({ id: '9', label: '1 large', calories: 72, protein: 6.28 })
    const hits = parseFatSecretSearch({
      foods: { food: { food_id: '9', food_name: 'Egg', food_type: 'Generic', food_description: 'Per 1 large - Calories: 72kcal | Fat: 4.75g | Carbs: 0.36g | Protein: 6.28g' } },
    })
    expect(hits[0]?.brand).toBe('')
    const usda = parseUsdaSearch({
      foods: [{ fdcId: 171477, description: 'Egg, whole, raw', dataType: 'SR Legacy', foodNutrients: [{ nutrientId: 1008, value: 143 }, { nutrientId: 1003, value: 12.6 }] }],
    })
    expect(usda[0]).toMatchObject({ source: 'usda', externalId: '171477', servings: [{ label: '100 g', calories: 143 }] })
    const potatoes = parseUsdaSearch({
      foods: [
        { fdcId: 1, description: 'Potatoes, roasted', dataType: 'SR Legacy', foodNutrients: [{ nutrientNumber: '208', value: 93 }, { nutrientNumber: '203', value: 2.1 }] },
        { fdcId: 2, description: 'Potatoes, roasted, missing protein', dataType: 'Foundation', foodNutrients: [{ nutrientId: 1008, value: 90 }, { nutrientId: 1003, value: 0 }] },
        { fdcId: 3, description: 'Olive oil', dataType: 'SR Legacy', foodNutrients: [{ nutrientId: 1008, value: 884 }, { nutrientId: 1003, value: 0 }] },
      ],
    })
    expect(potatoes.map((hit) => hit.name)).toEqual(['Potatoes, roasted', 'Olive oil'])
    expect(potatoes[0]?.servings[0]?.protein).toBe(2.1)
    expect(dropProteinlessWhenAnotherExists(potatoes)).toHaveLength(2)
  })

  it('keeps a gluten-free mark only when Open Food Facts states it', () => {
    const plain = parseOpenFoodFacts({ product: { product_name: 'Oats', nutriments: { 'energy-kcal_100g': 379 } } }, '12345678')
    expect(plain?.glutenFree).toBeUndefined()
    const marked = parseOpenFoodFacts({
      product: { product_name: 'Oats', labels_tags: ['en:gluten-free'], nutriments: { 'energy-kcal_serving': 150, proteins_serving: 5 } },
    }, '12345678')
    expect(marked?.glutenFree).toBe(true)
    expect(marked?.servings[0]?.calories).toBe(150)
  })

  it('reads a Basic-tier foods.search body and a 200 permission error', () => {
    expect(fatSecretErrorCode({ error: { code: 12, message: 'Insufficient permission to access this method' } })).toBe(12)
    expect(fatSecretErrorCode({ foods: { food: [] } })).toBeNull()
    const hits = parseFatSecretSearch({
      foods: {
        max_results: '20',
        page_number: '0',
        total_results: '1',
        food: [{
          food_id: '4384',
          food_name: 'Big Mac',
          food_type: 'Brand',
          brand_name: "McDonald's",
          food_description: 'Per 1 sandwich - Calories: 590kcal | Fat: 34.00g | Carbs: 46.00g | Protein: 25.00g',
        }],
      },
    })
    expect(hits[0]).toMatchObject({ source: 'fatsecret', externalId: '4384', brand: "McDonald's", servings: [{ label: '1 sandwich', calories: 590 }] })
    const detail = parseFatSecretFood({
      food: {
        food_id: '4384',
        food_name: 'Big Mac',
        food_type: 'Brand',
        brand_name: "McDonald's",
        servings: { serving: [{ serving_id: '1', serving_description: '1 sandwich', calories: '590', protein: '25', carbohydrate: '46', fat: '34' }] },
      },
    })
    expect(detail?.servings[0]).toMatchObject({ id: '1', label: '1 sandwich', calories: 590, protein: 25 })
    const rounded = parseFatSecretDescription('Per 1 cup - Calories: 196.6kcal | Fat: 8.00g | Carbs: 22.00g | Protein: 6.00g', '7')
    expect(rounded?.calories).toBe(197)
    expect(alignDetailServings(
      [{ id: 'search', label: '1 cup', calories: 196.6 }],
      [{ id: 'detail', label: '1 cup', calories: 195 }],
    )[0]?.calories).toBe(197)
    expect(alignDetailServings(
      [{ id: 'search', label: '1 cup', calories: 197 }],
      [{ id: 'detail', label: '100 g', calories: 80 }],
    )[0]?.calories).toBe(80)
  })
})
