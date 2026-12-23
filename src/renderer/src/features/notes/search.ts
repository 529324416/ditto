import {
  flattenNotesEntries,
  notesDisplayName,
  notesFileKind,
  type NotesEntry
} from '@shared/notes'
import { parseTimelineDocument } from '@shared/notes-timeline'
import { splitNotesFrontmatter } from '@shared/notes-frontmatter'

/**
 * Pure search model for the Notes global search. The modal owns the async read
 * loop; this module only turns one file's content into grouped, highlighted
 * results so the matching rules stay testable without Electron.
 */

export type NotesSearchFileKind = 'markdown' | 'canvas' | 'timeline'

export interface NotesSearchFile {
  path: string
  /** Display name (the Markdown extension is hidden). */
  name: string
  kind: NotesSearchFileKind
  iconId: string | null
}

export interface NotesSearchSegment {
  text: string
  hit: boolean
}

export interface NotesSearchMatch {
  /** One-based Markdown source line; 0 for a structured file field. */
  line: number
  /** `L12` for Markdown, `CARD 3` / `MILESTONE 3` for structured files. */
  label: string
  /** Plain snippet used for `title` / accessibility. */
  text: string
  segments: NotesSearchSegment[]
}

export interface NotesSearchFileResult extends NotesSearchFile {
  matches: NotesSearchMatch[]
  /** Every occurrence in the file, including lines beyond the display cap. */
  totalMatches: number
}

/** At most six matching lines per file; the rest stay in `totalMatches`. */
export const NOTES_SEARCH_MAX_LINES = 6
const SNIPPET_MAX = 180
const SNIPPET_LEAD = 42

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function notesSearchFiles(entries: readonly NotesEntry[]): NotesSearchFile[] {
  return flattenNotesEntries(entries)
    .filter((entry) => entry.kind === 'file')
    .map((entry) => ({
      path: entry.path,
      name: notesDisplayName(entry.name),
      kind: notesFileKind(entry.name),
      iconId: entry.iconId ?? null
    }))
}

/** Splits one line into plain / highlighted segments; null when it does not match. */
export function notesSearchSegments(
  text: string,
  query: string
): NotesSearchSegment[] | null {
  const needle = query.trim().toLowerCase()
  if (!needle) return null
  const haystack = text.toLowerCase()
  let index = haystack.indexOf(needle)
  if (index < 0) return null
  const segments: NotesSearchSegment[] = []
  let cursor = 0
  while (index >= 0) {
    if (index > cursor) {
      segments.push({ text: text.slice(cursor, index), hit: false })
    }
    segments.push({ text: text.slice(index, index + needle.length), hit: true })
    cursor = index + needle.length
    index = haystack.indexOf(needle, cursor)
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), hit: false })
  return segments
}

/**
 * Collapses whitespace and, for long lines, keeps a window around the first
 * hit so a minified line or a huge code block cannot blow up the result row.
 */
export function notesSearchSnippet(
  line: string,
  query: string
): { text: string; segments: NotesSearchSegment[] } | null {
  const compact = line.replace(/\s+/g, ' ').trim()
  if (!compact) return null
  const needle = query.trim().toLowerCase()
  const hit = compact.toLowerCase().indexOf(needle)
  if (!needle || hit < 0) return null
  if (compact.length <= SNIPPET_MAX) {
    return { text: compact, segments: notesSearchSegments(compact, query) ?? [] }
  }
  const start = Math.max(0, Math.min(hit - SNIPPET_LEAD, compact.length - SNIPPET_MAX))
  const end = Math.min(compact.length, start + SNIPPET_MAX)
  const snippet = `${start > 0 ? '…' : ''}${compact.slice(start, end)}${end < compact.length ? '…' : ''}`
  return { text: snippet, segments: notesSearchSegments(snippet, query) ?? [] }
}

function countOccurrences(line: string, needle: string): number {
  const haystack = line.toLowerCase()
  let count = 0
  let index = haystack.indexOf(needle)
  while (index >= 0) {
    count += 1
    index = haystack.indexOf(needle, index + needle.length)
  }
  return count
}

export function searchMarkdownContent(
  content: string,
  query: string
): { matches: NotesSearchMatch[]; totalMatches: number } {
  const needle = query.trim().toLowerCase()
  if (!needle) return { matches: [], totalMatches: 0 }
  const parts = splitNotesFrontmatter(content)
  const offset = parts.frontmatter
    ? (parts.frontmatter.match(/\r\n|\r|\n/g)?.length ?? 0)
    : 0
  const lines = parts.body.split(/\r\n|\r|\n/)
  const matches: NotesSearchMatch[] = []
  let totalMatches = 0
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? ''
    const count = countOccurrences(line, needle)
    if (count === 0) continue
    totalMatches += count
    if (matches.length >= NOTES_SEARCH_MAX_LINES) continue
    const snippet = notesSearchSnippet(line, query)
    if (!snippet) continue
    matches.push({
      line: index + 1 + offset,
      label: `L${index + 1 + offset}`,
      text: snippet.text,
      segments: snippet.segments
    })
  }
  return { matches, totalMatches }
}

