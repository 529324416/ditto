/**
 * Minimal YAML frontmatter support for Notes Markdown tags.
 *
 * Only the top-level `tags` / `tag` field is touched. Other frontmatter fields
 * and the body are preserved byte-for-byte (including line endings).
 */

import { normalizeNotesTag, normalizeNotesTags } from './notes-tags'

export interface NotesFrontmatterParts {
  /** Raw frontmatter block including both delimiters and the trailing newline. */
  frontmatter: string | null
  body: string
}

function splitLines(text: string): string[] {
  const lines: string[] = []
  let start = 0
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') {
      lines.push(text.slice(start, index + 1))
      start = index + 1
    } else if (text[index] === '\r' && text[index + 1] !== '\n') {
      lines.push(text.slice(start, index + 1))
      start = index + 1
    }
  }
  if (start < text.length) lines.push(text.slice(start))
  return lines
}

function withoutEol(line: string): string {
  return line.replace(/\r\n$|\n$|\r$/, '')
}

function lineEnding(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

function isDelimiter(line: string, closing = false): boolean {
  return closing ? /^(---|\.\.\.)[ \t]*$/.test(line) : /^---[ \t]*$/.test(line)
}

/** Splits the leading frontmatter block from the Markdown body. */
export function splitNotesFrontmatter(markdown: string): NotesFrontmatterParts {
  if (!markdown.startsWith('---')) return { frontmatter: null, body: markdown }
  const lines = splitLines(markdown)
  if (!lines.length || !isDelimiter(withoutEol(lines[0] ?? ''))) {
    return { frontmatter: null, body: markdown }
  }
  let close = -1
  for (let index = 1; index < lines.length; index += 1) {
    if (isDelimiter(withoutEol(lines[index] ?? ''), true)) {
      close = index
      break
    }
  }
  if (close < 0) return { frontmatter: null, body: markdown }
  return {
    frontmatter: lines.slice(0, close + 1).join(''),
    body: lines.slice(close + 1).join('')
  }
}

/** Body without the leading frontmatter block. */
export function notesMarkdownBody(markdown: string): string {
  return splitNotesFrontmatter(markdown).body
}

function parseScalar(raw: string): string | null {
  let value = raw.trim()
  if (!value) return null
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1)
  }
  return normalizeNotesTag(value)
}

function parseInlineTags(raw: string): string[] {
  let value = raw.trim()
  if (!value) return []
  if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1)
  const result: string[] = []
  for (const part of value.split(',')) {
    const parsed = parseScalar(part)
    if (parsed) result.push(parsed)
  }
  return normalizeNotesTags(result)
}

function contentLines(frontmatter: string): string[] {
  const lines = splitLines(frontmatter)
  if (lines.length < 2) return []
  return lines.slice(1, -1)
}

/** Reads the top-level tags from a Markdown file's leading frontmatter. */
export function readNotesFrontmatterTags(markdown: string): string[] {
  const parts = splitNotesFrontmatter(markdown)
  if (!parts.frontmatter) return []
  const lines = contentLines(parts.frontmatter)
  const result: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = withoutEol(lines[index] ?? '')
    const match = /^(tags?)\s*:\s*(.*)$/i.exec(line)
    if (!match) continue
    const value = match[2] ?? ''
    if (value.trim()) {
      result.push(...parseInlineTags(value))
      continue
    }
    for (let next = index + 1; next < lines.length; next += 1) {
      const item = withoutEol(lines[next] ?? '')
      if (!item.trim()) continue
      const itemMatch = /^[ \t]*-\s+(.+)$/.exec(item)
      if (!itemMatch) break
      const parsed = parseScalar(itemMatch[1] ?? '')
      if (parsed) result.push(parsed)
    }
  }
  return normalizeNotesTags(result)
}

function formatTagsLine(tags: readonly string[]): string {
  const encoded = tags.map((tag) => JSON.stringify(tag)).join(', ')
  return `tags: [${encoded}]`
}

/**
 * Replaces or inserts the frontmatter `tags` field. When the last tag is
 * removed the field (and an otherwise empty frontmatter block) disappears.
 */
export function writeNotesFrontmatterTags(
  markdown: string,
  tags: readonly string[]
): string {
  const normalized = normalizeNotesTags(tags)
  const eol = lineEnding(markdown)
  const parts = splitNotesFrontmatter(markdown)
  if (!parts.frontmatter) {
    if (normalized.length === 0) return markdown
    return `---${eol}${formatTagsLine(normalized)}${eol}---${eol}${markdown}`
  }

  const rawLines = splitLines(parts.frontmatter)
  const opening = rawLines[0] ?? `---${eol}`
  const closing = rawLines[rawLines.length - 1] ?? `---${eol}`
  const content = rawLines.slice(1, -1)
  const kept: string[] = []
  for (let index = 0; index < content.length; index += 1) {
    const line = content[index] ?? ''
    const text = withoutEol(line)
    const match = /^(tags?)\s*:\s*(.*)$/i.exec(text)
    if (!match) {
      kept.push(line)
      continue
    }
    if ((match[2] ?? '').trim()) continue
    let next = index + 1
    while (next < content.length) {
      const candidate = withoutEol(content[next] ?? '')
      if (/^[ \t]*-\s+.+$/.test(candidate)) {
        next += 1
        continue
      }
      if (!candidate.trim()) {
        next += 1
        continue
      }
      break
    }
    index = next - 1
  }

  const hasOtherContent = kept.some((line) => withoutEol(line).trim() !== '')
  if (normalized.length === 0 && !hasOtherContent) return parts.body
  if (normalized.length > 0) {
    const last = kept[kept.length - 1]
    if (last && !/[\r\n]$/.test(last)) kept[kept.length - 1] = `${last}${eol}`
    kept.push(`${formatTagsLine(normalized)}${eol}`)
  }
  return `${opening}${kept.join('')}${closing}${parts.body}`
}

