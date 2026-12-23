import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import {
  NOTES_ARCHIVE_MAX_BYTES,
  NOTES_ARCHIVE_VERSION,
  NOTES_MAX_DEPTH,
  NOTES_MAX_ENTRIES,
  NOTES_MAX_FILE_BYTES,
  NOTES_MAX_META_BYTES,
  NOTES_META_DIR_NAME,
  NOTES_META_FILE_NAME,
  NOTES_META_SCHEMA_VERSION,
  isNotesArchive,
  isNotesFilePath,
  isSafeNotesSegment,
  isValidNotesIconId,
  normalizeNotesPath,
  sanitizeNotesCollectionFolders,
  sanitizeNotesPdfRefs,
  type NotesArchive,
  type NotesPdfRef
} from '../../shared/notes'
import {
  NOTES_COMMENTS_DIR_NAME,
  NOTES_COMMENTS_SCHEMA_VERSION,
  NOTES_MAX_COMMENTS_FILE_BYTES,
  NOTES_MAX_COMMENT_SIDECARS,
  isMarkdownNotesPath,
  isNotesCommentSidecarFileName,
  sanitizeNotesArchiveComments,
  sanitizeNotesComments,
  type NotesArchiveCommentSidecar
} from '../../shared/notes-comments'
import { notesCommentSidecarRelative } from './notes-comments'

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

async function pathExists(path: string): Promise<Awaited<ReturnType<typeof lstat>> | null> {
  return lstat(path).catch((error: unknown) => {
    if (isNodeError(error) && error.code === 'ENOENT') return null
    throw error
  })
}

function relativeTo(root: string, directory: string): string {
  if (directory === root) return ''
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  if (!directory.startsWith(prefix)) return ''
  return directory.slice(prefix.length).split(sep).join('/')
}

function inside(root: string, path: string): boolean {
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  return path === root || path.startsWith(prefix)
}

interface NotesMetadata {
  icons: Record<string, string>
  panel: { draftFolder: string | null }
  pdfRefs: NotesPdfRef[]
  collectionFolders: string[]
}

async function readCommentSidecars(
  root: string
): Promise<{ sidecars: NotesArchiveCommentSidecar[]; bytes: number }> {
  const metaDir = join(root, NOTES_META_DIR_NAME)
  const metaInfo = await pathExists(metaDir)
  if (!metaInfo || metaInfo.isSymbolicLink() || !metaInfo.isDirectory()) {
    return { sidecars: [], bytes: 0 }
  }
  const directory = join(root, NOTES_META_DIR_NAME, NOTES_COMMENTS_DIR_NAME)
  const dirInfo = await pathExists(directory)
  if (!dirInfo || dirInfo.isSymbolicLink() || !dirInfo.isDirectory()) {
    return { sidecars: [], bytes: 0 }
  }
  const entries = await readdir(directory, { withFileTypes: true })
  const sidecars: NotesArchiveCommentSidecar[] = []
  let bytes = 0
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink()) continue
    if (!isNotesCommentSidecarFileName(entry.name)) continue
    if (sidecars.length >= NOTES_MAX_COMMENT_SIDECARS) {
      throw new Error('Notes contain too many Markdown comment sidecars')
    }
    const file = join(directory, entry.name)
    const info = await lstat(file)
    if (info.size > NOTES_MAX_COMMENTS_FILE_BYTES) {
      throw new Error('A Markdown comment sidecar is too large')
    }
    const raw = await readFile(file, 'utf8')
    bytes += Buffer.byteLength(raw, 'utf8')
    if (bytes > NOTES_ARCHIVE_MAX_BYTES) {
      throw new Error('Notes exceed the 25 MB export limit')
    }
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
      const record = parsed as Record<string, unknown>
      if (record.schemaVersion !== NOTES_COMMENTS_SCHEMA_VERSION) continue
      if (!isMarkdownNotesPath(record.notePath)) continue
      if (notesCommentSidecarRelative(record.notePath) !== `${NOTES_META_DIR_NAME}/${NOTES_COMMENTS_DIR_NAME}/${entry.name}`) {
        continue
      }
      const comments = sanitizeNotesComments(record.comments)
      if (!comments.length) continue
      sidecars.push({ notePath: record.notePath, comments })
    } catch (error) {
      console.warn('[ditto] notes comments could not be read for export', error)
    }
  }
  return { sidecars, bytes }
}

