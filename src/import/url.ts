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
