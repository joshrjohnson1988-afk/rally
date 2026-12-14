/**
 * Non-secret staging deploy. Secrets stay in the Cloudflare dashboard or `wrangler secret put`.
 * Builds with VITE_BASE=/, scans dist/, deploys the staging capture worker, then the staging
 * site as Workers static assets. This does not deploy production and does not use Pages.
 */
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const config = JSON.parse(readFileSync(new URL('../cloudflare/staging.json', import.meta.url), 'utf8'))
const site = readFileSync(new URL(`../${config.siteConfig}`, import.meta.url), 'utf8')
if (config.workerEnv !== 'staging' || config.siteWorker !== 'rally-staging' || config.siteWorker === config.productionWorker) {
  console.error('Refusing to deploy. Staging must publish the rally-staging site worker, not production.')
  process.exit(1)
}
if (!site.includes('name = "rally-staging"') || !site.includes('[assets]')) {
  console.error('Refusing to deploy. The site config must be a Workers static-assets project named rally-staging.')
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

const assets = spawnSync('npx', ['wrangler', 'deploy', '--config', config.siteConfig], { stdio: 'inherit' })
if (assets.status) process.exit(assets.status ?? 1)

console.log(`Staging capture worker "${config.workerEnv}" and site worker "${config.siteWorker}" requested. Production worker "${config.productionWorker}" was not deployed.`)
