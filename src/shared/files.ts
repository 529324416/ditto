/**
 * Files module contract.
 *
 * The Files module is a workspace-scoped virtual file system:
 *
 * - `files/.ditto/files.json` is the only logical tree (folders + files + trash).
 * - binary content lives in content-addressed blobs:
 *   `files/blobs/<2 hex>/<sha256>` (<= 5 MB) or
 *   `files/lfs/<2 hex>/<sha256>` (> 5 MB, tracked by Git LFS in Git workspaces).
 * - consumers never receive a host path. They store a workspace-relative
 *   reference such as `files/ref/<fileId>.<ext>` and resolve it through the
 *   Files module / typed IPC.
 *
 * Keep this file free of Electron and Node imports so the renderer, preload and
 * main process can share the same validation rules.
 */

export const FILES_DIR_NAME = 'files'
export const FILES_META_DIR_NAME = '.ditto'
export const FILES_META_FILE_NAME = 'files.json'
export const FILES_META_SCHEMA_VERSION = 3
export const FILES_META_MAX_BYTES = 16 * 1024 * 1024
export const FILES_TMP_DIR_NAME = 'tmp'
export const FILES_BLOB_DIR_NAME = 'blobs'
export const FILES_LFS_DIR_NAME = 'lfs'

/** Workspace-relative reference prefix consumed by Notes / Tasks. */
export const FILES_REF_PREFIX = 'files/ref/'
/** Rendering-only custom protocol; never stored in user data. */
export const FILES_PROTOCOL_SCHEME = 'ditto-file'
/** Thumbnail rendering protocol; thumbnails live outside the workspace. */
export const FILES_THUMBNAIL_PROTOCOL_SCHEME = 'ditto-thumb'
export const FILES_THUMBNAIL_MAX_SIZE = 320
export const FILES_THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024

/** Blobs up to this size stay in normal Git; larger blobs use Git LFS. */
export const FILES_NORMAL_MAX_BYTES = 5 * 1024 * 1024
export const FILES_MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024
export const FILES_MAX_WORKSPACE_BYTES = 50 * 1024 * 1024 * 1024
export const FILES_MAX_ENTRIES = 50_000
export const FILES_MAX_FOLDERS = 10_000
export const FILES_MAX_DEPTH = 32
export const FILES_MAX_NAME_LENGTH = 120
export const FILES_TRASH_RETENTION_DAYS = 30
export const FILES_TRASH_MAX_ENTRIES = 200
export const FILES_SPACE_RESERVE_MS = 24 * 60 * 60 * 1000
/** Orphaned hidden (Notes attachment) entries are cleaned up after this window. */
export const FILES_HIDDEN_ORPHAN_RETENTION_MS = 24 * 60 * 60 * 1000

export const FILES_HASH_PATTERN = /^[a-f0-9]{64}$/
export const FILES_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type FilesStorageTier = 'blob' | 'lfs'
export type FilesEntryKind = 'file' | 'folder'
export type FilesOrigin = 'upload' | 'import' | 'paste' | 'drop'
export type FilesThumbnailKind = 'image' | 'video' | 'pdf'
/**
 * `library` entries appear in the Files page / picker. `hidden` entries are
 * Notes attachments: they resolve through `files/ref` and `ditto-file`, but the
 * library UI never lists them.
 */
export type FilesScope = 'library' | 'hidden'

export interface FilesFolder {
  id: string
  parentId: string | null
  name: string
  createdAt: string
  updatedAt: string
}

export interface FilesFile {
  id: string
  folderId: string | null
  name: string
  ext: string
  mime: string
  size: number
  hash: string
  tier: FilesStorageTier
  origin: FilesOrigin
  scope: FilesScope
  /**
   * Set the first time GC observes this hidden entry without any consumer
   * reference; cleared when a reference appears again or it is promoted.
   */
  orphanedAt: string | null
  /** Upload time as a Unix timestamp in seconds; synced with the manifest. */
  uploadedAt: number
  createdAt: string
  updatedAt: string
}

export interface FilesTrashEntry {
  id: string
  kind: FilesEntryKind
  /** Original parent at deletion time; may no longer exist on restore. */
  parentId: string | null
  deletedAt: string
  folders: FilesFolder[]
  files: FilesFile[]
}

