/**
 * Ditto Link target index — the searchable list behind "insert Ditto content"
 * and behind future backlink scanning.
 *
 * Built on demand from the modules' own stores: nothing is persisted, no
 * Workspace schema changes, and nothing enters cloud sync or `.ditto`. Each
 * module registers a source while it boots; `buildDittoIndex()` hydrates the
 * sources that are not loaded yet (Notes / Files / Scripts hydrate lazily in
 * the app) and concatenates their entries.
 *
 * `searchDittoIndex` is pure and deterministic: the picker, tests and any
 * future surface share one ranking instead of three ad-hoc filters.
 */

import {
  formatDittoLink,
  type DittoLinkModule,
  type DittoLinkTarget
} from '@shared/ditto-link'

export const DITTO_INDEX_SEARCH_LIMIT = 60
const MAX_SEARCH_LIMIT = 200

export interface DittoIndexEntry {
  /** Canonical stored form; also the identity of the entry. */
  href: string
  module: DittoLinkModule
  kind: string
  title: string
  subtitle: string | null
  /** Short kind label for the picker (`TASK`, `NOTE`, `FILE`, `FOLDER`, …). */
  badge: string | null
  /** Precomputed lowercase haystack (title / subtitle / id / module / kind). */
  search: string
}

export interface DittoIndexSource {
  readonly module: DittoLinkModule
  /** Loads the store if this workspace session has not opened the module yet. */
  hydrate?(): Promise<void>
  /** Synchronous snapshot of everything linkable in that module. */
  list(): readonly DittoIndexEntry[]
}

const sources = new Map<DittoLinkModule, DittoIndexSource>()

export function registerDittoIndexSource(source: DittoIndexSource): void {
  sources.set(source.module, source)
}

export function getDittoIndexSources(): DittoIndexSource[] {
  return [...sources.values()]
}

/** Test / hot-reload hook. */
export function resetDittoIndexSources(): void {
  sources.clear()
}

/** Builds one entry; null when the target cannot be serialized. */
export function createDittoIndexEntry(
  target: DittoLinkTarget,
  title: string,
  options: { subtitle?: string | null; badge?: string | null } = {}
): DittoIndexEntry | null {
  const href = formatDittoLink(target)
  if (!href) return null
  const trimmed = String(title ?? '').trim()
  const subtitle = options.subtitle?.trim() || null
  return {
    href,
    module: target.module,
    kind: target.kind,
    title: trimmed || target.id,
    subtitle,
    badge: options.badge?.trim() || target.kind.toUpperCase(),
    search: [trimmed, subtitle, target.id, target.module, target.kind]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
  }
}

/**
 * Hydrates registered sources that are not loaded yet, then returns every
 * entry. A module that fails to load contributes nothing instead of breaking
 * the picker.
 */
export async function buildDittoIndex(): Promise<DittoIndexEntry[]> {
  const entries: DittoIndexEntry[] = []
  for (const source of sources.values()) {
    try {
      await source.hydrate?.()
    } catch (error) {
      console.warn(`[ditto-link] ${source.module} index hydration failed`, error)
      continue
    }
    try {
      entries.push(...source.list())
    } catch (error) {
      console.warn(`[ditto-link] ${source.module} index listing failed`, error)
    }
  }
  return entries
}

const WORD_SPLIT = /[\s/\\._,;:·—–-]+/

/**
 * Ranks title matches before path / metadata matches:
 *   0 exact title · 1 title prefix · 2 word prefix · 3 anything else.
 * Ties keep a stable order (title, then insertion order).
 */
export function searchDittoIndex(
  entries: readonly DittoIndexEntry[],
  query: string,
  limit: number = DITTO_INDEX_SEARCH_LIMIT
): DittoIndexEntry[] {
  const size = clampLimit(limit)
  const normalized = String(query ?? '').trim().toLowerCase()
  if (!normalized) return entries.slice(0, size)

  const scored: Array<{ entry: DittoIndexEntry; score: number; order: number }> = []
  entries.forEach((entry, order) => {
    const score = scoreDittoIndexEntry(entry, normalized)
    if (score >= 0) scored.push({ entry, score, order })
  })
  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.entry.title.localeCompare(b.entry.title) ||
      a.order - b.order
  )
  return scored.slice(0, size).map((item) => item.entry)
}

function clampLimit(limit: number): number {
  const value = Math.trunc(Number(limit))
  if (!Number.isFinite(value) || value <= 0) return DITTO_INDEX_SEARCH_LIMIT
  return Math.min(value, MAX_SEARCH_LIMIT)
}

function scoreDittoIndexEntry(entry: DittoIndexEntry, query: string): number {
  const title = entry.title.toLowerCase()
  if (title === query) return 0
  if (title.startsWith(query)) return 1
  if (title.split(WORD_SPLIT).some((word) => word.startsWith(query))) return 2
  if (entry.search.includes(query)) return 3
  return -1
}
