/**
 * Notes module contract.
 *
 * Notes are plain Markdown files inside `<workspace>/notes/`. The renderer never
 * receives an absolute path; every entry and operation is addressed by a
 * POSIX-style path relative to the notes root.
 */

import { FILES_ID_PATTERN } from './files'
import { ICON_ID_PATTERN } from './icons'
import type {
  NotesArchiveCommentSidecar,
  NotesComment,
  NotesCommentInput,
  NotesCommentMutation,
  NotesCommentPatch
} from './notes-comments'
import { normalizeNotesTags } from './notes-tags'

export const NOTES_DIR_NAME = 'notes'
export const NOTES_META_DIR_NAME = '.ditto'
export const NOTES_META_FILE_NAME = 'notes.json'
export const NOTES_META_SCHEMA_VERSION = 1
/** JSON Canvas document used by the Notes canvas view (Obsidian-compatible). */
export const NOTES_CANVAS_EXTENSION = '.canvas'
/** Ditto Timeline document rendered by the Notes timeline view. */
export const NOTES_TIMELINE_EXTENSION = '.timeline'
export const NOTES_FILE_EXTENSIONS = [
  '.md',
  '.markdown',
  NOTES_CANVAS_EXTENSION,
  NOTES_TIMELINE_EXTENSION
] as const
export const NOTES_MAX_FILE_BYTES = 5 * 1024 * 1024
export const NOTES_MAX_META_BYTES = 2 * 1024 * 1024
export const NOTES_MAX_DEPTH = 32
export const NOTES_MAX_ENTRIES = 5000
export const NOTES_MAX_NAME_LENGTH = 120
export const NOTES_ARCHIVE_VERSION = 1
export const NOTES_ARCHIVE_MAX_BYTES = 25 * 1024 * 1024
/** Cap on tree references to Files assets (PDFs). */
export const NOTES_MAX_PDF_REFS = 200
/**
 * Tree-references get a synthetic path whose last segment starts with this
 * marker. `:` is illegal in a Windows file name, so a real note or folder can
 * never collide with a reference path.
 */
export const NOTES_PDF_REF_PATH_PREFIX = '#pdf:'

export type NotesEntryKind = 'file' | 'folder' | 'pdf'
export type NotesEditorMode = 'wysiwyg' | 'source'

export interface NotesEntry {
  /** Relative POSIX path from the notes root, e.g. `Inbox/Capture.md`. */
  path: string
  name: string
  kind: NotesEntryKind
  updatedAt: string
  mtimeMs: number
  size: number
  /** Icon-pool id assigned to this entry, or `null` for the default icon. */
  iconId: string | null
  /** Files blob id; only present on `pdf` references. */
  fileId?: string
  children?: NotesEntry[]
}

/**
 * A virtual tree entry that points at a PDF in the Files library. It never
 * exists on disk: the reference lives in `notes/.ditto/notes.json` next to the
 * icons, so it travels with the Workspace and can be renamed / re-parented
 * without touching the Files manifest.
 */
export interface NotesPdfRef {
  /** Stable reference id, so the same PDF can be referenced more than once. */
  id: string
  /** Files blob id. */
  fileId: string
  /** Display name, normally the Files file name. */
  name: string
  /** Notes-relative folder path; `''` is the tree root. */
  parentPath: string
  iconId: string | null
  /** Creation order; keeps references stable when the Files name changes. */
  createdAt: number
  /** Document tags stored with the virtual reference. */
  tags?: string[]
}

export interface NotesTree {
  entries: NotesEntry[]
  totalFiles: number
  /** Virtual PDF tree references; empty for workspaces without any. */
  pdfRefs: NotesPdfRef[]
  /** Folders marked as a card collection (Notes-relative folder paths). */
  collectionFolders?: string[]
}

export interface NotesFile {
  path: string
  name: string
  content: string
  updatedAt: string
  mtimeMs: number
  size: number
}

export type NotesWriteStatus = 'saved' | 'conflict' | 'missing'

export interface NotesWriteResult {
  status: NotesWriteStatus
  /** Present for `saved` and `conflict`; absent when the file disappeared. */
  file?: NotesFile
}

export interface NotesExportPdfResult {
  canceled: boolean
  path?: string
  error?: string
}

