/**
 * Notes reference entries and their Markdown representation.
 *
 * The document body uses standard footnote markers (`[^1]`) that render as
 * superscripts. The generated reference list keeps the title + URL pairs and
 * serializes as a `## 参考` block followed by Markdown link definitions:
 *
 *   ## 参考
 *
 *   [^1]: [Title](<https://example.com>)
 *
 * This module is pure so the Markdown tokenizer, serializer and the reference
 * node views share one implementation.
 */

export interface NotesReferenceEntry {
  id: number
  title: string
  url: string
}

export const NOTES_REFERENCE_HEADING = '参考'

export function normalizeReferenceEntries(value: unknown): NotesReferenceEntry[] {
  if (!Array.isArray(value)) return []
  const entries: NotesReferenceEntry[] = []
  const seen = new Set<number>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as Record<string, unknown>
    const id = Number(raw.id)
    if (!Number.isFinite(id) || id < 1) continue
    const rounded = Math.trunc(id)
    if (seen.has(rounded)) continue
    seen.add(rounded)
    entries.push({
      id: rounded,
      title: typeof raw.title === 'string' ? raw.title.trim() : '',
      url: typeof raw.url === 'string' ? raw.url.trim() : ''
    })
  }
  return entries
}

function escapeReferenceTitle(title: string): string {
  return title
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\r?\n/g, ' ')
}

function unescapeReferenceTitle(title: string): string {
  return title.replace(/\\([\\\[\]])/g, '$1')
}

function escapeReferenceUrl(url: string): string {
  return url
    .replace(/\r?\n/g, '')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/\s/g, (character) => encodeURIComponent(character))
}

export function renderReferenceListMarkdown(
  references: readonly NotesReferenceEntry[]
): string {
  if (!references.length) return ''
  const definitions = references.map(
    (entry) =>
      `[^${entry.id}]: [${escapeReferenceTitle(entry.title)}](<${escapeReferenceUrl(entry.url)}>)`
  )
  return `## ${NOTES_REFERENCE_HEADING}\n\n${definitions.join('\n')}`
}

export function parseReferenceDefinition(line: string): NotesReferenceEntry | null {
  const source = line.trim()
  const angle = /^\[\^(\d+)\]:\s*\[((?:\\.|[^\]\\])*)\]\(<([^>]*)>\)$/.exec(source)
  const plain = angle
    ? null
    : /^\[\^(\d+)\]:\s*\[((?:\\.|[^\]\\])*)\]\(([^()\s]+)\)$/.exec(source)
  const match = angle ?? plain
  if (!match) return null
  const id = Number(match[1])
  if (!Number.isFinite(id) || id < 1) return null
  return {
    id: Math.trunc(id),
    title: unescapeReferenceTitle(match[2]),
    url: match[3]
  }
}

export function parseReferenceListSource(
  source: string
): { raw: string; references: NotesReferenceEntry[] } | null {
  const header = /^## 参考[ \t]*(?:\r?\n|$)/.exec(source)
  if (!header) return null
  let cursor = header[0].length

  while (cursor < source.length) {
    const blank = /^[ \t]*\r?\n/.exec(source.slice(cursor))
    if (!blank) break
    cursor += blank[0].length
  }

  const references: NotesReferenceEntry[] = []
  while (cursor < source.length) {
    const newline = source.indexOf('\n', cursor)
    const end = newline === -1 ? source.length : newline
    let line = source.slice(cursor, end)
    if (line.endsWith('\r')) line = line.slice(0, -1)
    const entry = parseReferenceDefinition(line)
    if (!entry) break
    references.push(entry)
    cursor = newline === -1 ? source.length : newline + 1
  }

  if (!references.length) return null
  return { raw: source.slice(0, cursor), references }
}