interface CanvasTextLine {
  label: string
  text: string
}

function canvasTextLines(content: string): CanvasTextLine[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    return []
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.nodes)) return []
  const lines: CanvasTextLine[] = []
  const push = (label: string, value: string): void => {
    for (const line of value.split(/\r\n|\r|\n/)) {
      if (line.trim()) lines.push({ label, text: line })
    }
  }
  parsed.nodes.forEach((raw, index) => {
    if (!isRecord(raw)) return
    const card = `CARD ${index + 1}`
    if (typeof raw.text === 'string') push(card, raw.text)
    if (typeof raw.label === 'string') push(card, raw.label)
    if (typeof raw.file === 'string') push(card, raw.file)
    if (typeof raw.url === 'string') push(card, raw.url)
    if (Array.isArray(raw.rows)) {
      for (const row of raw.rows) {
        if (isRecord(row) && typeof row.text === 'string') push(card, row.text)
      }
    }
  })
  if (Array.isArray(parsed.edges)) {
    for (const edge of parsed.edges) {
      if (isRecord(edge) && typeof edge.label === 'string') push('EDGE', edge.label)
    }
  }
  return lines
}

export function searchCanvasContent(
  content: string,
  query: string
): { matches: NotesSearchMatch[]; totalMatches: number } {
  const needle = query.trim().toLowerCase()
  if (!needle) return { matches: [], totalMatches: 0 }
  const matches: NotesSearchMatch[] = []
  let totalMatches = 0
  for (const entry of canvasTextLines(content)) {
    const count = countOccurrences(entry.text, needle)
    if (count === 0) continue
    totalMatches += count
    if (matches.length >= NOTES_SEARCH_MAX_LINES) continue
    const snippet = notesSearchSnippet(entry.text, query)
    if (!snippet) continue
    matches.push({
      line: 0,
      label: entry.label,
      text: snippet.text,
      segments: snippet.segments
    })
  }
  return { matches, totalMatches }
}

function timelineTextLines(content: string): CanvasTextLine[] {
  const { document } = parseTimelineDocument(content)
  const lines: CanvasTextLine[] = []
  document.nodes.forEach((node, index) => {
    const label = `MILESTONE ${index + 1}`
    for (const value of [node.title, node.description]) {
      for (const line of value.split(/\r\n|\r|\n/)) {
        if (line.trim()) lines.push({ label, text: line })
      }
    }
  })
  document.regions.forEach((region, index) => {
    const label = `REGION ${index + 1}`
    for (const value of [region.title, region.description]) {
      for (const line of value.split(/\r\n|\r|\n/)) {
        if (line.trim()) lines.push({ label, text: line })
      }
    }
  })
  document.pins.forEach((pin, index) => {
    const label = `TIMEPIN ${index + 1}`
    for (const line of pin.title.split(/\r\n|\r|\n/)) {
      if (line.trim()) lines.push({ label, text: line })
    }
  })
  return lines
}

export function searchTimelineContent(
  content: string,
  query: string
): { matches: NotesSearchMatch[]; totalMatches: number } {
  const needle = query.trim().toLowerCase()
  if (!needle) return { matches: [], totalMatches: 0 }
  const matches: NotesSearchMatch[] = []
  let totalMatches = 0
  for (const entry of timelineTextLines(content)) {
    const count = countOccurrences(entry.text, needle)
    if (count === 0) continue
    totalMatches += count
    if (matches.length >= NOTES_SEARCH_MAX_LINES) continue
    const snippet = notesSearchSnippet(entry.text, query)
    if (!snippet) continue
    matches.push({
      line: 0,
      label: entry.label,
      text: snippet.text,
      segments: snippet.segments
    })
  }
  return { matches, totalMatches }
}

/** One file's search result, or null when nothing matches. */
export function searchNoteFile(
  file: NotesSearchFile,
  content: string,
  query: string
): NotesSearchFileResult | null {
  const trimmed = query.trim()
  if (!trimmed) return null
  const found =
    file.kind === 'canvas'
      ? searchCanvasContent(content, trimmed)
      : file.kind === 'timeline'
        ? searchTimelineContent(content, trimmed)
        : searchMarkdownContent(content, trimmed)
  if (found.totalMatches === 0) return null
  return { ...file, matches: found.matches, totalMatches: found.totalMatches }
}
