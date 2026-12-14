/**
 * Compare photos plus ground-truth JSON with the staging capture endpoint.
 *
 *   EVAL_DIR=./eval-photos STAGING_URL=https://rally-staging.joshrjohnson.workers.dev CAPTURE_TOKEN=... npm run eval:capture
 *
 * CAPTURE_TOKEN is a household session token from the environment. It is not stored in the repo.
 * Each stem needs a photo (.jpg, .png, or .webp) and a JSON file:
 *   { "mealKcal": 455, "mealProtein": 43, "items": [{ "name": "Greek yogurt", "quantity": 1.5, "kcal": 201, "protein": 35 }] }
 *
 * The endpoint returns recognition only. This script fills calories in code, then applies the
 * ground-truth quantities as the clarification pass. It does not promise a photo will match a scale.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { applyPortion, mealKcal, mealProtein, resolveCaptureItem } from '../src/nutrition/engine.ts'
import type { CaptureItem } from '../src/capture/protocol.ts'

const dir = process.env.EVAL_DIR
const origin = (process.env.STAGING_URL || 'https://rally-staging.joshrjohnson.workers.dev').replace(/\/$/, '')
const token = process.env.CAPTURE_TOKEN
if (!dir) {
  console.error('Set EVAL_DIR to a folder of photos and ground-truth JSON.')
  process.exit(1)
}
if (!token) {
  console.error('Set CAPTURE_TOKEN to a household session token. Do not put it in the repo.')
  process.exit(1)
}

interface TruthItem { name: string; quantity?: number; kcal?: number; protein?: number }
interface Truth { date?: string; mealKcal?: number; mealProtein?: number; items?: TruthItem[] }

const photos = readdirSync(dir).filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
const rows = []
for (const photo of photos) {
  const stem = photo.slice(0, photo.length - extname(photo).length)
  let truth: Truth
  try { truth = JSON.parse(readFileSync(join(dir, `${stem}.json`), 'utf8')) as Truth } catch {
    console.error(`Missing ground truth for ${photo}`)
    continue
  }
  const bytes = readFileSync(join(dir, photo))
  const mime = photo.endsWith('.png') ? 'image/png' : photo.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
  const response = await fetch(`${origin}/v1/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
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
    photoKcalError: mealKcal(photoOnly) - Number(truth.mealKcal || 0),
    clarifiedKcalError: mealKcal(clarified) - Number(truth.mealKcal || 0),
    photoProteinError: Math.round((mealProtein(photoOnly) - Number(truth.mealProtein || 0)) * 10) / 10,
    clarifiedProteinError: Math.round((mealProtein(clarified) - Number(truth.mealProtein || 0)) * 10) / 10,
    dbCoveragePct: recognized.length ? Math.round((covered / recognized.length) * 100) : 0,
    aiUsd: body.usage?.estimatedUsd ?? null,
  })
}

console.log(JSON.stringify({ count: rows.length, rows }, null, 2))