async function readMetadata(root: string): Promise<NotesMetadata> {
  const empty: NotesMetadata = {
    icons: {},
    panel: { draftFolder: null },
    pdfRefs: [],
    collectionFolders: []
  }
  const directory = join(root, NOTES_META_DIR_NAME)
  const dirInfo = await pathExists(directory)
  if (!dirInfo || dirInfo.isSymbolicLink() || !dirInfo.isDirectory()) return empty

  const metaPath = join(directory, NOTES_META_FILE_NAME)
  const metaInfo = await pathExists(metaPath)
  if (!metaInfo || metaInfo.isSymbolicLink() || !metaInfo.isFile()) return empty
  if (metaInfo.size > NOTES_MAX_META_BYTES) return empty

  let raw: string
  try {
    raw = await readFile(metaPath, 'utf8')
  } catch (error) {
    console.warn('[ditto] notes metadata could not be read for export', error)
    return empty
  }
  if (Buffer.byteLength(raw, 'utf8') > NOTES_MAX_META_BYTES) return empty

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return empty
    const record = parsed as Record<string, unknown>
    if (record.schemaVersion !== NOTES_META_SCHEMA_VERSION) return empty
    if (!record.icons || typeof record.icons !== 'object' || Array.isArray(record.icons)) {
      return empty
    }
    const icons: Record<string, string> = {}
    for (const [path, iconId] of Object.entries(record.icons as Record<string, unknown>)) {
      if (normalizeNotesPath(path) === null) continue
      if (!isValidNotesIconId(iconId)) continue
      icons[path] = iconId
    }
    let draftFolder: string | null = null
    const panel =
      record.panel && typeof record.panel === 'object' && !Array.isArray(record.panel)
        ? (record.panel as Record<string, unknown>)
        : null
    if (panel && typeof panel.draftFolder === 'string') {
      const normalized = normalizeNotesPath(panel.draftFolder, { allowRoot: true })
      draftFolder = normalized ? normalized : null
    }
    return {
      icons,
      panel: { draftFolder },
      pdfRefs: sanitizeNotesPdfRefs(record.pdfRefs),
      collectionFolders: sanitizeNotesCollectionFolders(record.collectionFolders)
    }
  } catch {
    return empty
  }
}

/**
 * Read a native notes root into a portable payload. Hidden entries, symlinks
 * and non-Markdown files are skipped, mirroring what the tree can display.
 * Returns null when the notes folder does not exist.
 */
export async function exportNotesArchive(rootPath: string): Promise<NotesArchive | null> {
  const root = resolve(rootPath)
  const rootInfo = await pathExists(root)
  if (!rootInfo) return null
  if (rootInfo.isSymbolicLink()) throw new Error('The notes folder must not be a symbolic link')
  if (!rootInfo.isDirectory()) throw new Error('The notes path is not a folder')

  const folders: string[] = []
  const files: NotesArchive['files'] = []
  let totalBytes = 0
  let entryCount = 0

  const walk = async (directory: string, depth: number): Promise<void> => {
    if (depth > NOTES_MAX_DEPTH) throw new Error('Notes folder is nested too deeply')
    const dirents = await readdir(directory, { withFileTypes: true })
    for (const dirent of dirents) {
      if (dirent.name.startsWith('.')) continue
      if (!isSafeNotesSegment(dirent.name)) continue
      if (dirent.isSymbolicLink()) continue

      entryCount += 1
      if (entryCount > NOTES_MAX_ENTRIES) {
        throw new Error('Notes folder contains too many entries')
      }

      const absolute = join(directory, dirent.name)
      const relative = relativeTo(root, absolute)
      if (dirent.isDirectory()) {
        folders.push(relative)
        await walk(absolute, depth + 1)
        continue
      }
      if (!dirent.isFile() || !isNotesFilePath(dirent.name)) continue

      const info = await stat(absolute)
      if (info.size > NOTES_MAX_FILE_BYTES) {
        throw new Error(`Note exceeds the 5 MB limit: ${relative}`)
      }
      const raw = await readFile(absolute, 'utf8')
      if (raw.includes('\u0000')) throw new Error(`Note is not a text file: ${relative}`)
      const content = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
      totalBytes += Buffer.byteLength(content, 'utf8')
      if (totalBytes > NOTES_ARCHIVE_MAX_BYTES) {
        throw new Error('Notes exceed the 25 MB export limit')
      }
      files.push({ path: relative, content, mtimeMs: info.mtimeMs })
    }
  }

  await walk(root, 0)
  folders.sort((a, b) => a.localeCompare(b))
  files.sort((a, b) => a.path.localeCompare(b.path))
  const metadata = await readMetadata(root)
  const commentData = await readCommentSidecars(root)
  totalBytes += commentData.bytes
  if (totalBytes > NOTES_ARCHIVE_MAX_BYTES) {
    throw new Error('Notes exceed the 25 MB export limit')
  }

  return {
    version: NOTES_ARCHIVE_VERSION,
    folders,
    files,
    icons: metadata.icons,
    panel: metadata.panel,
    pdfRefs: metadata.pdfRefs,
    ...(metadata.collectionFolders.length
      ? { collectionFolders: metadata.collectionFolders }
      : {}),
    ...(commentData.sidecars.length ? { comments: commentData.sidecars } : {})
  }
}

