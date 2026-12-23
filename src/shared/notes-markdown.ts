/**
 * Pure Markdown heading helpers shared by the Notes outline, the Notes AI
 * tools and the ditto CLI. Only ATX headings outside fenced code and block math
 * count; setext headings are intentionally not part of the Notes outline
 * contract.
 */

import { splitNotesFrontmatter } from './notes-frontmatter'

export interface NotesOutlineItem {
  /** Zero-based index among rendered headings (used for WYSIWYG DOM jumps). */
  index: number
  /** One-based source line (used for SOURCE jumps). */
  line: number
  level: 1 | 2 | 3 | 4 | 5 | 6
  text: string
}

function cleanOutlineText(value: string): string {
  return value
    .replace(/!\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*|__|~~|\*/g, '')
    .trim()
}

function normalizeHeadingQuery(value: string): string {
  const withoutMarker = value.replace(/^ {0,3}#{1,6}[ \t]+/, '')
  return cleanOutlineText(withoutMarker)
}

function detectLineEnding(markdown: string): string {
  return markdown.includes('\r\n') ? '\r\n' : '\n'
}

/**
 * ATX headings for the floating outline. Fenced code and block math are
 * skipped so placeholder headings inside code samples never appear.
 */
export function parseNotesHeadings(markdown: string): NotesOutlineItem[] {
  const items: NotesOutlineItem[] = []
  let fence: string | null = null
  let inMath = false
  let headingIndex = 0
  const parts = splitNotesFrontmatter(markdown)
  const offset = parts.frontmatter
    ? (parts.frontmatter.match(/\r\n|\r|\n/g)?.length ?? 0)
    : 0
  const lines = parts.body.split(/\r\n|\r|\n/)

  for (let position = 0; position < lines.length; position += 1) {
    const line = lines[position] ?? ''
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1]?.[0] === fence[0] &&
        (fenceMatch[1]?.length ?? 0) >= fence.length
      ) {
        fence = null
      }
      continue
    }
    if (fenceMatch) {
      fence = fenceMatch[1] ?? '```'
      continue
    }

    const trimmed = line.trimStart()
    if (trimmed.startsWith('$$')) {
      if (!inMath && trimmed.length > 4 && trimmed.trimEnd().endsWith('$$')) {
        continue
      }
      inMath = !inMath
      continue
    }
    if (inMath) continue

    const match = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line)
    if (!match) continue
    const level = match[1].length as NotesOutlineItem['level']
    const text = cleanOutlineText(match[2] ?? '')
    if (!text) continue
    items.push({
      index: headingIndex,
      line: position + 1 + offset,
      level,
      text
    })
    headingIndex += 1
  }
  return items
}

export interface NotesMarkdownSection {
  heading: NotesOutlineItem
  /** One-based line of the heading. */
  startLine: number
  /** One-based last line, before the next same-or-higher heading. */
  endLine: number
  content: string
}

export type NotesMarkdownSectionLookup =
  | { status: 'found'; section: NotesMarkdownSection }
  | { status: 'not-found' }
  | { status: 'ambiguous'; candidates: NotesOutlineItem[] }

/**
 * Finds the section introduced by a heading. The section runs from the heading
 * through all nested sub-headings and stops before the next heading of the same
 * or a higher level; a matching heading without a following peer runs to EOF.
 */
export function findNotesMarkdownSection(
  markdown: string,
  headingText: string,
  level?: NotesOutlineItem['level']
): NotesMarkdownSectionLookup {
  const target = normalizeHeadingQuery(headingText.trim())
  if (!target) return { status: 'not-found' }
  const headings = parseNotesHeadings(markdown)
  const matches = headings.filter(
    (heading) =>
      heading.text === target && (level === undefined || heading.level === level)
  )
  if (matches.length === 0) return { status: 'not-found' }
  if (matches.length > 1) return { status: 'ambiguous', candidates: matches }

  const heading = matches[0]!
  const next = headings.find(
    (candidate) => candidate.line > heading.line && candidate.level <= heading.level
  )
  const lines = markdown.split(/\r\n|\r|\n/)
  const endLine = next ? next.line - 1 : lines.length
  const content = lines
    .slice(heading.line - 1, endLine)
    .join(detectLineEnding(markdown))
  return {
    status: 'found',
    section: {
      heading,
      startLine: heading.line,
      endLine,
      content
    }
  }
}

export interface NotesMarkdownReplaceResult {
  content: string
  replacedCount: number
}

/**
 * Replaces at most `maxReplacements` non-overlapping literal occurrences.
 * `maxReplacements` 0 means every occurrence; callers validate the positive
 * integer cases. Returns the untouched text and count 0 when nothing matched.
 */
export function replaceNotesMarkdownText(
  markdown: string,
  oldText: string,
  newText: string,
  maxReplacements = 1
): NotesMarkdownReplaceResult {
  if (!oldText) return { content: markdown, replacedCount: 0 }
  const limit = maxReplacements === 0 ? Infinity : maxReplacements
  if (!Number.isFinite(limit) && limit !== Infinity) {
    return { content: markdown, replacedCount: 0 }
  }
  let result = ''
  let cursor = 0
  let replacedCount = 0
  while (replacedCount < limit) {
    const index = markdown.indexOf(oldText, cursor)
    if (index < 0) break
    result += markdown.slice(cursor, index) + newText
    cursor = index + oldText.length
    replacedCount += 1
  }
  if (replacedCount === 0) return { content: markdown, replacedCount: 0 }
  result += markdown.slice(cursor)
  return { content: result, replacedCount }
}

/** Append text to the whole Markdown file, adding a line break when needed. */
export function appendNotesMarkdownText(markdown: string, text: string): string {
  if (!text) return markdown
  if (!markdown) return text
  return markdown.endsWith('\n') ? `${markdown}${text}` : `${markdown}\n${text}`
}

function insertTextLines(text: string): string[] {
  const lines = text.replace(/\r\n|\r/g, '\n').split('\n')
  while (lines.length > 0 && (lines[0] ?? '').trim() === '') lines.shift()
  while (lines.length > 0 && (lines[lines.length - 1] ?? '').trim() === '') lines.pop()
  return lines
}

/**
 * Inserts text at the end of a resolved section (before the next same-or-higher
 * heading, or at EOF). The inserted block is separated from the surrounding
 * section content and the following heading by one blank line; blank lines
 * inside the inserted text are preserved.
 */
export function insertNotesMarkdownInSection(
  markdown: string,
  section: NotesMarkdownSection,
  text: string
): string {
  const insertLines = insertTextLines(text)
  if (insertLines.length === 0) return markdown
  const eol = detectLineEnding(markdown)
  const lines = markdown.split(/\r\n|\r|\n/)
  const insertIndex = section.endLine
  const before = lines.slice(0, insertIndex)
  const after = lines.slice(insertIndex)
  if (before.length > 0 && (before[before.length - 1] ?? '').trim() !== '') before.push('')
  if (after.length > 0) after.unshift('')
  const next = [...before, ...insertLines, ...after].join(eol)
  if (
    after.length === 0 &&
    /[\r\n]$/.test(markdown) &&
    !/[\r\n]$/.test(next)
  ) {
    return `${next}${eol}`
  }
  return next
}
