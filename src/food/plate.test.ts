import { describe, expect, it } from 'vitest'
import { plateTotals, withoutPart } from './plate.ts'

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
})
