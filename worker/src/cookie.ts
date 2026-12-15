/** Same cookie the staging passphrase gate sets. Capture does not keep a second token. */
export const GATE_COOKIE = 'rally-gate'
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000

export async function signGate(secret: string, exp: number, epoch: number): Promise<string> {
  const body = `${exp}.${epoch}`
  const mac = await hmac(secret, body)
  return `${btoa(body).replace(/=+$/, '')}.${mac}`
}

export async function verifyGate(secret: string, token: string): Promise<{ exp: number; epoch: number } | null> {
  const [encoded, mac] = token.split('.')
  if (!encoded || !mac) return null
  let body = ''
  try { body = atob(encoded) } catch { return null }
  const expected = await hmac(secret, body)
  if (expected !== mac) return null
  const [expRaw, epochRaw] = body.split('.')
  const exp = Number(expRaw)
  const epoch = Number(epochRaw)
  if (!Number.isFinite(exp) || !Number.isFinite(epoch)) return null
  return { exp, epoch }
}

export function readCookie(header: string, name: string): string {
  const parts = header.split(';').map((part) => part.trim())
  const found = parts.find((part) => part.startsWith(`${name}=`))
  return found ? decodeURIComponent(found.slice(name.length + 1)) : ''
}

export function sessionCookie(token: string, maxAgeSeconds = SESSION_MS / 1000): string {
  return `${GATE_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`
}

export function clearSessionCookie(): string {
  return `${GATE_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`
}

async function hmac(secret: string, value: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))
  return [...signed].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
