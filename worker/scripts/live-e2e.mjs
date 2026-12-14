/**
 * Live Gemini checks. Run from the repo root: npm run e2e:live
 * Requires GEMINI_API_KEY in the environment. The key is written to gitignored
 * worker/.dev.vars for wrangler and is never printed.
 */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDuplicateImage } from '../../src/capture/duplicate.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const workerDir = resolve(root, 'worker')
const fixtures = resolve(root, 'fixtures/capture')
const devVars = resolve(workerDir, '.dev.vars')
const backup = resolve(workerDir, '.dev.vars.e2e-backup')
const base = 'http://127.0.0.1:8787'
const passphrase = 'local-e2e-pass'
const key = process.env.GEMINI_API_KEY || ''

if (!key) {
  console.error('GEMINI_API_KEY is not set. Export it in this shell, then run npm run e2e:live. Do not commit it.')
  process.exit(2)
}

const results = []
let child = null
let restored = false

function scrub(text) {
  return String(text).split(key).join('[redacted]').replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
}

function restoreVars() {
  if (restored) return
  restored = true
  if (existsSync(backup)) renameSync(backup, devVars)
  else if (existsSync(devVars)) unlinkSync(devVars)
}

function stopWorker() {
  if (!child?.pid) return
  try { process.kill(-child.pid, 'SIGTERM') } catch { child.kill('SIGTERM') }
  child = null
}

function shutdown() {
  stopWorker()
  restoreVars()
}

process.on('exit', shutdown)
process.on('SIGINT', () => { shutdown(); process.exit(1) })
process.on('SIGTERM', () => { shutdown(); process.exit(1) })

function writeDevVars() {
  if (existsSync(devVars)) renameSync(devVars, backup)
  const body = [
    `GEMINI_API_KEY=${key}`,
    'TOKEN_SECRET=local-e2e-token-secret',
    `ACCESS_PASSPHRASE=${passphrase}`,
    'E2E_SPEND_SEED=1',
    'GEMINI_MODEL=gemini-3.5-flash-lite',
    '',
  ].join('\n')
  writeFileSync(devVars, body, { mode: 0o600 })
}

async function waitForWorker() {
  const started = Date.now()
  while (Date.now() - started < 45000) {
    try {
      const response = await fetch(`${base}/v1/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ passphrase }),
      })
      if (response.status === 200 || response.status === 401) return
    } catch { /* still booting */ }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  throw new Error('wrangler dev did not answer on 127.0.0.1:8787')
}

async function startWorker() {
  writeDevVars()
  const already = await fetch(`${base}/v1/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  }).then((response) => response.status).catch(() => 0)
  if (already === 200) {
    console.log('Using the wrangler dev already on 127.0.0.1:8787')
    return
  }
  if (already === 401) throw new Error('Port 8787 is serving a different passphrase. Stop that wrangler dev and rerun.')
  if (!existsSync(resolve(workerDir, 'node_modules/wrangler'))) {
    throw new Error('Install the worker first: cd worker && npm install')
  }
  child = spawn('npx', ['wrangler', 'dev', '--port', '8787', '--ip', '127.0.0.1'], {
    cwd: workerDir,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  const onData = (chunk) => { log = scrub(log + chunk.toString()).slice(-4000) }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)
  try {
    await waitForWorker()
  } catch (error) {
    console.error(scrub(log))
    throw error
  }
}

async function session() {
  const response = await fetch(`${base}/v1/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  })
  const body = await response.json()
  if (!response.ok || !body.token) throw new Error(body.error || 'session failed')
  return body.token
}

function localToday() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

async function analyze(token, payload) {
  const response = await fetch(`${base}/v1/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...payload, today: localToday() }),
  })
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body }
}

function imagePayload(name) {
  const bytes = readFileSync(resolve(fixtures, name))
  const mime = name.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return { bytes, body: { imageBase64: bytes.toString('base64'), mime } }
}

function record(name, status, detail, usage) {
  results.push({ name, status, detail, usage })
  const cost = usage ? `$${usage.estimatedUsd.toFixed(4)} in ${usage.inputTokens} out ${usage.outputTokens}` : 'no usage'
  console.log(`${status.toUpperCase()} ${name} — ${detail} — ${cost}`)
}

function usageOf(body) {
  return body.usage && typeof body.usage.estimatedUsd === 'number' ? body.usage : null
}

function failDetail(body) {
  return body.error || 'no error message'
}