/**
 * Replace the native notes root with a snapshot. Files are staged in a sibling
 * directory and swapped with rename; the previous directory is restored if the
 * swap fails. The caller is responsible for any higher-level backup.
 */
export async function importNotesArchive(rootPath: string, value: unknown): Promise<void> {
  if (!isNotesArchive(value)) throw new Error('Notes snapshot is invalid')
  const archive = value
  const root = resolve(rootPath)
  const parent = dirname(root)
  await mkdir(parent, { recursive: true })

  let totalBytes = 0
  for (const file of archive.files) {
    totalBytes += Buffer.byteLength(file.content, 'utf8')
    if (totalBytes > NOTES_ARCHIVE_MAX_BYTES) {
      throw new Error('Notes snapshot exceeds the 25 MB limit')
    }
  }
  const commentSidecars = (sanitizeNotesArchiveComments(archive.comments ?? []) ?? []).map(
    (sidecar) => {
      const relative = notesCommentSidecarRelative(sidecar.notePath)
      const serialized = JSON.stringify(
        {
          schemaVersion: NOTES_COMMENTS_SCHEMA_VERSION,
          notePath: sidecar.notePath,
          comments: sidecar.comments
        },
        null,
        2
      )
      totalBytes += Buffer.byteLength(serialized, 'utf8')
      if (totalBytes > NOTES_ARCHIVE_MAX_BYTES) {
        throw new Error('Notes snapshot exceeds the 25 MB limit')
      }
      return { relative, serialized }
    }
  )

  const temp = join(parent, `.notes-import-${randomUUID()}`)
  const previous = join(parent, `.notes-previous-${randomUUID()}`)
  let movedPrevious = false

  try {
    await mkdir(temp, { recursive: true })

    for (const folder of [...archive.folders].sort((a, b) => a.length - b.length)) {
      if (normalizeNotesPath(folder) !== folder) throw new Error(`Invalid folder path: ${folder}`)
      const absolute = resolve(temp, ...folder.split('/'))
      if (!inside(temp, absolute)) throw new Error('Notes folder escapes the import root')
      await mkdir(absolute, { recursive: true })
    }

    for (const file of archive.files) {
      if (normalizeNotesPath(file.path) !== file.path || !isNotesFilePath(file.path)) {
        throw new Error(`Invalid note path: ${file.path}`)
      }
      const absolute = resolve(temp, ...file.path.split('/'))
      if (!inside(temp, absolute)) throw new Error('Note escapes the import root')
      await mkdir(dirname(absolute), { recursive: true })
      await writeFile(absolute, file.content, 'utf8')
      if (typeof file.mtimeMs === 'number' && Number.isFinite(file.mtimeMs)) {
        const date = new Date(file.mtimeMs)
        if (!Number.isNaN(date.getTime())) {
          await utimes(absolute, date, date).catch(() => undefined)
        }
      }
    }

    for (const sidecar of commentSidecars) {
      const absolute = resolve(temp, ...sidecar.relative.split('/'))
      if (!inside(temp, absolute)) throw new Error('Comment sidecar escapes the import root')
      await mkdir(dirname(absolute), { recursive: true })
      await writeFile(absolute, sidecar.serialized, 'utf8')
    }

    const icons = archive.icons
    const panel = archive.panel ?? { draftFolder: null }
    const pdfRefs = sanitizeNotesPdfRefs(archive.pdfRefs)
    const collectionFolders = sanitizeNotesCollectionFolders(archive.collectionFolders)
    if (
      Object.keys(icons).length > 0 ||
      panel.draftFolder ||
      pdfRefs.length > 0 ||
      collectionFolders.length > 0
    ) {
      const metaDir = join(temp, NOTES_META_DIR_NAME)
      await mkdir(metaDir, { recursive: true })
      await writeFile(
        join(metaDir, NOTES_META_FILE_NAME),
        `${JSON.stringify(
          { schemaVersion: NOTES_META_SCHEMA_VERSION, icons, panel, pdfRefs, collectionFolders },
          null,
          2
        )}\n`,
        'utf8'
      )
    }

    const current = await pathExists(root)
    if (current?.isSymbolicLink()) {
      throw new Error('The notes folder must not be a symbolic link')
    }
    if (current) {
      await rename(root, previous)
      movedPrevious = true
    }
    try {
      await rename(temp, root)
    } catch (error) {
      if (movedPrevious) await rename(previous, root).catch(() => undefined)
      throw error
    }
    if (movedPrevious) {
      await rm(previous, { recursive: true, force: true }).catch((error) => {
        console.warn('[ditto] previous notes folder could not be removed', error)
      })
    }
  } catch (error) {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
}
