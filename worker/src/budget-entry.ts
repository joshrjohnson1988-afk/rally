import { HouseholdBudget } from './budget.ts'

export { HouseholdBudget }

interface BudgetNs {
  idFromName(name: string): unknown
  get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> }
}

export default {
  async fetch(request: Request, env: { HOUSEHOLD: BudgetNs }): Promise<Response> {
    const id = env.HOUSEHOLD.idFromName('household')
    return env.HOUSEHOLD.get(id).fetch(request.url, { method: 'POST', body: await request.text() })
  },
}
