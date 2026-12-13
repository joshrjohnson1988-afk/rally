import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'

const COMPRESSED_PREFIX = 'z.'
/** Uncompressed links longer than this are deflated. Messaging apps start to choke near 2,000 characters. */
const COMPRESS_AFTER = 1500

export function encodePayload(value: unknown): string {
  const json = JSON.stringify(value)
  const raw = bytesToBase64Url(strToU8(json))
  if (raw.length <= COMPRESS_AFTER) return raw
  const compressed = COMPRESSED_PREFIX + bytesToBase64Url(deflateSync(strToU8(json), { level: 9 }))
  return compressed.length < raw.length ? compressed : raw
}

export function decodePayload(payload: string): string {
  const trimmed = decodeURIComponent(payload.trim())
  if (trimmed.startsWith('{')) return trimmed
  const compressed = trimmed.startsWith(COMPRESSED_PREFIX)
  const body = compressed ? trimmed.slice(COMPRESSED_PREFIX.length) : trimmed
  const bytes = base64UrlToBytes(body)
  const inflated = compressed ? inflateSync(bytes) : bytes
  return strFromU8(inflated)
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
}

function base64UrlToBytes(payload: string): Uint8Array {
  const pad = payload.length % 4 === 0 ? '' : '='.repeat(4 - (payload.length % 4))
  const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/') + pad)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}
