import { readFileSync } from 'node:fs'
import { deflateSync, strToU8 } from 'fflate'

const file = process.argv[2]
const origin = process.argv[3] ?? 'https://joshrjohnson1988-afk.github.io/rally/'
if (!file) {
  console.error('Usage: node scripts/encode-setup.mjs <setup.json> [origin]')
  process.exit(1)
}

const json = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))
const raw = base64url(strToU8(json))
const compressed = `z.${base64url(deflateSync(strToU8(json), { level: 9 }))}`
const payload = raw.length <= 1500 || compressed.length >= raw.length ? raw : compressed
const base = origin.endsWith('/') ? origin : `${origin}/`
console.log(`${base}#import=${payload}`)
console.log(`${base}?import=${payload}`)
console.log(`payload ${payload.length} chars (${payload.startsWith('z.') ? 'deflate' : 'plain'})`)

function base64url(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
}
