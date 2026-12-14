import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const tracked = execSync('git ls-files -c -o --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean)
const secretNames = new Set(['.env', '.env.local', '.dev.vars'])
const keyPattern = /AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN (RSA |OPENSSH )?PRIVATE KEY/

for (const file of tracked) {
  const base = file.split('/').pop() ?? ''
  if (secretNames.has(base) || file.endsWith('.rally-backup.json') || file.startsWith('rally-backup-') || file.startsWith('photos/')) {
    console.error(`Refusing tracked private file: ${file}`)
    process.exit(1)
  }
  if (/\.(jpe?g|heic|webp)$/i.test(file) && !file.startsWith('fixtures/capture/') && !file.startsWith('tests/eval/')) {
    console.error(`Refusing photo outside fixtures/capture: ${file}`)
    process.exit(1)
  }
  if (file.startsWith('examples/')) {
    const text = readFileSync(file, 'utf8')
    if (/\bJosh\b/.test(text) || text.includes('213.6')) {
      console.error(`Personal marker in ${file}`)
      process.exit(1)
    }
  }
  if (/\.(ts|tsx|js|mjs|json|md|toml)$/.test(file) && !file.startsWith('worker/SETUP') && file !== 'SETUP.md') {
    const text = readFileSync(file, 'utf8')
    if (keyPattern.test(text)) {
      console.error(`Secret-like pattern in ${file}`)
      process.exit(1)
    }
  }
}

console.log(`Repo check ok (${tracked.length} tracked files).`)
