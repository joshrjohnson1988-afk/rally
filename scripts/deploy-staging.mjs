/**
 * Non-secret staging deploy. Secrets stay in the Cloudflare dashboard or `wrangler secret put`.
 * Builds with VITE_BASE=/, scans dist/, and deploys one worker: rally-staging.
 * That worker gates the shell, handles /v1, and serves the static assets.
 * This does not deploy production and does not use Pages.
 */
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const config = JSON.parse(readFileSync(new URL('../cloudflare/staging.json', import.meta.url), 'utf8'))
const site = readFileSync(new URL(`../${config.siteConfig}`, import.meta.url), 'utf8')
if (config.siteWorker !== 'rally-staging' || config.siteWorker === config.productionWorker) {
  console.error('Refusing to deploy. Staging must publish the rally-staging worker, not production.')
  process.exit(1)
}
const required = [
  'name = "rally-staging"',
  '[assets]',
  'APP_GATE = "1"',
  'run_worker_first = true',
  'worker/src/staging-entry.ts',
  'new_sqlite_classes = ["HouseholdBudget"]',
  'binding = "ASSETS"',
]
for (const line of required) {
  if (!site.includes(line)) {
    console.error(`Refusing to deploy. The staging config is missing ${line}.`)
    process.exit(1)
  }
}
if (site.includes('rally-capture-staging')) {
  console.error('Refusing to deploy. Staging is one worker, rally-staging.')
  process.exit(1)
}

const build = spawnSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_BASE: '/', VITE_CAPTURE_URL: config.allowedOrigin },
})
if (build.status) process.exit(build.status ?? 1)

const scan = spawnSync('node', ['scripts/scan-dist.mjs'], { stdio: 'inherit' })
if (scan.status) process.exit(scan.status ?? 1)

if (existsSync(new URL('../dist/_redirects', import.meta.url))) {
  console.error('Refusing to deploy. dist/_redirects makes Workers assets reject the upload (error 100324).')
  process.exit(1)
}

const assets = spawnSync('npx', ['wrangler', 'deploy', '--config', config.siteConfig], { stdio: 'inherit' })
if (assets.status) process.exit(assets.status ?? 1)

console.log(`Staging worker "${config.siteWorker}" requested. Production worker "${config.productionWorker}" was not deployed.`)
