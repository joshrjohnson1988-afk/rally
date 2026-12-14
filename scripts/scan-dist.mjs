import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const banned = /AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN (RSA |OPENSSH )?PRIVATE KEY|GEMINI_API_KEY\s*=\s*\S+|213\.6|\bJosh\b/
const files = []
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(js|css|html|json|txt|svg)$/.test(name)) files.push(path)
  }
}
walk(root)
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  if (banned.test(text)) {
    console.error(`Refusing build output ${file}`)
    process.exit(1)
  }
}
console.log(`Build scan ok (${files.length} files).`)
