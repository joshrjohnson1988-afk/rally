/**
 * Non-secret staging deploy. Secrets stay in the Cloudflare dashboard or `wrangler secret put`.
 * Builds with VITE_BASE=/, scans dist/, deploys the staging worker, then a Pages preview.
 * This does not deploy production and does not change GitHub Pages.
 */
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const config = JSON.parse(readFileSync(new URL('../cloudflare/staging.json', import.meta.url), 'utf8'))
if (config.workerEnv !== 'staging' || config.pagesBranch === 'main') {
  console.error('Refusing to deploy. cloudflare/staging.json must target the staging worker and a non-main Pages branch.')
  process.exit(1)
}

const build = spawnSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_BASE: '/' },
})
if (build.status) process.exit(build.status ?? 1)

const scan = spawnSync('node', ['scripts/scan-dist.mjs'], { stdio: 'inherit' })
if (scan.status) process.exit(scan.status ?? 1)

const worker = spawnSync('npx', ['wrangler', 'deploy', '--env', config.workerEnv], { cwd: config.workerConfig, stdio: 'inherit' })
if (worker.status) process.exit(worker.status ?? 1)

const pages = spawnSync('npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name', config.pagesProject, '--branch', config.pagesBranch], { stdio: 'inherit' })
if (pages.status) process.exit(pages.status ?? 1)

console.log(`Staging worker "${config.workerEnv}" and Pages project "${config.pagesProject}" branch "${config.pagesBranch}" requested. Production worker "${config.productionWorker}" was not deployed.`)
