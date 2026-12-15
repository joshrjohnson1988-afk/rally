import { describe, expect, it } from 'vitest'
import { householdPlanAvailable, shouldReplaceWithSuggestions, suggestedPlanIds, SUGGEST_PROMPT } from './planActions.ts'

describe('meal plan actions', () => {
  it('asks before replacing a week with suggested meals', () => {
    expect(SUGGEST_PROMPT).toBe("Replace this week's plan with suggested meals?")
    expect(shouldReplaceWithSuggestions(false)).toBe(false)
    expect(shouldReplaceWithSuggestions(true)).toBe(true)
  })

  it('replaces a suggested plan and keeps an imported one', () => {
    const ids = suggestedPlanIds([
      { id: 'suggested', weekStart: '2026-12-14', profileId: 'p', generatorId: 'rules-v1' },
      { id: 'household', weekStart: '2026-12-14', profileId: 'p', generatorId: 'household-dec-2026' },
      { id: 'imported', weekStart: '2026-12-14', profileId: 'p', generatorId: 'import' },
      { id: 'other', weekStart: '2026-12-21', profileId: 'p', generatorId: 'rules-v1' },
    ], '2026-12-14', 'p')
    expect(ids).toEqual(['suggested'])
    expect(householdPlanAvailable('2026-12-14')).toBe(true)
    expect(householdPlanAvailable('2026-12-25')).toBe(false)
  })
})
