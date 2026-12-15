export const SUGGEST_PROMPT = "Replace this week's plan with suggested meals?"

export function shouldReplaceWithSuggestions(confirmed: boolean): boolean {
  return confirmed
}

export function householdPlanAvailable(today: string): boolean {
  return today >= '2026-12-14' && today <= '2026-12-24'
}

/** A library suggestion for this week is replaced. An imported plan is left in place. */
export function suggestedPlanIds(plans: { id: string; weekStart: string; profileId: string; generatorId: string }[], weekStart: string, profileId: string): string[] {
  return plans
    .filter((plan) => plan.weekStart === weekStart && plan.profileId === profileId && plan.generatorId !== 'import' && plan.generatorId !== 'household-dec-2026')
    .map((plan) => plan.id)
}