export interface FilesDocument {
  schemaVersion: typeof FILES_META_SCHEMA_VERSION
  folders: FilesFolder[]
  files: FilesFile[]
  trash: FilesTrashEntry[]
}

export interface FilesEntry {
  id: string
  kind: FilesEntryKind
  name: string
  parentId: string | null
  createdAt: string
  updatedAt: string
  size: number
  ext: string
  mime: string
  hash: string | null
  tier: FilesStorageTier | null
  /** Upload time as a Unix timestamp in seconds. */
  uploadedAt: number
  /** True when the machine-local thumbnail cache has a preview for this file. */
  thumbnail?: boolean
  children?: FilesEntry[]
}

export interface FilesTree {
  entries: FilesEntry[]
  totalFiles: number
  totalBytes: number
}

export interface FilesImportResult {
  /** Files returned to the caller; includes reused entries. */
  imported: number
  /** How many of `imported` already existed (content dedupe / promotion). */
  reused?: number
  files: FilesFile[]
  skipped: string[]
  canceled: boolean
}

export interface FilesRemoveResult {
  /** Entries moved to the module trash. */
  trashed: number
  /** Referenced entries that were detached into the hidden Notes scope. */
  hidden: number
}

export interface FilesReference {
  moduleId: string
  path: string
  count: number
}

/** Read-only projection of a hidden Notes attachment for the viewer. */
export interface FilesHiddenAttachment {
  file: FilesFile
  /** Derived availability of the machine-local thumbnail. */
  thumbnail: boolean
  references: FilesReference[]
}

export interface FilesBlobInfo {
  file: FilesFile
  /** Absolute host path. Main-process only. */
  path: string
}

export interface FilesBridge {
  list(): Promise<FilesTree>
  listTrash(): Promise<FilesTrashEntry[]>
  listHidden(): Promise<FilesHiddenAttachment[]>
  /** Lightweight id → display name index over live files in every scope. */
  names(): Promise<Record<string, string>>
  scanThumbnails(): Promise<number>
  pathForFile(file: unknown): string
  importFiles(folderId: string | null): Promise<FilesImportResult>
  importPaths(
    paths: string[],
    folderId: string | null,
    scope?: FilesScope
  ): Promise<FilesImportResult>
  /** Imports the system clipboard bitmap as a PNG asset (clipboard images have no host path). */
  importClipboardImage(scope?: FilesScope): Promise<FilesImportResult>
  createFolder(parentId: string | null, name: string): Promise<FilesFolder>
  renameFile(id: string, name: string): Promise<FilesFile>
  renameFolder(id: string, name: string): Promise<FilesFolder>
  move(ids: string[], folderId: string | null): Promise<void>
  remove(ids: string[]): Promise<FilesRemoveResult>
  restore(trashId: string): Promise<void>
  deletePermanently(trashId: string): Promise<void>
  emptyTrash(): Promise<void>
  search(query: string): Promise<FilesFile[]>
  saveAs(id: string): Promise<boolean>
  open(id: string): Promise<void>
  reveal(id: string): Promise<void>
  refs(id: string): Promise<FilesReference[]>
}

export function emptyFilesDocument(): FilesDocument {
  return {
    schemaVersion: FILES_META_SCHEMA_VERSION,
    folders: [],
    files: [],
    trash: []
  }
}

export function isFilesId(value: unknown): value is string {
  return typeof value === 'string' && FILES_ID_PATTERN.test(value)
}

export function isFilesHash(value: unknown): value is string {
  return typeof value === 'string' && FILES_HASH_PATTERN.test(value)
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
const FORBIDDEN_NAME = /[<>:"/\\|?*\u0000-\u001f]/

/** Trim and validate a display name. Returns null when Windows would reject it. */
export function normalizeFilesName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim()
  if (!name || name.length > FILES_MAX_NAME_LENGTH) return null
  if (name === '.' || name === '..') return null
  if (FORBIDDEN_NAME.test(name)) return null
  if (name.endsWith('.') || name.endsWith(' ')) return null
  if (WINDOWS_RESERVED.test(name)) return null
  return name
}

export function filesExtension(name: string): string {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return ''
  const ext = name.slice(dot + 1).toLowerCase()
  if (!ext || ext.length > 16 || FORBIDDEN_NAME.test(ext)) return ''
  return ext
}

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  json: 'application/json',
  csv: 'text/csv',
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  ts: 'text/typescript',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  zip: 'application/zip',
  '7z': 'application/x-7z-compressed',
  rar: 'application/vnd.rar',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac'
}

