import { todayIso } from '../domain/dates.ts'
import { bytesSha256, validateCapture } from './protocol.ts'
import type { CaptureResult } from './protocol.ts'

export const STAGING_CAPTURE_ORIGIN = 'https://rally-staging.joshrjohnson.workers.dev'

export function resolveCaptureUrl(saved: string | null, envUrl: string | undefined, pageOrigin: string): string {
  const chosen = saved || envUrl || (pageOrigin === STAGING_CAPTURE_ORIGIN ? STAGING_CAPTURE_ORIGIN : '')
  return chosen.replace(/\/$/, '')
}

export function captureUrl(): string {
  const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem('rally-capture-url')
  const pageOrigin = typeof location === 'undefined' ? '' : location.origin
  return resolveCaptureUrl(saved, import.meta.env.VITE_CAPTURE_URL, pageOrigin)
}

const READABLE_TOKEN = 'rally-capture-token'

/** Shown once on the capture or search screen. The passphrase is not stored. */
export const PASSPHRASE_PROMPT = 'Enter the household passphrase to continue.'

/** Drop a token left in JS storage by an older build. The session cookie is HttpOnly. */
function forgetReadableToken(): void {
  try {
    localStorage.removeItem(READABLE_TOKEN)
    sessionStorage.removeItem(READABLE_TOKEN)
  } catch {
    /* Private mode can block storage. The cookie is what signs the request. */
  }
}

function captureFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, credentials: 'include' })
}

export async function exchangePassphrase(passphrase: string): Promise<void> {
  const base = captureUrl()
  if (!base) throw new Error('Add the capture worker URL in Settings first.')
  const response = await captureFetch(`${base}/v1/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase }),
  })
  const body = await response.json().catch(() => ({})) as { error?: string }
  if (!response.ok) throw new Error(body.error || 'The passphrase was not accepted.')
  forgetReadableToken()
}

export interface UsageReport {
  estimate?: boolean
  spentUsd: number
  remainingUsd?: number
  capUsd: number
  captures?: number
  recent?: { at: string; usd: number; tokens?: number; category?: 'photo' | 'text' | 'voice' | 'barcode'; note?: string }[]
}

/** Sub-cent spend stays visible. $0.0092 is not rounded to $0.00. */
export function formatSpendUsd(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '$0.00'
  if (usd < 0.01) return `$${usd.toFixed(4)}`
  return `$${usd.toFixed(2)}`
}

export function averageCaptureCost(spentUsd: number, captures: number): number | null {
  if (!captures) return null
  return spentUsd / captures
}

export async function readUsage(): Promise<UsageReport | null> {
  const base = captureUrl()
  if (!base) return null
  const response = await captureFetch(`${base}/v1/usage`)
  if (response.status === 401) throw new Error(PASSPHRASE_PROMPT)
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error || 'Could not read usage.')
  }
  return response.json() as Promise<UsageReport>
}

export async function revokeSessions(): Promise<void> {
  const base = captureUrl()
  if (!base) return
  await captureFetch(`${base}/v1/revoke`, { method: 'POST' })
  forgetReadableToken()
}

export async function analyzeCapture(input: { text?: string; imageBase64?: string; mime?: string; channel?: 'photo' | 'text' | 'voice' | 'barcode' }): Promise<CaptureResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('AI Capture needs internet. Manual logging still works.')
  }
  const base = captureUrl()
  if (!base) throw new Error('Add the capture worker URL in Settings. Manual logging still works.')
  let response: Response
  try {
    response = await captureFetch(`${base}/v1/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, today: todayIso() }),
    })
  } catch {
    throw new Error('AI Capture needs internet. Manual logging still works.')
  }
  if (response.status === 401) {
    forgetReadableToken()
    throw new Error(PASSPHRASE_PROMPT)
  }
  const body = await response.json().catch(() => ({})) as { result?: unknown; error?: string }
  if (!response.ok) throw new Error(body.error || 'The capture service failed. Nothing was saved.')
  const validated = validateCapture(body.result)
  if (!validated.ok) throw new Error(validated.error)
  return validated.value
}

export async function transcribeAudio(audioBase64: string, mime: string): Promise<{ text: string; usage?: { estimatedUsd: number } }> {
  const base = captureUrl()
  if (!base) throw new Error('Add the capture worker URL in Settings. Manual logging still works.')
  const response = await captureFetch(`${base}/v1/transcribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ audioBase64, mime }),
  })
  if (response.status === 401) throw new Error(PASSPHRASE_PROMPT)
  const body = await response.json().catch(() => ({})) as { text?: string; error?: string; usage?: { estimatedUsd: number } }
  if (!response.ok || !body.text) throw new Error(body.error || 'Transcription failed. Type the note instead.')
  return { text: body.text, usage: body.usage }
}

export async function compressImage(file: Blob): Promise<{ base64: string; hash: string }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser could not read that image.')
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Could not compress that image.')), 'image/jpeg', 0.82)
  })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return { base64: btoa(binary), hash: await bytesSha256(bytes) }
}

export function consentKey(profileId: string): string {
  return `rally-capture-consent:${profileId}`
}