export interface NotesBridge {
  list(): Promise<NotesTree>
  read(path: string): Promise<NotesFile>
  write(
    path: string,
    content: string,
    expectedMtimeMs?: number | null
  ): Promise<NotesWriteResult>
  createFile(parentPath: string, name: string): Promise<NotesEntry>
  createFolder(parentPath: string, name: string): Promise<NotesEntry>
  rename(path: string, nextName: string): Promise<NotesEntry>
  move(path: string, targetFolder: string): Promise<NotesEntry>
  setIcon(path: string, iconId: string | null): Promise<NotesEntry>
  /** Adds a virtual tree reference to a PDF stored in the Files library. */
  addPdfRef(fileId: string, name: string, parentPath: string): Promise<NotesPdfRef>
  updatePdfRef(
    id: string,
    patch: { parentPath?: string; iconId?: string | null; tags?: string[] }
  ): Promise<NotesPdfRef>
  removePdfRef(id: string): Promise<void>
  readComments(path: string): Promise<NotesComment[]>
  addComment(path: string, input: NotesCommentInput): Promise<NotesCommentMutation>
  updateComment(
    path: string,
    id: string,
    patch: NotesCommentPatch
  ): Promise<NotesCommentMutation>
  removeComment(path: string, id: string): Promise<NotesCommentMutation>
  onCommentsChanged(callback: (path: string) => void): () => void
  panelConfig(): Promise<NotesPanelConfig>
  setPanelConfig(config: NotesPanelConfig): Promise<NotesPanelConfig>
  /** Marks or unmarks a folder as a card collection; returns the next set. */
  setCollectionFolder(path: string, enabled: boolean): Promise<string[]>
  /** Opens a note in the main window (used by the external draft panel). */
  openInMain(path: string): Promise<void>
  onOpenInMain(callback: (path: string) => void): () => void
  /** Opens a Notes sidebar view in the main window (used by the AI chat panel). */
  openSidebar(view: 'ai'): Promise<void>
  onOpenSidebar(callback: (view: 'ai') => void): () => void
  reveal(path: string): Promise<void>
  remove(path: string): Promise<void>
  /** Export the currently rendered page as an A4 PDF (Markdown notes only). */
  exportPdf(suggestedName: string): Promise<NotesExportPdfResult>
}

export function isValidNotesIconId(value: unknown): value is string {
  return typeof value === 'string' && ICON_ID_PATTERN.test(value)
}

export interface NotesArchiveFile {
  /** Relative POSIX path from the notes root. */
  path: string
  content: string
  mtimeMs?: number
}

/** Notes-module machine UI config that travels with the Workspace. */
export interface NotesPanelConfig {
  draftFolder: string | null
}

/**
 * Portable Notes payload embedded in workspace exports / cloud snapshots.
 * Folders are explicit so empty folders survive a `.ditto` round-trip.
 */
export interface NotesArchive {
  version: typeof NOTES_ARCHIVE_VERSION
  folders: string[]
  files: NotesArchiveFile[]
  icons: Record<string, string>
  /** Optional for archives written before the draft panel existed. */
  panel?: NotesPanelConfig
  /** Optional for archives written before PDF references existed. */
  pdfRefs?: NotesPdfRef[]
  /** Optional Markdown comment sidecars. */
  comments?: NotesArchiveCommentSidecar[]
  /** Optional folders marked as card collections. */
  collectionFolders?: string[]
}

/** Normalizes the persisted folder-collection markers. */
export function sanitizeNotesCollectionFolders(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (result.length >= NOTES_MAX_ENTRIES) break
    if (typeof item !== 'string') continue
    const path = normalizeNotesPath(item)
    if (!path || isNotesFilePath(path) || seen.has(path)) continue
    seen.add(path)
    result.push(path)
  }
  return result
}

/** Synthetic tree path of a PDF reference, e.g. `Inbox/#pdf:<refId>`. */
export function notesPdfRefPath(ref: Pick<NotesPdfRef, 'id' | 'parentPath'>): string {
  return ref.parentPath
    ? `${ref.parentPath}/${NOTES_PDF_REF_PATH_PREFIX}${ref.id}`
    : `${NOTES_PDF_REF_PATH_PREFIX}${ref.id}`
}

export function isNotesPdfRefPath(path: string | null | undefined): boolean {
  if (!path) return false
  return (path.split('/').pop() ?? '').startsWith(NOTES_PDF_REF_PATH_PREFIX)
}

export function notesPdfRefIdFromPath(path: string): string | null {
  if (!isNotesPdfRefPath(path)) return null
  const id = (path.split('/').pop() ?? '').slice(NOTES_PDF_REF_PATH_PREFIX.length)
  return id || null
}

function isNotesPdfRefName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 256 &&
    value === value.trim() &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}

/**
 * Normalizes the persisted PDF reference list. Invalid records are dropped
 * instead of failing the whole document, mirroring how icons are sanitized.
 */
