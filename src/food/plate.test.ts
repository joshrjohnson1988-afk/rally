import { describe, expect, it } from 'vitest'
import { configuredMeal, plateTotals, withoutPart } from './plate.ts'

const plate = [
  { name: 'Chicken burrito bowl', role: 'item' as const, calories: 570, protein: 40 },
  { name: 'Sour cream', role: 'sauce' as const, calories: 60, protein: 1 },
  { name: 'Soda', role: 'drink' as const, calories: 140, protein: 0 },
]

describe('combination plate', () => {
  it('removes a sauce once and can change the serving', () => {
    expect(plateTotals(plate).calories).toBe(770)
    const noSauce = withoutPart(plate, 'Sour cream')
    expect(plateTotals(noSauce).calories).toBe(710)
    expect(plateTotals(noSauce, 2).calories).toBe(1420)
    expect(plateTotals(noSauce, 2).calories).not.toBe(710 * 4)
  })

  it('builds a meal from verified parts and does not invent an add-on', () => {
    const meal = configuredMeal([
      { name: 'Chicken burrito bowl', role: 'item', calories: 570, protein: 40, verified: true },
      { name: 'Sour cream', role: 'sauce', calories: 60, protein: 1, verified: true },
      { name: 'extra sauce', role: 'sauce', calories: 0, protein: 0, verified: false },
    ], 1, [])
    expect(meal.estimated).toBe(true)
    expect(meal.calories).toBe(630)
    const sized = configuredMeal(meal.parts, 2, ['Sour cream'])
    expect(sized.calories).toBe(1140)
    expect(sized.calories).not.toBe(630 * 4)
    expect(sized.parts.map((part) => part.name)).toEqual(['Chicken burrito bowl', 'extra sauce'])
  })
})
