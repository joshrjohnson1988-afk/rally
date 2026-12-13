/** Pull a setup payload out of ?import= or #import= and leave a normal hash route. */
export function captureImportPayload(): string | null {
  const url = new URL(window.location.href)
  const query = url.searchParams.get('import')
  if (query) {
    url.searchParams.delete('import')
    const hash = url.hash.startsWith('#import=') ? '#/' : url.hash || '#/'
    history.replaceState(null, '', `${url.pathname}${url.search}${hash}`)
    return query
  }
  if (url.hash.startsWith('#import=')) {
    const payload = decodeURIComponent(url.hash.slice('#import='.length))
    history.replaceState(null, '', `${url.pathname}${url.search}#/`)
    return payload
  }
  return null
}

/**
 * Turn a pasted setup into the payload parseSetup already accepts.
 * Accepts the raw code (including the z. form), a full URL with #import= or ?import=,
 * or JSON. Newlines and other whitespace wrapped around a code or link are removed.
 * JSON keeps its internal spaces.
 */
export function setupTextToPayload(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return ''
  const compact = trimmed.replace(/\s+/g, '')
  const fromLink = readImportParam(compact)
  if (fromLink) return fromLink
  if (trimmed.startsWith('{')) return trimmed
  return compact
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches
}

function readImportParam(text: string): string | null {
  try {
    const url = new URL(text)
    const query = url.searchParams.get('import')
    if (query) return query
    if (url.hash.startsWith('#import=')) return safeDecode(url.hash.slice('#import='.length))
    return null
  } catch {
    const query = text.match(/[?&]import=([^&#]*)/)
    if (query?.[1]) return safeDecode(query[1])
    const hash = text.match(/#import=([^#]*)/)
    if (hash?.[1]) return safeDecode(hash[1])
    return null
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
