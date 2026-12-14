import { describe, expect, it } from 'vitest'
import { clarifyFromIngredients, errorStats, percentError, plateErrors } from './eval.ts'

describe('nutrition5k eval math', () => {
  it('reports median and mean absolute error', () => {
    expect(errorStats([10, -30, 20])).toEqual({ median: 20, mean: 20 })
    expect(percentError([-50, 20], [200, 100])).toEqual({ median: 22.5, mean: 22.5 })
    expect(errorStats([])).toEqual({ median: null, mean: null })
  })

  it('clarifies a weighed ingredient list without a second model call', () => {
    const plate = clarifyFromIngredients([
      { name: 'chicken', grams: 100, kcal: 165, protein: 31 },
      { name: 'salt', grams: 2, kcal: 0, protein: 0 },
    ])
    expect(plate.unmatched).toBe(1)
    expect(plate.items[0]?.needsInfo).toBeFalsy()
    expect(plate.items[0]?.calories).toBeGreaterThan(140)
    expect(plate.items[0]?.calories).toBeLessThan(200)
    expect(plate.items[1]?.calories).toBe(0)
    const errors = plateErrors(plate.items, 165, 31)
    expect(Math.abs(errors.kcal)).toBeLessThan(40)
  })
})
