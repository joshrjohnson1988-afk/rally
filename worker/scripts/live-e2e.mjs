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

process.on('exit', restoreVars)
process.on('SIGINT', () => { restoreVars(); process.exit(1) })

function writeDevVars() {
  if (existsSync(devVars)) renameSync(devVars, backup)
  const body = [
    `GEMINI_API_KEY=${key}`,
    'TOKEN_SECRET=local-e2e-token-secret',
    `ACCESS_PASSPHRASE=${passphrase}`,
    'E2E_SPEND_SEED=1',
    'GEMINI_MODEL=gemini-2.5-flash',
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

async function analyze(token, payload) {
  const response = await fetch(`${base}/v1/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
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

try {
  await startWorker()
  const token = await session()

  const food = imagePayload('food-plate.jpg')
  const foodHash = createHash('sha256').update(food.bytes).digest('hex')
  const plant = imagePayload('unsupported-plant.jpg')
  const cases = [
    ['food-photo', food.body, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'food')
      if (!item) return 'expected a food item'
      if (item.basis !== 'estimate') return 'photo food must be marked estimate'
      if (typeof item.calories !== 'number') return 'expected calories'
      return null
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
      if (item.steps < 8000 || item.steps > 9000) return `steps ${item.steps} are not 8420`
      return null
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
      if (item.minutes < 25 || item.minutes > 35) return `minutes ${item.minutes} are not 30`
      return null
    }],
    ['nl-eggs', { text: 'I ate three scrambled eggs and two pieces of bacon' }, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'food')
      if (!item) return 'expected a food item'
      if (!/egg/i.test(item.name)) return `name was ${item.name}`
      return null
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
      if (item.minutes < 20 || item.minutes > 40) return `minutes ${item.minutes}`
      return null
    }],
    ['nl-weight', { text: 'My weight this morning was 211.4 pounds' }, (body) => {
      const item = body.result?.items?.find((entry) => entry.recordType === 'weight')
      if (!item) return 'expected a weight'
      if (item.weightLb < 210 || item.weightLb > 213) return `weightLb ${item.weightLb}`
      return null
    }],
    ['multi-record', { text: 'I ate three scrambled eggs and then walked for 30 minutes' }, (body) => {
      if ((body.result?.items?.length ?? 0) < 2) return 'expected at least two records'
      return null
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
  const duplicate = await analyze(token, again.body)
  const duplicateUsage = usageOf(duplicate.body)
  if (foodHash !== againHash) record('duplicate', 'fail', 'image hash changed between reads', duplicateUsage)
  else if (duplicate.status !== 200) record('duplicate', 'fail', `${duplicate.status} ${failDetail(duplicate.body)}`, duplicateUsage)
  else record('duplicate', 'pass', `same sha256 ${foodHash.slice(0, 12)}`, duplicateUsage)

  const seeded = await fetch(`${base}/v1/test/seed-spend`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ spentUsd: 10 }),
  })
  const capped = await analyze(token, { text: 'I walked for 30 minutes' })
  if (!seeded.ok) record('spend-cap', 'fail', `seed ${seeded.status}`, null)
  else if (capped.status !== 429) record('spend-cap', 'fail', `expected 429, got ${capped.status}`, usageOf(capped.body))
  else record('spend-cap', 'pass', capped.body.error || 'capped', null)
} catch (error) {
  console.error(scrub(error instanceof Error ? error.message : error))
  process.exitCode = 1
} finally {
  if (child) child.kill('SIGTERM')
  restoreVars()
}

const spent = results.reduce((sum, item) => sum + (item.usage?.estimatedUsd ?? 0), 0)
const failed = results.filter((item) => item.status === 'fail')
console.log(`TOTAL estimated $${spent.toFixed(4)} across ${results.length} cases, ${failed.length} failed`)
if (failed.length || results.length === 0) process.exitCode = 1