export function guessFilesMime(nameOrExt: string): string {
  const value = nameOrExt.toLowerCase().replace(/^\./, '')
  const ext = value.includes('.') ? filesExtension(value) : value
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream'
}

export function isInlineSafeFilesMime(mime: string): boolean {
  return (
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime === 'application/pdf' ||
    mime.startsWith('text/plain') ||
    mime === 'text/markdown'
  )
}

export function filesStorageTier(size: number): FilesStorageTier {
  return size > FILES_NORMAL_MAX_BYTES ? 'lfs' : 'blob'
}

/** Which files get a raster thumbnail preview. */
export function filesThumbnailKind(
  mime: string,
  ext: string
): FilesThumbnailKind | null {
  const value = mime.toLowerCase()
  if (value.startsWith('image/')) return 'image'
  if (value.startsWith('video/')) return 'video'
  if (value === 'application/pdf' || ext.toLowerCase() === 'pdf') return 'pdf'
  return null
}

export function filesThumbnailProtocolUrl(id: string, hash: string): string {
  return `${FILES_THUMBNAIL_PROTOCOL_SCHEME}://asset/${id}?v=${encodeURIComponent(hash)}`
}

export function parseFilesThumbnailProtocolId(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== `${FILES_THUMBNAIL_PROTOCOL_SCHEME}:`) return null
    const id = url.pathname.replace(/^\/+/, '')
    return isFilesId(id) ? id : null
  } catch {
    return null
  }
}

/** Build the stable, workspace-relative reference consumed by other modules. */
export function filesRefPath(file: Pick<FilesFile, 'id' | 'ext'>): string {
  return `${FILES_REF_PREFIX}${file.id}${file.ext ? `.${file.ext}` : ''}`
}

/**
 * Extract the stable file id from a stored reference. The trailing extension is
 * decorative: renaming or replacing content never changes the id.
 */
export function parseFilesRefPath(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let path = value.trim()
  if (path.startsWith('./')) path = path.slice(2)
  if (!path.startsWith(FILES_REF_PREFIX)) return null
  const rest = path.slice(FILES_REF_PREFIX.length)
  const dot = rest.indexOf('.')
  const id = dot === -1 ? rest : rest.slice(0, dot)
  return isFilesId(id) ? id : null
}

export function filesProtocolUrl(id: string): string {
  return `${FILES_PROTOCOL_SCHEME}://asset/${id}`
}

export function parseFilesProtocolId(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== `${FILES_PROTOCOL_SCHEME}:`) return null
    const id = url.pathname.replace(/^\/+/, '')
    return isFilesId(id) ? id : null
  } catch {
    return null
  }
}

