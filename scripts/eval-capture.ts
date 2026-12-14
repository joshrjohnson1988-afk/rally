/**
 * Compare photos plus ground-truth JSON with the staging capture endpoint.
 *
 *   npm run eval:capture
 *   EVAL_DIR=tests/eval STAGING_URL=https://rally-staging.joshrjohnson.workers.dev CAPTURE_PASSPHRASE=... npm run eval:capture
 *
 * The household session is the HttpOnly rally-gate cookie. Set CAPTURE_PASSPHRASE or
 * CAPTURE_COOKIE in the environment. Do not put either value in the repo, and do not
 * mint a JavaScript-readable token. A CI job can pass the passphrase as a secret; this
 * script is not part of the user session and does not change it.
 *
 * Each stem needs a photo (.jpg, .png, or .webp) and a JSON file cited in sources:
 *   { "mealKcal": 310, "mealProtein": 12.6, "source": "USDA FDC 169770", "items": [{ "name": "macaroni and cheese", "quantity": 1, "kcal": 310 }] }
 *
 * The endpoint returns recognition only. This script fills calories in code, then applies the
 * ground-truth quantities as the clarification pass. It does not promise a photo will match a scale.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPortion, mealKcal, mealProtein, resolveCaptureItem } from '../src/nutrition/engine.ts'
import type { CaptureItem } from '../src/capture/protocol.ts'

const dir = process.env.EVAL_DIR || join(dirname(fileURLToPath(import.meta.url)), '../tests/eval')
const origin = (process.env.STAGING_URL || 'https://rally-staging.joshrjohnson.workers.dev').replace(/\/$/, '')

interface TruthItem { name: string; quantity?: number; kcal?: number; protein?: number }
interface Truth { date?: string; mealKcal?: number; mealProtein?: number; source?: string; items?: TruthItem[] }

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].map((value) => Math.abs(value)).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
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

if (!existsSync(dir)) {
  console.log(JSON.stringify({ count: 0, medianCalorieError: { raw: null, clarified: null }, rows: [], note: `${dir} does not exist. No ground truth was invented.` }, null, 2))
  process.exit(0)
}

const photos = readdirSync(dir).filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
if (!photos.length) {
  console.log(JSON.stringify({ count: 0, medianCalorieError: { raw: null, clarified: null }, rows: [], note: 'No licensed photos with cited ground truth are in tests/eval yet.' }, null, 2))
  process.exit(0)
}

const cookie = await sessionCookie()
const rows = []
for (const photo of photos) {
  const stem = photo.slice(0, photo.length - extname(photo).length)
  let truth: Truth
  try { truth = JSON.parse(readFileSync(join(dir, `${stem}.json`), 'utf8')) as Truth } catch {
    console.error(`Missing ground truth for ${photo}`)
    continue
  }
  if (truth.mealKcal == null || !truth.source) {
    console.error(`Skipping ${photo}: ground truth needs mealKcal and a source citation.`)
    continue
  }
  const bytes = readFileSync(join(dir, photo))
  const mime = photo.endsWith('.png') ? 'image/png' : photo.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
  const response = await fetch(`${origin}/v1/analyze`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ imageBase64: bytes.toString('base64'), mime, channel: 'photo', today: truth.date || new Date().toISOString().slice(0, 10) }),
  })
  const body = await response.json() as { error?: string; result?: { items?: CaptureItem[] }; usage?: { estimatedUsd?: number } }
  if (!response.ok) {
    rows.push({ photo, error: body.error || response.status })
    continue
  }
  const recognized = (body.result?.items ?? []).filter((item) => item.recordType === 'food')
  const photoOnly = recognized.map((item) => resolveCaptureItem(item))
  const clarified = photoOnly.map((item) => {
    const known = (truth.items ?? []).find((row) => item.name.toLowerCase().includes(row.name.toLowerCase()) || row.name.toLowerCase().includes(item.name.toLowerCase()))
    return known?.quantity != null ? applyPortion(item, known.quantity) : item
  })
  const covered = photoOnly.filter((item) => item.nutritionSource && item.nutritionSource !== 'estimate').length
  rows.push({
    photo,
    source: truth.source,
    photoKcalError: mealKcal(photoOnly) - Number(truth.mealKcal),
    clarifiedKcalError: mealKcal(clarified) - Number(truth.mealKcal),
    photoProteinError: Math.round((mealProtein(photoOnly) - Number(truth.mealProtein || 0)) * 10) / 10,
    clarifiedProteinError: Math.round((mealProtein(clarified) - Number(truth.mealProtein || 0)) * 10) / 10,
    dbCoveragePct: recognized.length ? Math.round((covered / recognized.length) * 100) : 0,
    aiUsd: body.usage?.estimatedUsd ?? null,
  })
}

const scored = rows.filter((row) => 'photoKcalError' in row) as { photoKcalError: number; clarifiedKcalError: number }[]
console.log(JSON.stringify({
  count: scored.length,
  medianCalorieError: {
    raw: median(scored.map((row) => row.photoKcalError)),
    clarified: median(scored.map((row) => row.clarifiedKcalError)),
  },
  rows,
}, null, 2))
