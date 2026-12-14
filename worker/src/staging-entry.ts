import captureWorker from './index.ts'
import type { Env } from './index.ts'
import { HouseholdBudget } from './budget.ts'
import { handleAppGate } from './gate.ts'

export { HouseholdBudget }

export interface StagingEnv extends Env {
  APP_GATE?: string
  ASSETS?: { fetch(input: Request): Promise<Response> }
}

const NO_CACHE = new Set(['/sw.js', '/registerSW.js', '/index.html', '/', '/version.json'])

function noCache(response: Response): Response {
  const headers = new Headers(response.headers)
  headers.set('cache-control', 'no-cache')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

/** Gate, then /v1 on the capture handler, then static assets. One worker. */
export async function routeStaging(request: Request, env: StagingEnv): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname === '/version' && request.method === 'GET') return versionResponse(request, env)
  const gated = await handleAppGate(request, env)
  if (gated) return gated
  if (url.pathname.startsWith('/v1')) return captureWorker.fetch(request, env)
  if (!env.ASSETS) return new Response('Not found', { status: 404 })
  const asset = await env.ASSETS.fetch(request)
  return NO_CACHE.has(url.pathname) ? noCache(asset) : asset
}

async function versionResponse(request: Request, env: StagingEnv): Promise<Response> {
  let sha = 'dev'
  if (env.ASSETS) {
    const asset = await env.ASSETS.fetch(new Request(new URL('/version.json', request.url)))
    if (asset.ok) {
      const body = await asset.json().catch(() => null) as { sha?: string } | null
      if (body?.sha) sha = body.sha
    }
  }
  return new Response(JSON.stringify({ sha }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-cache' },
  })
}

export default {
  async fetch(request: Request, env: StagingEnv): Promise<Response> {
    return routeStaging(request, env)
  },
}
