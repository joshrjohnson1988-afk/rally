/** Shared with the live script. A repeated image hash is a duplicate. */
export function isDuplicateImage(hash, seen) {
  return typeof hash === 'string' && hash.length > 0 && seen.includes(hash)
}