export function sanitizeNotesPdfRefs(value: unknown): NotesPdfRef[] {
  if (!Array.isArray(value)) return []
  const result: NotesPdfRef[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (result.length >= NOTES_MAX_PDF_REFS) break
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string' || !record.id) continue
    if (seen.has(record.id)) continue
    if (typeof record.fileId !== 'string' || !FILES_ID_PATTERN.test(record.fileId)) continue
    if (!isNotesPdfRefName(record.name)) continue
    const parentPath =
      typeof record.parentPath === 'string'
        ? normalizeNotesPath(record.parentPath, { allowRoot: true })
        : null
    if (parentPath === null) continue
    const createdAt =
      typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
        ? record.createdAt
        : 0
    seen.add(record.id)
    result.push({
      id: record.id,
      fileId: record.fileId,
      name: record.name,
      parentPath,
      iconId: isValidNotesIconId(record.iconId) ? record.iconId : null,
      createdAt,
      tags: normalizeNotesTags(record.tags)
    })
  }
  return result
}

export function isNotesArchive(value: unknown): value is NotesArchive {
  if (!value || typeof value !== 'object') return false
  const archive = value as Record<string, unknown>
  if (archive.version !== NOTES_ARCHIVE_VERSION) return false
  if (!Array.isArray(archive.folders) || !Array.isArray(archive.files)) return false
  if (archive.folders.length + archive.files.length > NOTES_MAX_ENTRIES) return false
  if (!archive.icons || typeof archive.icons !== 'object' || Array.isArray(archive.icons)) {
    return false
  }
  if (archive.pdfRefs !== undefined) {
    if (!Array.isArray(archive.pdfRefs)) return false
    // Invalid rows are dropped by the importer; only the shape is rejected here.
    if (archive.pdfRefs.length > NOTES_MAX_PDF_REFS) return false
  }
  if (archive.comments !== undefined) {
    if (!Array.isArray(archive.comments) || archive.comments.length > 5000) return false
    for (const item of archive.comments) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false
      const sidecar = item as Record<string, unknown>
      if (
        typeof sidecar.notePath !== 'string' ||
        normalizeNotesPath(sidecar.notePath) !== sidecar.notePath ||
        !isNotesFilePath(sidecar.notePath) ||
        notesFileKind(sidecar.notePath) !== 'markdown'
      ) {
        return false
      }
      if (!Array.isArray(sidecar.comments)) return false
    }
  }
  if (archive.collectionFolders !== undefined) {
    if (!Array.isArray(archive.collectionFolders)) return false
    if (sanitizeNotesCollectionFolders(archive.collectionFolders).length !== archive.collectionFolders.length) {
      return false
    }
  }

  const paths = new Set<string>()
  const addPath = (path: string): void => {
    const lower = path.toLowerCase()
    if (paths.has(lower)) throw new Error('duplicate path')
    paths.add(lower)
  }

  try {
    for (const folder of archive.folders) {
      if (typeof folder !== 'string' || !folder) return false
      if (normalizeNotesPath(folder) !== folder) return false
      if (isNotesFilePath(folder)) return false
      addPath(folder)
    }
    for (const file of archive.files) {
      if (!file || typeof file !== 'object') return false
      const entry = file as Record<string, unknown>
      if (typeof entry.path !== 'string' || !isNotesFilePath(entry.path)) return false
      if (normalizeNotesPath(entry.path) !== entry.path) return false
      if (typeof entry.content !== 'string') return false
      if (entry.content.length > NOTES_MAX_FILE_BYTES) return false
      if (entry.content.includes('\u0000')) return false
      if (
        entry.mtimeMs !== undefined &&
        (typeof entry.mtimeMs !== 'number' || !Number.isFinite(entry.mtimeMs))
      ) {
        return false
      }
      addPath(entry.path)
    }
    for (const [path, iconId] of Object.entries(archive.icons)) {
      if (normalizeNotesPath(path) === null) return false
      if (!isValidNotesIconId(iconId)) return false
    }
    if (archive.panel !== undefined) {
      const panel = archive.panel
      if (!panel || typeof panel !== 'object' || Array.isArray(panel)) return false
      const draftFolder = (panel as Record<string, unknown>).draftFolder
      if (draftFolder !== null && typeof draftFolder !== 'string') return false
      if (typeof draftFolder === 'string') {
        if (normalizeNotesPath(draftFolder, { allowRoot: true }) === null) return false
      }
    }
  } catch {
    return false
  }
  return true
}

const RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9'
])

