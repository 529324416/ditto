/**
 * Notes module contract.
 *
 * Notes are plain Markdown files inside `<workspace>/notes/`. The renderer never
 * receives an absolute path; every entry and operation is addressed by a
 * POSIX-style path relative to the notes root.
 */

import { ICON_ID_PATTERN } from './icons'

export const NOTES_DIR_NAME = 'notes'
export const NOTES_META_DIR_NAME = '.ditto'
export const NOTES_META_FILE_NAME = 'notes.json'
export const NOTES_META_SCHEMA_VERSION = 1
/** JSON Canvas document used by the Notes canvas view (Obsidian-compatible). */
export const NOTES_CANVAS_EXTENSION = '.canvas'
export const NOTES_FILE_EXTENSIONS = ['.md', '.markdown', NOTES_CANVAS_EXTENSION] as const
export const NOTES_MAX_FILE_BYTES = 5 * 1024 * 1024
export const NOTES_MAX_META_BYTES = 2 * 1024 * 1024
export const NOTES_MAX_DEPTH = 32
export const NOTES_MAX_ENTRIES = 5000
export const NOTES_MAX_NAME_LENGTH = 120
export const NOTES_ARCHIVE_VERSION = 1
export const NOTES_ARCHIVE_MAX_BYTES = 25 * 1024 * 1024

export type NotesEntryKind = 'file' | 'folder'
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
  children?: NotesEntry[]
}

export interface NotesTree {
  entries: NotesEntry[]
  totalFiles: number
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
  panelConfig(): Promise<NotesPanelConfig>
  setPanelConfig(config: NotesPanelConfig): Promise<NotesPanelConfig>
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

/** `canvas` for `.canvas` files, `markdown` for everything else Notes opens. */
export type NotesFileKind = 'markdown' | 'canvas'

export function notesFileKind(name: string | null | undefined): NotesFileKind {
  if (typeof name !== 'string') return 'markdown'
  return name.toLowerCase().endsWith(NOTES_CANVAS_EXTENSION) ? 'canvas' : 'markdown'
}

export function isNotesCanvasPath(path: string | null | undefined): boolean {
  return notesFileKind(path) === 'canvas'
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
