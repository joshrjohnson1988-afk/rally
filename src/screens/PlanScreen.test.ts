import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { todayIso, weekStart } from '../domain/dates.ts'

vi.mock('../state/store.tsx', () => ({
  useRally: () => ({
    bundle: {
      profile: { id: 'p', dietaryNeeds: [], allergies: '', foodPreferences: '' },
      settings: { weekStartsOn: 1, calorieTarget: 2050, proteinTargetG: 170 },
      foods: [],
      mealPlans: [{
        id: 'suggested',
        profileId: 'p',
        weekStart: weekStart(todayIso(), 1),
        generatorId: 'rules-v1',
        notes: ['Library week'],
        days: [{
          date: weekStart(todayIso(), 1),
          meals: [{ id: 'm1', slot: 'breakfast', name: 'Oatmeal', portion: '1 cup', ingredients: ['oats'], calories: 300, protein: 10 }],
        }],
      }],
    },
    saveHouseholdPlan: vi.fn(),
    saveSettings: vi.fn(),
    generateMeals: vi.fn(async () => undefined),
    clearWeekPlan: vi.fn(),
    logPlannedMeal: vi.fn(),
    skipPlannedMeal: vi.fn(),
    swapMeal: vi.fn(),
    scalePlannedPortion: vi.fn(),
  }),
}))

describe('plan screen actions', () => {
  it('puts the household plan button before the first day when a suggested plan is showing', async () => {
    const { PlanScreen } = await import('./PlanScreen.tsx')
    const html = renderToStaticMarkup(createElement(PlanScreen))
    const button = html.indexOf('data-testid="household-plan"')
    const day = html.indexOf('class="card"')
    expect(button).toBeGreaterThan(-1)
    expect(day).toBeGreaterThan(-1)
    expect(button).toBeLessThan(day)
    expect(html.indexOf('data-testid="generate-plan"')).toBeGreaterThan(button)
    expect(html.indexOf('data-testid="clear-week-plan"')).toBeGreaterThan(html.indexOf('data-testid="generate-plan"'))
    expect(html.indexOf('data-testid="clear-week-plan"')).toBeLessThan(day)
  })
})
