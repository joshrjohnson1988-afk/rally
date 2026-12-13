import { readFileSync } from 'node:fs'

const file = process.argv[2]
const origin = process.argv[3] ?? 'https://your-host/'
if (!file) {
  console.error('Usage: node scripts/encode-setup.mjs <setup.json> [origin]')
  process.exit(1)
}

const json = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))
const bytes = new TextEncoder().encode(json)
let binary = ''
for (const byte of bytes) binary += String.fromCharCode(byte)
const payload = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '')
const base = origin.endsWith('/') ? origin : `${origin}/`
console.log(`${base}#import=${payload}`)
console.log(`${base}?import=${payload}`)