export function uniqueFilesName(
  used: Iterable<string>,
  name: string,
  kind: FilesEntryKind
): string {
  const taken = new Set<string>()
  for (const value of used) taken.add(value.toLowerCase())
  if (!taken.has(name.toLowerCase())) return name

  const ext = kind === 'file' ? filesExtension(name) : ''
  const rawStem = ext ? name.slice(0, -(ext.length + 1)) : name
  for (let index = 2; index < 10_000; index += 1) {
    const suffix = ` (${index})`
    const maxStem = Math.max(1, FILES_MAX_NAME_LENGTH - suffix.length - (ext ? ext.length + 1 : 0))
    const stem = rawStem.slice(0, maxStem).trimEnd() || 'file'
    const candidate = ext ? `${stem}${suffix}.${ext}` : `${stem}${suffix}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
  return `${rawStem.slice(0, 80)}-${Date.now()}`
}

function normalizeDate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback
  return date.toISOString()
}

interface NormalizedEntries {
  folders: FilesFolder[]
  files: FilesFile[]
}

function siblingKey(parentId: string | null): string {
  return parentId ?? ''
}

function entryDepth(byId: Map<string, FilesFolder>, folderId: string | null): number {
  let depth = 0
  let cursor = folderId
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    depth += 1
    cursor = byId.get(cursor)?.parentId ?? null
  }
  return depth
}

function normalizeEntries(
  rawFolders: unknown,
  rawFiles: unknown,
  now: string
): NormalizedEntries {
  const rawFolderList: FilesFolder[] = []
  const folderIds = new Set<string>()

  if (Array.isArray(rawFolders)) {
    for (const value of rawFolders) {
      if (!value || typeof value !== 'object') continue
      const raw = value as Record<string, unknown>
      if (!isFilesId(raw.id) || folderIds.has(raw.id)) continue
      const name = normalizeFilesName(raw.name)
      if (!name) continue
      const parentId =
        typeof raw.parentId === 'string' && raw.parentId !== raw.id ? raw.parentId : null
      folderIds.add(raw.id)
      rawFolderList.push({
        id: raw.id,
        parentId,
        name,
        createdAt: normalizeDate(raw.createdAt, now),
        updatedAt: normalizeDate(raw.updatedAt, now)
      })
    }
  }

  const byId = new Map(rawFolderList.map((folder) => [folder.id, folder]))
  for (const folder of rawFolderList) {
    let parentId = folder.parentId
    if (parentId && !byId.has(parentId)) parentId = null
    let cursor = parentId
    const seen = new Set<string>([folder.id])
    while (cursor) {
      if (seen.has(cursor)) {
        parentId = null
        break
      }
      seen.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? null
    }
    if (parentId && entryDepth(byId, parentId) >= FILES_MAX_DEPTH) parentId = null
    folder.parentId = parentId
  }

  const usedByParent = new Map<string, Set<string>>()
  const usedNames = (parentId: string | null): Set<string> => {
    const key = siblingKey(parentId)
    let set = usedByParent.get(key)
    if (!set) {
      set = new Set<string>()
      usedByParent.set(key, set)
    }
    return set
  }

  const folders: FilesFolder[] = []
  for (const folder of rawFolderList.slice(0, FILES_MAX_FOLDERS)) {
    const used = usedNames(folder.parentId)
    const name = uniqueFilesName(used, folder.name, 'folder')
    folder.name = name
    used.add(name.toLowerCase())
    folders.push(folder)
  }

  const files: FilesFile[] = []
  const fileIds = new Set<string>()
  if (Array.isArray(rawFiles)) {
    for (const value of rawFiles) {
      if (!value || typeof value !== 'object') continue
      const raw = value as Record<string, unknown>
      if (!isFilesId(raw.id) || fileIds.has(raw.id)) continue
      const name = normalizeFilesName(raw.name)
      if (!name) continue
      if (!isFilesHash(raw.hash)) continue
      const size =
        typeof raw.size === 'number' && Number.isFinite(raw.size) && raw.size >= 0
          ? Math.floor(raw.size)
          : -1
      if (size < 0 || size > FILES_MAX_FILE_BYTES) continue
      const scope: FilesScope = raw.scope === 'hidden' ? 'hidden' : 'library'
      const folderId =
        scope === 'hidden'
          ? null
          : typeof raw.folderId === 'string' && folderIds.has(raw.folderId)
            ? raw.folderId
            : null
      const ext = filesExtension(name)
      const mime =
        typeof raw.mime === 'string' && raw.mime.trim()
          ? raw.mime.trim().slice(0, 160)
          : guessFilesMime(ext)
      const tier =
        raw.tier === 'lfs' || raw.tier === 'blob' ? raw.tier : filesStorageTier(size)
      const createdAt = normalizeDate(raw.createdAt, now)
      const uploadedAt =
        typeof raw.uploadedAt === 'number' &&
        Number.isFinite(raw.uploadedAt) &&
        raw.uploadedAt >= 0
          ? Math.floor(raw.uploadedAt)
          : Math.floor(new Date(createdAt).getTime() / 1000)
      const used = usedNames(folderId)
      // Hidden attachment names never appear in the library tree, so they must
      // not force a visible sibling to be suffixed.
      const unique = scope === 'hidden' ? name : uniqueFilesName(used, name, 'file')
      if (scope !== 'hidden') used.add(unique.toLowerCase())
      fileIds.add(raw.id)
      files.push({
        id: raw.id,
        folderId,
        name: unique,
        ext: filesExtension(unique),
        mime,
        size,
        hash: raw.hash,
        tier,
        origin:
          raw.origin === 'import' ||
          raw.origin === 'paste' ||
          raw.origin === 'drop'
            ? raw.origin
            : 'upload',
        scope,
        orphanedAt:
          scope === 'hidden' &&
          typeof raw.orphanedAt === 'string' &&
          raw.orphanedAt.length > 0
            ? normalizeDate(raw.orphanedAt, now)
            : null,
        uploadedAt,
        createdAt,
        updatedAt: normalizeDate(raw.updatedAt, now)
      })
      if (files.length >= FILES_MAX_ENTRIES) break
    }
  }

  return { folders, files }
}

function normalizeTrash(raw: unknown, now: string): FilesTrashEntry[] {
  if (!Array.isArray(raw)) return []
  const entries: FilesTrashEntry[] = []
  for (const value of raw) {
    if (!value || typeof value !== 'object') continue
    const record = value as Record<string, unknown>
    if (!isFilesId(record.id)) continue
    const kind = record.kind === 'folder' ? 'folder' : record.kind === 'file' ? 'file' : null
    if (!kind) continue
    const snapshot = normalizeEntries(record.folders, record.files, now)
    if (snapshot.folders.length === 0 && snapshot.files.length === 0) continue
    entries.push({
      id: record.id,
      kind,
      parentId: typeof record.parentId === 'string' ? record.parentId : null,
      deletedAt: normalizeDate(record.deletedAt, now),
      folders: snapshot.folders,
      files: snapshot.files
    })
  }
  entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
  return entries.slice(0, FILES_TRASH_MAX_ENTRIES)
}

/**
 * Validate and repair a Files document. Invalid entries are dropped; duplicate
 * sibling names are suffixed; broken parent links become roots; parent cycles
 * are broken. A document from a newer Ditto is rejected instead of mangled.
 */
export function sanitizeFilesDocument(
  value: unknown,
  now = new Date().toISOString()
): FilesDocument {
  if (!value || typeof value !== 'object') return emptyFilesDocument()
  const raw = value as Record<string, unknown>
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > FILES_META_SCHEMA_VERSION) {
    throw new Error('Files document was created by a newer version of Ditto')
  }
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0
  if (version < 1 || version > FILES_META_SCHEMA_VERSION) {
    return emptyFilesDocument()
  }
  const entries = normalizeEntries(raw.folders, raw.files, now)
  return {
    schemaVersion: FILES_META_SCHEMA_VERSION,
    folders: entries.folders,
    files: entries.files,
    trash: normalizeTrash(raw.trash, now)
  }
}

export function pruneExpiredFilesTrash(
  document: FilesDocument,
  now = Date.now()
): { document: FilesDocument; removed: number } {
  const cutoff = now - FILES_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000
  const kept = document.trash.filter((entry) => {
    const time = new Date(entry.deletedAt).getTime()
    return !Number.isNaN(time) && time >= cutoff
  })
  const removed = document.trash.length - kept.length
  return {
    document: removed > 0 ? { ...document, trash: kept } : document,
    removed
  }
}

export function filesFolderPath(
  folders: readonly FilesFolder[],
  folderId: string | null
): string {
  if (!folderId) return ''
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const parts: string[] = []
  let cursor: string | null = folderId
  const seen = new Set<string>()
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor)
    const folder = byId.get(cursor)
    if (!folder) break
    parts.unshift(folder.name)
    cursor = folder.parentId
  }
  return parts.join('/')
}

export function buildFilesTree(document: FilesDocument): FilesTree {
  const visibleFiles = document.files.filter((file) => file.scope !== 'hidden')
  const filesByFolder = new Map<string, FilesFile[]>()
  for (const file of visibleFiles) {
    const key = siblingKey(file.folderId)
    const list = filesByFolder.get(key) ?? []
    list.push(file)
    filesByFolder.set(key, list)
  }

  const childrenByFolder = new Map<string, FilesFolder[]>()
  for (const folder of document.folders) {
    const key = siblingKey(folder.parentId)
    const list = childrenByFolder.get(key) ?? []
    list.push(folder)
    childrenByFolder.set(key, list)
  }

  const visited = new Set<string>()
  const build = (parentId: string | null, depth: number): FilesEntry[] => {
    if (depth > FILES_MAX_DEPTH) return []
    const folders = (childrenByFolder.get(siblingKey(parentId)) ?? []).slice()
    const files = (filesByFolder.get(siblingKey(parentId)) ?? []).slice()
    folders.sort((a, b) => a.name.localeCompare(b.name))
    files.sort((a, b) => a.name.localeCompare(b.name))
    const entries: FilesEntry[] = []
    for (const folder of folders) {
      if (visited.has(folder.id)) continue
      visited.add(folder.id)
      entries.push({
        id: folder.id,
        kind: 'folder',
        name: folder.name,
        parentId: folder.parentId,
        createdAt: folder.createdAt,
        updatedAt: folder.updatedAt,
        size: 0,
        ext: '',
        mime: '',
        hash: null,
        tier: null,
        uploadedAt: 0,
        children: build(folder.id, depth + 1)
      })
    }
    for (const file of files) {
      entries.push({
        id: file.id,
        kind: 'file',
        name: file.name,
        parentId: file.folderId,
        createdAt: file.createdAt,
        updatedAt: file.updatedAt,
        size: file.size,
        ext: file.ext,
        mime: file.mime,
        hash: file.hash,
        tier: file.tier,
        uploadedAt: file.uploadedAt,
        thumbnail: false
      })
    }
    return entries
  }

  return {
    entries: build(null, 0),
    totalFiles: visibleFiles.length,
    totalBytes: visibleFiles.reduce((sum, file) => sum + file.size, 0)
  }
}

export function flattenFilesEntries(entries: readonly FilesEntry[]): FilesEntry[] {
  const result: FilesEntry[] = []
  const walk = (list: readonly FilesEntry[]): void => {
    for (const entry of list) {
      result.push(entry)
      if (entry.children) walk(entry.children)
    }
  }
  walk(entries)
  return result
}

export function findFilesEntry(
  entries: readonly FilesEntry[],
  id: string
): FilesEntry | null {
  for (const entry of entries) {
    if (entry.id === id) return entry
    if (entry.children) {
      const found = findFilesEntry(entry.children, id)
      if (found) return found
    }
  }
  return null
}

export function searchFiles(document: FilesDocument, query: string): FilesFile[] {
  const needle = query.trim().toLowerCase()
  const visible = document.files.filter((file) => file.scope !== 'hidden')
  if (!needle) return visible.slice()
  return visible
    .filter((file) => {
      if (file.name.toLowerCase().includes(needle)) return true
      if (file.ext.toLowerCase() === needle) return true
      if (file.mime.toLowerCase().includes(needle)) return true
      return filesFolderPath(document.folders, file.folderId)
        .toLowerCase()
        .includes(needle)
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function totalFilesBytes(document: FilesDocument): number {
  let total = 0
  for (const file of document.files) total += file.size
  for (const entry of document.trash) {
    for (const file of entry.files) total += file.size
  }
  return total
}

export interface FilesLfsPointer {
  hash: string
  size: number
}

export function formatFilesLfsPointer(hash: string, size: number): string {
  return `version https://git-lfs.github.com/spec/v1\noid sha256:${hash}\nsize ${size}\n`
}

export function parseFilesLfsPointer(value: string): FilesLfsPointer | null {
  const lines = value.trim().split(/\r?\n/)
  if (lines[0] !== 'version https://git-lfs.github.com/spec/v1') return null
  let hash: string | null = null
  let size: number | null = null
  for (const line of lines.slice(1)) {
    if (line.startsWith('oid sha256:')) hash = line.slice('oid sha256:'.length)
    else if (line.startsWith('size ')) {
      const parsed = Number(line.slice('size '.length))
      if (Number.isFinite(parsed) && parsed >= 0) size = Math.floor(parsed)
    }
  }
  if (!isFilesHash(hash) || size === null) return null
  return { hash, size }
}
