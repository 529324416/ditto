export interface NotesFindOptions {
  caseSensitive: boolean
}

/** 0-based current index; `-1` means "no match". */
export interface NotesFindResult {
  total: number
  index: number
}

export interface NotesFindRange {
  start: number
  end: number
}

export type NotesFindDirection = 'first' | 'next' | 'prev'

/** Imperative API shared by the WYSIWYG and SOURCE editors. */
export interface NotesFindApi {
  find(query: string, options: NotesFindOptions, direction: NotesFindDirection): NotesFindResult
  replace(
    query: string,
    replacement: string,
    options: NotesFindOptions
  ): NotesFindResult & { replaced: boolean }
  replaceAll(
    query: string,
    replacement: string,
    options: NotesFindOptions
  ): { replaced: number }
  clearFind(): void
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const MAX_MATCHES = 5000

/** Every non-overlapping occurrence of `query` in one plain-text buffer. */
export function findTextRanges(
  text: string,
  query: string,
  options: NotesFindOptions
): NotesFindRange[] {
  if (!query) return []
  const pattern = new RegExp(escapeRegExp(query), options.caseSensitive ? 'g' : 'gi')
  const ranges: NotesFindRange[] = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    if (!match[0]) break
    ranges.push({ start: match.index, end: match.index + match[0].length })
    if (ranges.length >= MAX_MATCHES) break
  }
  return ranges
}

/** Wraps forward / backward / reset navigation over a match list. */
export function stepFindIndex(
  current: number,
  total: number,
  direction: NotesFindDirection
): number {
  if (total <= 0) return -1
  if (direction === 'first' || current < 0 || current >= total) return 0
  if (direction === 'prev') return (current - 1 + total) % total
  return (current + 1) % total
}
