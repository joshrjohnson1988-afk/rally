import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('household budget durable object', () => {
  it('lets only the reservations that fit through when 20 requests race for $0.05', async () => {
    const root = new URL('../..', import.meta.url).pathname
    execSync('npx esbuild worker/src/budget-entry.ts --bundle --format=esm --outfile=/tmp/budget-worker.js', { cwd: root, stdio: 'ignore' })
    const contents = readFileSync('/tmp/budget-worker.js', 'utf8')
    const loaded = await import('../../worker/node_modules/miniflare/dist/src/index.js') as unknown as {
      Miniflare: new (options: Record<string, unknown>) => {
        dispatchFetch(url: string, init?: RequestInit): Promise<Response>
        dispose(): Promise<void>
      }
    }
    const mf = new loaded.Miniflare({
      enableDevRegistry: false,
      workers: [{
        config: {
          name: 'budget',
          compatibilityDate: '2026-12-01',
          manifest: {
            mainModule: 'index.js',
            modulesRoot: '/tmp',
            modules: { 'index.js': { type: 'esm', contents } },
          },
          exports: { HouseholdBudget: { type: 'durable-object', storage: 'sqlite' } },
          env: { HOUSEHOLD: { type: 'durable-object', worker: 'budget', exportName: 'HouseholdBudget' } },
        },
      }],
    })
    try {
      const seeded = await mf.dispatchFetch('https://budget.test/', { method: 'POST', body: JSON.stringify({ op: 'seed', spentUsd: 9.95 }) })
      expect(seeded.status).toBe(200)
      const calls = Array.from({ length: 20 }, () => mf.dispatchFetch('https://budget.test/', {
        method: 'POST',
        body: JSON.stringify({ op: 'reserve', maxUsd: 0.05 }),
      }).then(async (response) => response.json() as Promise<{ ok: boolean }>))
      const results = await Promise.all(calls)
      expect(results.filter((item) => item.ok)).toHaveLength(1)
      expect(results.filter((item) => !item.ok)).toHaveLength(19)
    } finally {
      await mf.dispose()
    }
  }, 30000)
})
