/**
 * Markdown comment sidecar contract.
 *
 * Comments are not part of the Markdown document. Each Markdown note may have a
 * hidden JSON sidecar under `notes/.ditto/comments/`; this module owns the data
 * shape, limits and sanitizers shared by the main process, renderer and AI
 * tools. The sidecar file name is derived from the note path by the main
 * process; the path itself travels inside the JSON.
 */

import { normalizeNotesPath, notesBaseName, notesFileExtension, notesFileKind } from './notes'

export const NOTES_COMMENTS_DIR_NAME = 'comments'
export const NOTES_COMMENTS_SCHEMA_VERSION = 1
export const NOTES_MAX_COMMENTS_PER_NOTE = 200
export const NOTES_MAX_COMMENT_BODY_LENGTH = 4000
export const NOTES_MAX_COMMENT_QUOTE_LENGTH = 8000
export const NOTES_MAX_COMMENT_CONTEXT_LENGTH = 400
/** Text kept before / after the selected quote for re-anchoring. */
export const NOTES_COMMENT_CONTEXT_CHARS = 160
export const NOTES_MAX_COMMENTS_FILE_BYTES = 512 * 1024
export const NOTES_MAX_COMMENT_SIDECARS = 5000

export interface NotesComment {
  id: string
  /** Plain-text annotation; Markdown is intentionally not rendered. */
  body: string
  /** The selected Markdown text this comment was attached to. */
  quote: string
  /** Text before the quote, used to disambiguate repeated quotes. */
  prefix: string
  /** Text after the quote, used to disambiguate repeated quotes. */
  suffix: string
  resolved: boolean
  createdAt: number
  updatedAt: number
}

export interface NotesCommentsFile {
  schemaVersion: typeof NOTES_COMMENTS_SCHEMA_VERSION
  notePath: string
  comments: NotesComment[]
}

export interface NotesCommentInput {
  quote: string
  body: string
  prefix?: string
  suffix?: string
}

export interface NotesCommentPatch {
  body?: string
  resolved?: boolean
}

/** Sidecar payload carried by `NotesArchive` (workspace export / folder cloud). */
export interface NotesArchiveCommentSidecar {
  notePath: string
  comments: NotesComment[]
}

export interface NotesCommentMutation {
  /** Present for add / update; absent when a comment was removed. */
  comment?: NotesComment
  /** The full sanitized list after the mutation. */
  comments: NotesComment[]
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

function hasNul(value: string): boolean {
  return value.includes('\u0000')
}

function normalizedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  if (value.length > maxLength) return null
  if (hasNul(value)) return null
  return value
}

function normalizedContext(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (hasNul(value)) return ''
  return value.slice(-NOTES_MAX_COMMENT_CONTEXT_LENGTH)
}

function normalizedSuffix(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (hasNul(value)) return ''
  return value.slice(0, NOTES_MAX_COMMENT_CONTEXT_LENGTH)
}

export function isNotesCommentId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 120 &&
    !CONTROL_CHARS.test(value) &&
    value === value.trim()
  )
}

export function isMarkdownNotesPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    normalizeNotesPath(value) === value &&
    notesFileKind(value) === 'markdown' &&
    notesFileExtension(notesBaseName(value)) !== null
  )
}

/** `notePath` -> `<sha256>.json`; the main process computes the hash. */
export function isNotesCommentSidecarFileName(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}\.json$/.test(value)
}

export function isNotesCommentSidecarPath(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const prefix = `.ditto/${NOTES_COMMENTS_DIR_NAME}/`
  if (!value.startsWith(prefix)) return false
  return isNotesCommentSidecarFileName(value.slice(prefix.length))
}

/**
 * Drops invalid rows individually. A corrupt sidecar should be repaired rather
 * than fail the whole note tree; callers decide whether to warn.
 */
export function sanitizeNotesComments(value: unknown): NotesComment[] {
  if (!Array.isArray(value)) return []
  const result: NotesComment[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (result.length >= NOTES_MAX_COMMENTS_PER_NOTE) break
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    if (!isNotesCommentId(record.id) || seen.has(record.id)) continue
    const body = normalizedText(record.body, NOTES_MAX_COMMENT_BODY_LENGTH)
    if (body === null || !body.trim()) continue
    const quote = normalizedText(record.quote, NOTES_MAX_COMMENT_QUOTE_LENGTH)
    if (quote === null || !quote.trim()) continue
    const createdAt =
      typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
        ? record.createdAt
        : 0
    const updatedAt =
      typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : createdAt
    seen.add(record.id)
    result.push({
      id: record.id,
      body,
      quote,
      prefix: normalizedContext(record.prefix),
      suffix: normalizedSuffix(record.suffix),
      resolved: record.resolved === true,
      createdAt,
      updatedAt
    })
  }
  return result
}

function requireText(value: unknown, label: string, maxLength: number): string {
  const text = normalizedText(value, maxLength)
  if (text === null || !text.trim()) {
    throw new Error(`${label} must be a non-empty string of at most ${maxLength} characters.`)
  }
  return text
}

/** Validates a renderer / AI add request and normalizes its anchor context. */
export function normalizeNotesCommentInput(value: unknown): NotesCommentInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Comment input must be an object.')
  }
  const record = value as Record<string, unknown>
  return {
    quote: requireText(record.quote, 'quote', NOTES_MAX_COMMENT_QUOTE_LENGTH),
    body: requireText(record.body, 'body', NOTES_MAX_COMMENT_BODY_LENGTH),
    prefix: normalizedContext(record.prefix),
    suffix: normalizedSuffix(record.suffix)
  }
}

/** Validates an edit request. Anchors are immutable; body / resolved may change. */
export function normalizeNotesCommentPatch(value: unknown): NotesCommentPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Comment patch must be an object.')
  }
  const record = value as Record<string, unknown>
  const patch: NotesCommentPatch = {}
  if (record.body !== undefined) {
    patch.body = requireText(record.body, 'body', NOTES_MAX_COMMENT_BODY_LENGTH)
  }
  if (record.resolved !== undefined) {
    if (typeof record.resolved !== 'boolean') {
      throw new Error('resolved must be a boolean.')
    }
    patch.resolved = record.resolved
  }
  if (patch.body === undefined && patch.resolved === undefined) {
    throw new Error('At least one of body or resolved is required.')
  }
  return patch
}

/** Validates one archive sidecar before it is written back as a sidecar file. */
export function sanitizeNotesArchiveComments(
  value: unknown
): NotesArchiveCommentSidecar[] | null {
  if (!Array.isArray(value)) return null
  const result: NotesArchiveCommentSidecar[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (result.length >= NOTES_MAX_COMMENT_SIDECARS) break
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    if (!isMarkdownNotesPath(record.notePath) || seen.has(record.notePath)) continue
    const comments = sanitizeNotesComments(record.comments)
    if (!comments.length) continue
    seen.add(record.notePath)
    result.push({ notePath: record.notePath, comments })
  }
  return result
}
