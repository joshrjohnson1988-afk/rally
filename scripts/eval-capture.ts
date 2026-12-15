/**
 * Compare Nutrition5k overhead photos with the staging capture endpoint.
 *
 *   CAPTURE_PASSPHRASE=... npm run eval:capture
 *   EVAL_OFFSET=0 EVAL_LIMIT=18 CAPTURE_PASSPHRASE=... npm run eval:capture
 *
 * The household session is the HttpOnly rally-gate cookie. Set CAPTURE_PASSPHRASE or
 * CAPTURE_COOKIE in the environment. Do not put either value in the repo.
 * The worker allows 30 captures an hour. Use EVAL_OFFSET and EVAL_LIMIT for a second batch.
 *
 * Each dish_*.png has a dish_*.json from Nutrition5k. Raw calories come from the photo.
 * tests/eval is the tuning set. tests/eval/holdout is a separate slice: EVAL_DIR=tests/eval/holdout.
 * Clarification rebuilds the plate from the weighed ingredient list and does not call the model again.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mealKcal, mealProtein, resolveCaptureItem, separateVisibleFoods } from '../src/nutrition/engine.ts'
import { clarifyFromIngredients, errorStats, percentError } from '../src/nutrition/eval.ts'
import type { CaptureItem } from '../src/capture/protocol.ts'

const root = dirname(fileURLToPath(import.meta.url))
const dir = process.env.EVAL_DIR || join(root, '../tests/eval')
const origin = (process.env.STAGING_URL || 'https://rally-staging.joshrjohnson.workers.dev').replace(/\/$/, '')
const offset = Number(process.env.EVAL_OFFSET || 0)
const gapMs = Number(process.env.EVAL_GAP_MS || 2000)
const resultsPath = process.env.EVAL_RESULTS || join(dir, 'results.json')

interface TruthItem { name: string; grams?: number; quantity?: number; kcal?: number; protein?: number }
interface Truth { date?: string; mealKcal?: number; mealProtein?: number; source?: string; items?: TruthItem[] }
interface PredictedItem { name: string; quantity?: number; unit?: string; calories?: number; protein?: number }
interface Prediction { kcal: number; protein: number; items: PredictedItem[] }
interface Row {
  photo: string
  source?: string
  error?: string
  truthKcal?: number
  truthProtein?: number
  predicted?: Prediction
  clarified?: Prediction
  photoKcalError?: number
  clarifiedKcalError?: number
  photoProteinError?: number
  clarifiedProteinError?: number
  unmatchedIngredients?: number
  matchedKcalError?: number
  matchedProteinError?: number
  dbCoveragePct?: number
  aiUsd?: number | null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function sessionCookie(): Promise<string> {
  if (process.env.CAPTURE_COOKIE) return process.env.CAPTURE_COOKIE
  const passphrase = process.env.CAPTURE_PASSPHRASE
  if (!passphrase) {
    console.error('Set CAPTURE_PASSPHRASE or CAPTURE_COOKIE. Do not put the secret in the repo.')
    process.exit(1)
  }
  const response = await fetch(`${origin}/v1/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  })
  const setCookie = response.headers.get('set-cookie') ?? ''
  const match = /rally-gate=([^;]+)/.exec(setCookie)
  if (!response.ok || !match) {
    console.error('The staging session cookie was not issued.')
    process.exit(1)
  }
  return `rally-gate=${match[1]}`
}

function report(rows: Row[], stopped?: string) {
  const scored = rows.filter((row) => row.photoKcalError != null)
  const summary = {
    count: scored.length,
    attempted: rows.length,
    stopped: stopped ?? null,
    calorieError: {
      raw: errorStats(scored.map((row) => row.photoKcalError ?? 0)),
      clarified: errorStats(scored.map((row) => row.clarifiedKcalError ?? 0)),
    },
    caloriePercentError: {
      raw: percentError(scored.map((row) => row.photoKcalError ?? 0), scored.map((row) => row.truthKcal ?? 0)),
      clarified: percentError(scored.map((row) => row.clarifiedKcalError ?? 0), scored.map((row) => row.truthKcal ?? 0)),
    },
    within20Percent: {
      raw: scored.filter((row) => row.truthKcal && Math.abs(row.photoKcalError ?? 0) / row.truthKcal <= 0.2).length,
      clarified: scored.filter((row) => row.truthKcal && Math.abs(row.clarifiedKcalError ?? 0) / row.truthKcal <= 0.2).length,
    },
    proteinError: {
      raw: errorStats(scored.map((row) => row.photoProteinError ?? 0)),
      clarified: errorStats(scored.map((row) => row.clarifiedProteinError ?? 0)),
    },
    matchedIngredientError: {
      calorie: errorStats(scored.map((row) => row.matchedKcalError ?? 0)),
      protein: errorStats(scored.map((row) => row.matchedProteinError ?? 0)),
    },
    rows,
  }
  writeFileSync(resultsPath, JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify(summary, null, 2))
}

if (!existsSync(dir)) {
  console.log(JSON.stringify({ count: 0, note: `${dir} does not exist.` }))
  process.exit(0)
}

const photos = readdirSync(dir).filter((name) => /\.(jpe?g|png|webp)$/i.test(name)).sort()
const limit = process.env.EVAL_LIMIT ? Number(process.env.EVAL_LIMIT) : photos.length
const selected = photos.slice(offset, offset + limit)
if (!selected.length) {
  console.log(JSON.stringify({ count: 0, note: 'No photos in this batch.' }))
  process.exit(0)
}

const previous: Row[] = existsSync(resultsPath) ? (JSON.parse(readFileSync(resultsPath, 'utf8')) as { rows?: Row[] }).rows ?? [] : []
const byPhoto = new Map(previous.filter((row) => row.photoKcalError != null).map((row) => [row.photo, row]))

const cookie = await sessionCookie()
let stopped: string | undefined
for (const photo of selected) {
  const stem = photo.slice(0, photo.length - extname(photo).length)
  let truth: Truth
  try { truth = JSON.parse(readFileSync(join(dir, `${stem}.json`), 'utf8')) as Truth } catch {
    byPhoto.set(photo, { photo, error: 'missing ground truth' })
    continue
  }
  if (truth.mealKcal == null || !truth.source) {
    byPhoto.set(photo, { photo, error: 'ground truth needs mealKcal and a source citation' })
    continue
  }
  const bytes = readFileSync(join(dir, photo))
  const mime = photo.endsWith('.png') ? 'image/png' : photo.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
  const response = await fetch(`${origin}/v1/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ imageBase64: bytes.toString('base64'), mime, channel: 'photo', today: truth.date || new Date().toISOString().slice(0, 10) }),
  })
  const body = await response.json() as { error?: string; result?: { items?: CaptureItem[] }; usage?: { estimatedUsd?: number } }
  if (!response.ok) {
    const error = body.error || String(response.status)
    byPhoto.set(photo, { photo, error })
    if (/this hour|too many/i.test(error) || response.status === 429) {
      stopped = error
      break
    }
    continue
  }
  const recognized = (body.result?.items ?? []).filter((item) => item.recordType === 'food' || item.recordType === 'drink')
  const photoOnly = recognized.flatMap((item) => separateVisibleFoods(item)).map((item) => resolveCaptureItem(item))
  const clarified = clarifyFromIngredients(truth.items ?? [])
  const covered = photoOnly.filter((item) => item.nutritionSource && item.nutritionSource !== 'estimate').length
  const predicted = (items: CaptureItem[]): Prediction => ({
    kcal: mealKcal(items),
    protein: mealProtein(items),
    items: items.map((item) => ({ name: item.name, quantity: item.quantity, unit: item.unit, calories: item.calories, protein: item.protein })),
  })
  const photoPrediction = predicted(photoOnly)
  const clarifiedPrediction = predicted(clarified.items)
  byPhoto.set(photo, {
    photo,
    source: truth.source,
    truthKcal: Number(truth.mealKcal),
    truthProtein: Number(truth.mealProtein || 0),
    predicted: photoPrediction,
    clarified: clarifiedPrediction,
    photoKcalError: photoPrediction.kcal - Number(truth.mealKcal),
    clarifiedKcalError: clarifiedPrediction.kcal - Number(truth.mealKcal),
    photoProteinError: Math.round((photoPrediction.protein - Number(truth.mealProtein || 0)) * 10) / 10,
    clarifiedProteinError: Math.round((clarifiedPrediction.protein - Number(truth.mealProtein || 0)) * 10) / 10,
    unmatchedIngredients: clarified.unmatched,
    matchedKcalError: clarified.matchedKcalError,
    matchedProteinError: clarified.matchedProteinError,
    dbCoveragePct: recognized.length ? Math.round((covered / recognized.length) * 100) : 0,
    aiUsd: body.usage?.estimatedUsd ?? null,
  })
  if (gapMs > 0) await sleep(gapMs)
}

report([...byPhoto.values()].sort((a, b) => a.photo.localeCompare(b.photo)), stopped)
if (stopped) process.exit(75)
