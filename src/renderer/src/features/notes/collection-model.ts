import { normalizeNotesPath } from '@shared/notes'
import { normalizeNotesTag } from '@shared/notes-tags'

/** A collection view source: a real folder or a cross-folder tag scope. */
export type NotesCollectionSource =
  | { kind: 'folder'; path: string }
  | { kind: 'tag'; tag: string }

/** B = open a folder inside the current rail; A = open a nested rail to its right. */
export type NotesCollectionMode = 'replace' | 'nest'

/** A (nested folder rails) is the default collection browsing mode. */
export const NOTES_COLLECTION_DEFAULT_MODE: NotesCollectionMode = 'nest'

/** Root rail is depth 0; at most six nested folder rails may be opened. */
export const NOTES_COLLECTION_MAX_DEPTH = 6

export type NotesCollectionItemKind = 'markdown' | 'canvas' | 'timeline' | 'pdf' | 'folder'

/** Drag payload a collection card puts on the dataTransfer for the file tree. */
export const NOTES_COLLECTION_DRAG_MIME = 'application/x-ditto-notes-collection-path'

export interface NotesCollectionItem {
  /** Stable identity: Notes-relative path (PDF refs use their synthetic path). */
  id: string
  path: string
  name: string
  kind: NotesCollectionItemKind
  title: string
  snippet: string
  tags: string[]
  favorite: boolean
  status: string | null
  updatedAt: string
  mtimeMs: number
  fileId?: string
}

export function notesCollectionSourceKey(source: NotesCollectionSource): string {
  return source.kind === 'folder' ? `folder:${source.path}` : `tag:${source.tag}`
}

export function notesCollectionSourceEqual(
  left: NotesCollectionSource | null | undefined,
  right: NotesCollectionSource | null | undefined
): boolean {
  if (!left || !right || left.kind !== right.kind) return false
  return left.kind === 'folder'
    ? left.path === (right as { kind: 'folder'; path: string }).path
    : left.tag === (right as { kind: 'tag'; tag: string }).tag
}

/** Validates a persisted collection source; invalid values are dropped. */
export function sanitizeNotesCollectionSource(value: unknown): NotesCollectionSource | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (record.kind === 'folder') {
    if (typeof record.path !== 'string') return null
    const path = normalizeNotesPath(record.path, { allowRoot: true })
    if (path === null || !path) return null
    return { kind: 'folder', path }
  }
  if (record.kind === 'tag') {
    const tag = normalizeNotesTag(record.tag)
    return tag ? { kind: 'tag', tag } : null
  }
  return null
}

export function sanitizeNotesCollectionMode(value: unknown): NotesCollectionMode {
  return value === 'replace' ? 'replace' : NOTES_COLLECTION_DEFAULT_MODE
}

/** Validates the persisted nested-folder stack (only child folder paths). */
export function sanitizeNotesCollectionRails(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    if (result.length >= NOTES_COLLECTION_MAX_DEPTH) break
    if (typeof item !== 'string') continue
    const path = normalizeNotesPath(item)
    if (!path || result.includes(path)) continue
    result.push(path)
  }
  return result
}

export function notesCollectionSourceTitle(source: NotesCollectionSource): string {
  return source.kind === 'folder' ? source.path || 'NOTES' : `#${source.tag}`
}

export function notesCollectionFolderName(path: string): string {
  const parts = path.split('/').filter(Boolean)
  return parts[parts.length - 1] ?? path
}

/** Converts a folder path to clickable breadcrumb segments. */
export function notesCollectionBreadcrumb(path: string): { label: string; path: string }[] {
  if (!path) return []
  const result: { label: string; path: string }[] = []
  let current = ''
  for (const segment of path.split('/')) {
    current = current ? `${current}/${segment}` : segment
    result.push({ label: segment, path: current })
  }
  return result
}

/** Plain-text approximation used for card snippets. */
export function notesMarkdownPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/[>*_~#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Title and first-lines excerpt for a Markdown card. The title prefers the
 * first ATX heading, then the first non-empty line, then the file name.
 */
export function notesMarkdownCard(
  body: string,
  fallbackName: string
): { title: string; snippet: string } {
  const lines = body.split(/\r\n|\r|\n/)
  let firstIndex = -1
  let title = ''
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? '').trim()
    if (!line) continue
    firstIndex = index
    const heading = /^#{1,6}\s+(.+?)(?:\s+#+)?$/.exec(line)
    const raw = heading ? (heading[1] ?? '') : line
    title = notesMarkdownPlainText(raw)
    break
  }
  if (!title) title = fallbackName
  const rest = firstIndex >= 0 ? lines.slice(firstIndex + 1).join('\n') : body
  const snippetSource = notesMarkdownPlainText(rest) || notesMarkdownPlainText(body)
  return {
    title: title.slice(0, 120),
    snippet: snippetSource.slice(0, 200)
  }
}
