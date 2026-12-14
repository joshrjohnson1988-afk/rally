import captureWorker from './index.ts'
import type { Env } from './index.ts'
import { HouseholdBudget } from './budget.ts'
import { handleAppGate } from './gate.ts'

export { HouseholdBudget }

export interface StagingEnv extends Env {
  APP_GATE?: string
  ASSETS?: { fetch(input: Request): Promise<Response> }
}

/** Gate, then /v1 on the capture handler, then static assets. One worker. */
export async function routeStaging(request: Request, env: StagingEnv): Promise<Response> {
  const gated = await handleAppGate(request, env)
  if (gated) return gated
  const url = new URL(request.url)
  if (url.pathname.startsWith('/v1')) return captureWorker.fetch(request, env)
  if (env.ASSETS) return env.ASSETS.fetch(request)
  return new Response('Not found', { status: 404 })
}

export default {
  async fetch(request: Request, env: StagingEnv): Promise<Response> {
    return routeStaging(request, env)
  },
}
