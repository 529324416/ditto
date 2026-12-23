/** Small bounded content cache for collection card excerpts / tag scans. */

let version = 0
const cache = new Map<string, { version: number; content: string }>()

export function getCachedNotesCollectionContent(path: string): string | null {
  const entry = cache.get(path)
  return entry && entry.version === version ? entry.content : null
}

export function setCachedNotesCollectionContent(path: string, content: string): void {
  cache.set(path, { version, content })
  if (cache.size > 4000) {
    const first = cache.keys().next().value
    if (typeof first === 'string') cache.delete(first)
  }
}

export function invalidateNotesCollectionContentCache(): void {
  version += 1
  cache.clear()
}