function requireNumber(item, key, low, high) {
  const value = item?.[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${key} missing`
  if (value < low || value > high) return `${key} ${value} is outside ${low}–${high}`
  return null
}

function requireMacros(item) {
  for (const key of ['protein', 'carbs', 'fat']) {
    if (typeof item?.[key] !== 'number' || !Number.isFinite(item[key])) return `${key} missing`
  }
  return null
}

let token = ''
try {
  await startWorker()
  token = await session()

  const food = imagePayload('food-plate.jpg')
  const foodHash = createHash('sha256').update(food.bytes).digest('hex')
  const plant = imagePayload('unsupported-plant.jpg')
  const cases = [
    ['food-photo', food.body, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'food')
      if (!item) return 'expected a food item'
      if (item.basis !== 'estimate') return 'photo food must be marked estimate'
      if (typeof item.calories !== 'number') return 'expected calories'
      return requireMacros(item)
    }],
    ['nutrition-label', imagePayload('nutrition-label.png').body, (body) => {
      const item = body.result?.items?.find((entry) => typeof entry.calories === 'number')
      if (!item) return 'expected extracted calories'
      if (item.basis !== 'extracted') return 'a printed label must be extracted, not estimated'
      if (item.calories < 150 || item.calories > 220) return `calories ${item.calories} are not the printed 180`
      return null
    }],
    ['apple-fitness', imagePayload('apple-fitness.png').body, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'steps')
      if (!item) return 'expected a steps record'
      if (item.stepsAreDailyTotal !== true) return 'daily step total must set stepsAreDailyTotal'
      return requireNumber(item, 'steps', 8000, 9000)
    }],
    ['smart-scale', imagePayload('smart-scale.png').body, (body) => {
      const item = body.result?.items?.find((entry) => entry.weightLb != null || entry.weightKg != null)
      if (!item) return 'expected a weight'
      const pounds = item.weightLb ?? (item.weightKg ?? 0) * 2.2046
      if (pounds < 155 || pounds > 165) return `weight ${pounds} is not 160 lb`
      if (item.basis !== 'extracted') return 'a scale reading must be extracted'
      return null
    }],
    ['workout-screenshot', imagePayload('workout.png').body, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'workout')
      if (!item) return 'expected a workout'
      return requireNumber(item, 'minutes', 25, 35)
    }],
    ['nl-eggs', { text: 'I ate three scrambled eggs and two pieces of bacon' }, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'food')
      if (!item) return 'expected a food item'
      if (!/egg/i.test(item.name)) return `name was ${item.name}`
      return requireMacros(item)
    }],
    ['nl-coke-zero', { text: 'I drank a 16-ounce Coke Zero' }, (body) => {
      const item = body.result?.items?.find((entry) => entry.drinkKind === 'soda-zero' || /zero/i.test(entry.name))
      if (!item || item.recordType !== 'drink') return 'expected a zero-sugar soda drink'
      if (item.drinkKind !== 'soda-zero') return `drinkKind was ${item.drinkKind}`
      return null
    }],
    ['nl-walk', { text: 'I walked for 30 minutes' }, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'workout')
      if (!item) return 'expected a workout'
      return requireNumber(item, 'minutes', 20, 40)
    }],
    ['nl-weight', { text: 'My weight this morning was 211.4 pounds' }, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'weight')
      if (!item) return 'expected a weight'
      return requireNumber(item, 'weightLb', 210, 213)
    }],
    ['multi-record', { text: 'I ate three scrambled eggs and then walked for 30 minutes' }, (body) => {
      const items = body.result?.items ?? []
      if (items.length < 2) return 'expected at least two records'
      const meal = items.find((entry) => entry.recordType === 'food')
      const walk = items.find((entry) => entry.recordType === 'workout')
      if (!meal) return 'expected a food item'
      if (!walk) return 'expected a workout'
      return requireMacros(meal) || requireNumber(walk, 'minutes', 20, 40)
    }],
    ['unsupported-image', plant.body, (body) => {
      const kind = body.result?.kind
      const confidentFood = kind !== 'unknown' && !body.result?.question && (body.result?.confidence ?? 1) >= 0.45 && (body.result?.items?.length ?? 0) > 0
      if (confidentFood) return `invented a ${kind} result`
      return null
    }],
  ]

  for (const [name, payload, check] of cases) {
    const { status, body } = await analyze(token, payload)
    const usage = usageOf(body)
    if (status !== 200) record(name, 'fail', `${status} ${failDetail(body)}`, usage)
    else {
      const problem = check(body)
      record(name, problem ? 'fail' : 'pass', problem || body.result.kind, usage)
    }
  }

  const again = imagePayload('food-plate.jpg')
  const againHash = createHash('sha256').update(again.bytes).digest('hex')
  const seen = [foodHash]
  const duplicateHit = isDuplicateImage(againHash, seen) && !isDuplicateImage(foodHash, [])
  if (!duplicateHit) record('duplicate', 'fail', 'duplicate detection did not flag the repeated image', null)
  else record('duplicate', 'pass', `detected sha256 ${foodHash.slice(0, 12)}`, null)

  const seeded = await fetch(`${base}/v1/test/seed-spend`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ spentUsd: 10 }),
  })
  const capped = await analyze(token, { text: 'I walked for 30 minutes' })
  if (!seeded.ok) record('spend-cap', 'fail', `seed ${seeded.status}`, null)
  else if (capped.status !== 429) record('spend-cap', 'fail', `expected 429, got ${capped.status}`, usageOf(capped.body))
  else record('spend-cap', 'pass', capped.body.error || 'capped', null)
  await fetch(`${base}/v1/test/seed-spend`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ spentUsd: 0 }),
  })
} catch (error) {
  console.error(scrub(error instanceof Error ? error.message : error))
  process.exitCode = 1
} finally {
  if (token) {
    await fetch(`${base}/v1/test/seed-spend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ spentUsd: 0 }),
    }).catch(() => undefined)
  }
  shutdown()
}

const spent = results.reduce((sum, item) => sum + (item.usage?.estimatedUsd ?? 0), 0)
const failed = results.filter((item) => item.status === 'fail')
console.log(`TOTAL estimated $${spent.toFixed(4)} across ${results.length} cases, ${failed.length} failed`)
if (failed.length || results.length === 0) process.exitCode = 1