const INVALID_SEGMENT_CHARS = /[<>:"/\\|?*\u0000-\u001f\u007f]/

function reservedBase(name: string): string {
  return name.split('.')[0]?.toUpperCase() ?? ''
}

/**
 * A single path segment must survive a round-trip through the filesystem on
 * Windows. Leading dots are reserved for future module metadata such as icons.
 */
export function isSafeNotesSegment(segment: unknown): segment is string {
  if (typeof segment !== 'string') return false
  if (!segment || segment.length > NOTES_MAX_NAME_LENGTH) return false
  if (segment === '.' || segment === '..') return false
  if (segment.startsWith('.')) return false
  if (segment !== segment.trim()) return false
  if (INVALID_SEGMENT_CHARS.test(segment)) return false
  if (segment.endsWith('.')) return false
  if (RESERVED_NAMES.has(reservedBase(segment))) return false
  return true
}

/** Trimmed user input for a create/rename field, or `null` when invalid. */
export function normalizeNotesName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim()
  if (!isSafeNotesSegment(name)) return null
  return name
}

export function notesFileExtension(name: string): string | null {
  const lower = name.toLowerCase()
  return NOTES_FILE_EXTENSIONS.find((extension) => lower.endsWith(extension)) ?? null
}

/** Structured file kinds plus Markdown for everything else Notes opens. */
export type NotesFileKind = 'markdown' | 'canvas' | 'timeline'

export function notesFileKind(name: string | null | undefined): NotesFileKind {
  if (typeof name !== 'string') return 'markdown'
  const lower = name.toLowerCase()
  if (lower.endsWith(NOTES_CANVAS_EXTENSION)) return 'canvas'
  if (lower.endsWith(NOTES_TIMELINE_EXTENSION)) return 'timeline'
  return 'markdown'
}

export function isNotesCanvasPath(path: string | null | undefined): boolean {
  return notesFileKind(path) === 'canvas'
}

export function isNotesTimelinePath(path: string | null | undefined): boolean {
  return notesFileKind(path) === 'timeline'
}

/** Append `.md` when the entered name has no Markdown extension. */
export function ensureNotesFileExtension(name: string): string {
  return notesFileExtension(name) ? name : `${name}.md`
}

/** Sidebar label; the Markdown extension is hidden from the tree. */
export function notesDisplayName(name: string): string {
  const extension = notesFileExtension(name)
  return extension ? name.slice(0, -extension.length) : name
}

/**
 * Validate a relative notes path. Absolute paths, drive letters, backslashes,
 * empty segments and `.` / `..` are rejected.
 */
export function normalizeNotesPath(value: unknown, options: { allowRoot?: boolean } = {}): string | null {
  if (typeof value !== 'string') return null
  if (value === '') return options.allowRoot ? '' : null
  if (value.startsWith('/') || value.startsWith('\\')) return null
  if (value.includes('\\')) return null
  if (value.includes('\u0000')) return null
  const segments = value.split('/')
  if (segments.some((segment) => !isSafeNotesSegment(segment))) return null
  return segments.join('/')
}

export function isNotesFilePath(path: string): boolean {
  return notesFileExtension(path) !== null
}

export function joinNotesPath(parentPath: string, name: string): string {
  return parentPath ? `${parentPath}/${name}` : name
}

export function notesParentPath(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

export function notesBaseName(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? path : path.slice(index + 1)
}

/** Folder ancestors of a file path, from the root down. */
export function notesPathAncestors(path: string): string[] {
  const segments = path.split('/').slice(0, -1)
  const result: string[] = []
  let current = ''
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment
    result.push(current)
  }
  return result
}

export function sortNotesEntries(entries: readonly NotesEntry[]): NotesEntry[] {
  return [...entries].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  })
}

export function compareNotesEntries(a: NotesEntry, b: NotesEntry): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

export function flattenNotesEntries(entries: readonly NotesEntry[]): NotesEntry[] {
  const result: NotesEntry[] = []
  const visit = (list: readonly NotesEntry[]): void => {
    for (const entry of list) {
      result.push(entry)
      if (entry.children?.length) visit(entry.children)
    }
  }
  visit(entries)
  return result
}

export function findNotesEntry(
  entries: readonly NotesEntry[],
  path: string
): NotesEntry | null {
  for (const entry of entries) {
    if (entry.path === path) return entry
    if (entry.children?.length) {
      const found = findNotesEntry(entry.children, path)
      if (found) return found
    }
  }
  return null
}

export function countNotesFiles(entries: readonly NotesEntry[]): number {
  let total = 0
  for (const entry of entries) {
    if (entry.kind === 'file') total += 1
    if (entry.children?.length) total += countNotesFiles(entry.children)
  }
  return total
}

/**
 * Used by the confirm dialog. A path can be moved into a folder only when it is
 * not the same folder and not one of its descendants.
 */
export function canMoveNotesEntry(sourcePath: string, targetFolder: string): boolean {
  if (!sourcePath) return false
  if (targetFolder === notesParentPath(sourcePath)) return false
  if (targetFolder === sourcePath) return false
  return !targetFolder.startsWith(`${sourcePath}/`)
}
