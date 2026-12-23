import { randomUUID } from 'node:crypto'
import type { Stats } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { FILES_ID_PATTERN } from '../../shared/files'
import {
  NOTES_DIR_NAME,
  NOTES_MAX_DEPTH,
  NOTES_MAX_ENTRIES,
  NOTES_MAX_FILE_BYTES,
  NOTES_MAX_META_BYTES,
  NOTES_MAX_PDF_REFS,
  NOTES_META_DIR_NAME,
  NOTES_META_FILE_NAME,
  NOTES_META_SCHEMA_VERSION,
  canMoveNotesEntry,
  countNotesFiles,
  ensureNotesFileExtension,
  isNotesFilePath,
  isSafeNotesSegment,
  isValidNotesIconId,
  joinNotesPath,
  findNotesEntry,
  normalizeNotesName,
  normalizeNotesPath,
  notesBaseName,
  notesFileExtension,
  notesParentPath,
  sanitizeNotesCollectionFolders,
  sanitizeNotesPdfRefs,
  sortNotesEntries,
  type NotesEntry,
  type NotesFile,
  type NotesPanelConfig,
  type NotesPdfRef,
  type NotesTree,
  type NotesWriteResult
} from '../../shared/notes'
import { normalizeNotesTags } from '../../shared/notes-tags'
import {
  NOTES_COMMENTS_DIR_NAME,
  NOTES_COMMENTS_SCHEMA_VERSION,
  NOTES_MAX_COMMENTS_FILE_BYTES,
  NOTES_MAX_COMMENTS_PER_NOTE,
  isMarkdownNotesPath,
  isNotesCommentId,
  isNotesCommentSidecarFileName,
  normalizeNotesCommentInput,
  normalizeNotesCommentPatch,
  sanitizeNotesComments,
  type NotesComment,
  type NotesCommentMutation
} from '../../shared/notes-comments'
import { notesCommentSidecarRelative } from './notes-comments'

interface NotesMetaFile {
  schemaVersion: number
  icons: Record<string, string>
  panel: NotesPanelConfig
  pdfRefs: NotesPdfRef[]
  collectionFolders: string[]
}

interface NotesStoreOptions {
  /** Resolved lazily so a workspace switch is picked up without re-creating the store. */
  getWorkspaceRoot: () => string
  /** Injected from Electron so deletes go to the OS recycle bin. */
  trashItem?: (absolutePath: string) => Promise<void>
  /** Touch the workspace manifest so folder-cloud sync sees native note changes. */
  onNotesChanged?: () => Promise<void> | void
  /** Notify renderer windows after a Markdown comment sidecar changes. */
  onCommentsChanged?: (path: string) => void
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

/**
 * Native Markdown file store for the Notes module.
 *
 * - root: `<workspace>/notes/`
 * - only `.md` / `.markdown` files are listed
 * - hidden names, symlinks, absolute paths and `..` are rejected
 * - writes are temp-file + rename and can detect external modification by mtime
 * - deletes are delegated to the OS recycle bin when available
 */
export class NotesStore {
  private readonly getWorkspaceRoot: () => string
  private readonly trashItem?: (absolutePath: string) => Promise<void>
  private readonly onNotesChanged?: () => Promise<void> | void
  private readonly onCommentsChanged?: (path: string) => void

  constructor(options: NotesStoreOptions) {
    this.getWorkspaceRoot = options.getWorkspaceRoot
    this.trashItem = options.trashItem
    this.onNotesChanged = options.onNotesChanged
    this.onCommentsChanged = options.onCommentsChanged
  }

  private async notifyChanged(): Promise<void> {
    try {
      await this.onNotesChanged?.()
    } catch (error) {
      console.warn('[ditto] notes change could not touch the workspace manifest', error)
    }
  }

  private notesRoot(): string {
    return join(this.getWorkspaceRoot(), NOTES_DIR_NAME)
  }

  private async ensureRoot(): Promise<string> {
    const root = this.notesRoot()
    const info = await lstat(root).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (info) {
      if (info.isSymbolicLink()) throw new Error('The notes folder must not be a symbolic link')
      if (!info.isDirectory()) throw new Error('The notes path is not a folder')
      return root
    }
    await mkdir(root, { recursive: true })
    return root
  }

  private absolutePath(relativePath: string): string {
    const root = this.notesRoot()
    const absolute = resolve(root, ...relativePath.split('/'))
    const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`
    if (absolute !== root && !absolute.startsWith(rootPrefix)) {
      throw new Error('Notes path escapes the notes folder')
    }
    return absolute
  }

  private requirePath(value: unknown, allowRoot = false): string {
    const path = normalizeNotesPath(value, { allowRoot })
    if (path === null) throw new Error('Invalid notes path')
    if (!allowRoot && !path) throw new Error('Invalid notes path')
    return path
  }

  /**
   * Reject symlinked components so a link inside the notes folder can never
   * point outside the workspace. Missing components are allowed when the caller
   * is about to create them.
   */
  private async assertNoSymlink(relativePath: string, allowMissing = false): Promise<void> {
    if (!relativePath) return
    const segments = relativePath.split('/')
    let current = ''
    for (const segment of segments) {
      current = current ? `${current}/${segment}` : segment
      const info = await lstat(this.absolutePath(current)).catch((error: unknown) => {
        if (isNodeError(error) && error.code === 'ENOENT') return null
        throw error
      })
      if (!info) {
        if (allowMissing) return
        throw new Error(`Notes path not found: ${relativePath}`)
      }
      if (info.isSymbolicLink()) {
        throw new Error('Symbolic links are not supported inside the notes folder')
      }
    }
  }

  private async folderInfo(relativePath: string): Promise<Stats> {
    await this.assertNoSymlink(relativePath)
    const info = await lstat(this.absolutePath(relativePath))
    if (!info.isDirectory()) throw new Error(`Not a folder: ${relativePath}`)
    return info
  }

  private entry(
    relativePath: string,
    info: Stats,
    children?: NotesEntry[],
    iconId: string | null = null
  ): NotesEntry {
    return {
      path: relativePath,
      name: notesBaseName(relativePath),
      kind: children ? 'folder' : 'file',
      updatedAt: info.mtime.toISOString(),
      mtimeMs: info.mtimeMs,
      size: info.size,
      iconId,
      ...(children ? { children } : {})
    }
  }

  private async readFileAt(relativePath: string): Promise<NotesFile> {
    const absolute = this.absolutePath(relativePath)
    const info = await stat(absolute).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') {
        throw new Error(`Note not found: ${relativePath}`)
      }
      throw error
    })
    if (!info.isFile()) throw new Error(`Not a file: ${relativePath}`)
    if (info.size > NOTES_MAX_FILE_BYTES) throw new Error('Note exceeds the 5 MB limit')

    const raw = await readFile(absolute, 'utf8')
    if (raw.includes('\u0000')) throw new Error('Note is not a text file')
    const content = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
    return {
      path: relativePath,
      name: notesBaseName(relativePath),
      content,
      updatedAt: info.mtime.toISOString(),
      mtimeMs: info.mtimeMs,
      size: info.size
    }
  }

  private async writeAtomic(absolute: string, content: string): Promise<void> {
    const tempPath = `${absolute}.${randomUUID()}.tmp`
    await writeFile(tempPath, content, 'utf8')
    try {
      await rename(tempPath, absolute)
    } catch {
      // Windows can reject replacing an existing target; copy is the fallback.
      await copyFile(tempPath, absolute)
      await rm(tempPath, { force: true })
    }
  }

  private metaDir(): string {
    return join(this.notesRoot(), NOTES_META_DIR_NAME)
  }

  private metaPath(): string {
    return join(this.metaDir(), NOTES_META_FILE_NAME)
  }

  private emptyMeta(): NotesMetaFile {
    return {
      schemaVersion: NOTES_META_SCHEMA_VERSION,
      icons: {},
      panel: { draftFolder: null },
      pdfRefs: [],
      collectionFolders: []
    }
  }

  private async readMeta(): Promise<NotesMetaFile> {
    try {
      await this.ensureRoot()
      await this.assertNoSymlink(`${NOTES_META_DIR_NAME}/${NOTES_META_FILE_NAME}`, true)
      const raw = await readFile(this.metaPath(), 'utf8')
      if (Buffer.byteLength(raw, 'utf8') > NOTES_MAX_META_BYTES) return this.emptyMeta()
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') return this.emptyMeta()
      const record = parsed as Record<string, unknown>
      if (record.schemaVersion !== NOTES_META_SCHEMA_VERSION) return this.emptyMeta()
      const source = record.icons
      if (!source || typeof source !== 'object') return this.emptyMeta()

      const icons: Record<string, string> = {}
      for (const [path, iconId] of Object.entries(source as Record<string, unknown>)) {
        if (normalizeNotesPath(path) === null) continue
        if (!isValidNotesIconId(iconId)) continue
        icons[path] = iconId
      }

      let draftFolder: string | null = null
      const panelRaw =
        record.panel && typeof record.panel === 'object' && !Array.isArray(record.panel)
          ? (record.panel as Record<string, unknown>)
          : null
      if (panelRaw && typeof panelRaw.draftFolder === 'string') {
        const normalized = normalizeNotesPath(panelRaw.draftFolder, { allowRoot: true })
        draftFolder = normalized ? normalized : null
      }

      return {
        schemaVersion: NOTES_META_SCHEMA_VERSION,
        icons,
        panel: { draftFolder },
        pdfRefs: sanitizeNotesPdfRefs(record.pdfRefs),
        collectionFolders: sanitizeNotesCollectionFolders(record.collectionFolders)
      }
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') return this.emptyMeta()
      console.warn('[ditto] notes metadata could not be read', error)
      return this.emptyMeta()
    }
  }

  private async writeMeta(meta: NotesMetaFile): Promise<void> {
    await this.ensureRoot()
    const directory = this.metaDir()
    const info = await lstat(directory).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (info) {
      if (info.isSymbolicLink()) throw new Error('The Notes metadata folder must not be a link')
      if (!info.isDirectory()) throw new Error('The Notes metadata path is not a folder')
    } else {
      await mkdir(directory, { recursive: true })
    }
    await this.assertNoSymlink(`${NOTES_META_DIR_NAME}/${NOTES_META_FILE_NAME}`, true)

    const serialized = JSON.stringify(meta, null, 2)
    if (Buffer.byteLength(serialized, 'utf8') > NOTES_MAX_META_BYTES) {
      throw new Error('Notes metadata exceeds the 2 MB limit')
    }
    await this.writeAtomic(this.metaPath(), serialized)
  }

  async resolvePath(path: unknown): Promise<string> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    await this.assertNoSymlink(relativePath)
    await lstat(this.absolutePath(relativePath))
    return this.absolutePath(relativePath)
  }

  async setIcon(path: unknown, iconId: unknown): Promise<NotesEntry> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    const value = iconId === null || iconId === '' ? null : iconId
    if (value !== null && !isValidNotesIconId(value)) {
      throw new Error('Invalid icon id')
    }

    await this.assertNoSymlink(relativePath)
    const info = await lstat(this.absolutePath(relativePath))
    if (!info.isFile() && !info.isDirectory()) throw new Error('Unsupported notes entry')

    const meta = await this.readMeta()
    if (value) meta.icons[relativePath] = value
    else delete meta.icons[relativePath]
    await this.writeMeta(meta)
    await this.notifyChanged()

    return this.entry(
      relativePath,
      info,
      info.isDirectory() ? await this.childrenOf(relativePath) : undefined,
      value
    )
  }

  async panelConfig(): Promise<NotesPanelConfig> {
    const meta = await this.readMeta()
    return { ...meta.panel }
  }

  /**
   * Adds a tree reference to a Files PDF. The PDF itself is never copied; the
   * reference lives in the notes metadata so it travels with the Workspace.
   */
  async addPdfRef(
    fileId: unknown,
    name: unknown,
    parentPath: unknown
  ): Promise<NotesPdfRef> {
    await this.ensureRoot()
    if (typeof fileId !== 'string' || !FILES_ID_PATTERN.test(fileId)) {
      throw new Error('Invalid Files id')
    }
    const displayName = typeof name === 'string' ? name.trim() : ''
    if (!displayName || displayName.length > 256) throw new Error('Invalid PDF name')
    const parent = this.requirePath(parentPath ?? '', true)
    if (parent) await this.folderInfo(parent)

    const meta = await this.readMeta()
    const existing = meta.pdfRefs.find(
      (ref) => ref.fileId === fileId && ref.parentPath === parent
    )
    if (existing) {
      if (existing.name === displayName) return existing
      existing.name = displayName
      await this.writeMeta(meta)
      await this.notifyChanged()
      return existing
    }
    if (meta.pdfRefs.length >= NOTES_MAX_PDF_REFS) {
      throw new Error(`Notes can reference at most ${NOTES_MAX_PDF_REFS} PDFs`)
    }

    const ref: NotesPdfRef = {
      id: randomUUID(),
      fileId,
      name: displayName,
      parentPath: parent,
      iconId: null,
      createdAt: Date.now(),
      tags: []
    }
    meta.pdfRefs.push(ref)
    await this.writeMeta(meta)
    await this.notifyChanged()
    return ref
  }

  /** Moves a reference to another folder and/or changes its icon. */
  async updatePdfRef(id: unknown, patch: unknown): Promise<NotesPdfRef> {
    await this.ensureRoot()
    if (typeof id !== 'string' || !id) throw new Error('Invalid reference id')
    const raw =
      patch && typeof patch === 'object' && !Array.isArray(patch)
        ? (patch as Record<string, unknown>)
        : {}
    const meta = await this.readMeta()
    const ref = meta.pdfRefs.find((item) => item.id === id)
    if (!ref) throw new Error('Notes PDF reference not found')

    if ('parentPath' in raw) {
      const parent = this.requirePath(raw.parentPath ?? '', true)
      if (parent) await this.folderInfo(parent)
      ref.parentPath = parent
    }
    if ('iconId' in raw) {
      const value = raw.iconId === null || raw.iconId === '' ? null : raw.iconId
      if (value !== null && !isValidNotesIconId(value)) throw new Error('Invalid icon id')
      ref.iconId = value
    }
    if ('tags' in raw) {
      ref.tags = normalizeNotesTags(raw.tags)
    }
    await this.writeMeta(meta)
    await this.notifyChanged()
    return ref
  }

  async removePdfRef(id: unknown): Promise<void> {
    if (typeof id !== 'string' || !id) throw new Error('Invalid reference id')
    const meta = await this.readMeta()
    const next = meta.pdfRefs.filter((ref) => ref.id !== id)
    if (next.length === meta.pdfRefs.length) return
    meta.pdfRefs = next
    await this.writeMeta(meta)
    await this.notifyChanged()
  }

  /** Stored in `notes/.ditto/notes.json`; the renderer only sends validated paths. */
  async setPanelConfig(value: unknown): Promise<NotesPanelConfig> {
    const raw =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {}
    let draftFolder: string | null = null
    if (typeof raw.draftFolder === 'string' && raw.draftFolder.trim()) {
      const normalized = normalizeNotesPath(raw.draftFolder, { allowRoot: true })
      if (normalized === null) throw new Error('Invalid draft folder')
      draftFolder = normalized || null
    }
    const meta = await this.readMeta()
    meta.panel = { draftFolder }
    await this.writeMeta(meta)
    return { ...meta.panel }
  }

  /** Marks or unmarks a folder as a card collection in the notes sidecar. */
  async setCollectionFolder(path: unknown, enabled: unknown): Promise<string[]> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    await this.assertNoSymlink(relativePath)
    const info = await lstat(this.absolutePath(relativePath))
    if (!info.isDirectory()) throw new Error('Only folders can be collections')
    const meta = await this.readMeta()
    const folders = new Set(meta.collectionFolders)
    if (enabled) folders.add(relativePath)
    else folders.delete(relativePath)
    meta.collectionFolders = sanitizeNotesCollectionFolders([...folders])
    await this.writeMeta(meta)
    await this.notifyChanged()
    return meta.collectionFolders
  }

  private async remapIcons(source: string, target: string): Promise<string | null> {
    const meta = await this.readMeta()
    const icons: Record<string, string> = {}
    let changed =
      meta.pdfRefs.some(
        (ref) => ref.parentPath === source || ref.parentPath.startsWith(`${source}/`)
      ) || false
    const pdfRefs = meta.pdfRefs.map((ref) => {
      if (ref.parentPath === source) return { ...ref, parentPath: target }
      if (ref.parentPath.startsWith(`${source}/`)) {
        return { ...ref, parentPath: `${target}${ref.parentPath.slice(source.length)}` }
      }
      return ref
    })
    const collectionFolders = new Set<string>()
    for (const folder of meta.collectionFolders) {
      if (folder === source) {
        collectionFolders.add(target)
        changed = true
      } else if (folder.startsWith(`${source}/`)) {
        collectionFolders.add(`${target}${folder.slice(source.length)}`)
        changed = true
      } else {
        collectionFolders.add(folder)
      }
    }
    for (const [key, value] of Object.entries(meta.icons)) {
      if (key === source) {
        icons[target] = value
        changed = true
      } else if (key.startsWith(`${source}/`)) {
        icons[`${target}${key.slice(source.length)}`] = value
        changed = true
      } else {
        icons[key] = value
      }
    }
    if (!changed) return meta.icons[target] ?? null
    const next: NotesMetaFile = {
      schemaVersion: NOTES_META_SCHEMA_VERSION,
      icons,
      panel: meta.panel,
      pdfRefs,
      collectionFolders: sanitizeNotesCollectionFolders([...collectionFolders])
    }
    try {
      await this.writeMeta(next)
    } catch (error) {
      console.warn('[ditto] notes icons could not be remapped', error)
    }
    return next.icons[target] ?? null
  }

  private async clearIcons(path: string): Promise<void> {
    const meta = await this.readMeta()
    const icons: Record<string, string> = {}
    let changed = false
    for (const [key, value] of Object.entries(meta.icons)) {
      if (key === path || key.startsWith(`${path}/`)) {
        changed = true
      } else {
        icons[key] = value
      }
    }
    const pdfRefs = meta.pdfRefs.filter(
      (ref) => ref.parentPath !== path && !ref.parentPath.startsWith(`${path}/`)
    )
    if (pdfRefs.length !== meta.pdfRefs.length) changed = true
    const collectionFolders = meta.collectionFolders.filter(
      (folder) => folder !== path && !folder.startsWith(`${path}/`)
    )
    if (collectionFolders.length !== meta.collectionFolders.length) changed = true
    if (!changed) return
    try {
      await this.writeMeta({
        schemaVersion: NOTES_META_SCHEMA_VERSION,
        icons,
        panel: meta.panel,
        pdfRefs,
        collectionFolders
      })
    } catch (error) {
      console.warn('[ditto] notes icons could not be cleaned up', error)
    }
  }

  async list(): Promise<NotesTree> {
    const root = await this.ensureRoot()
    let entryCount = 0
    const meta = await this.readMeta()

    const walk = async (directory: string, depth: number): Promise<NotesEntry[]> => {
      if (depth > NOTES_MAX_DEPTH) throw new Error('Notes folder is nested too deeply')
      const dirents = await readdir(directory, { withFileTypes: true })
      const entries: NotesEntry[] = []

      for (const dirent of dirents) {
        if (dirent.name.startsWith('.')) continue
        if (!isSafeNotesSegment(dirent.name)) continue
        if (dirent.isSymbolicLink()) continue

        entryCount += 1
        if (entryCount > NOTES_MAX_ENTRIES) {
          throw new Error('Notes folder contains too many entries')
        }

        const absolute = join(directory, dirent.name)
        const relative = joinNotesPath(
          relativePathOf(root, directory),
          dirent.name
        )

        if (dirent.isDirectory()) {
          const info = await lstat(absolute)
          const children = await walk(absolute, depth + 1)
          entries.push(this.entry(relative, info, children, meta.icons[relative] ?? null))
          continue
        }

        if (!dirent.isFile() || !isNotesFilePath(dirent.name)) continue
        const info = await stat(absolute)
        entries.push(this.entry(relative, info, undefined, meta.icons[relative] ?? null))
      }

      return sortNotesEntries(entries)
    }

    const entries = await walk(root, 0)
    return {
      entries,
      totalFiles: countNotesFiles(entries),
      pdfRefs: meta.pdfRefs,
      collectionFolders: meta.collectionFolders
    }
  }

  async read(path: unknown): Promise<NotesFile> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    if (!isNotesFilePath(relativePath)) throw new Error('Only Markdown notes can be opened')
    await this.assertNoSymlink(relativePath)
    return this.readFileAt(relativePath)
  }

  async write(
    path: unknown,
    content: unknown,
    expectedMtimeMs?: unknown
  ): Promise<NotesWriteResult> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    if (!isNotesFilePath(relativePath)) throw new Error('Only Markdown notes can be saved')
    if (typeof content !== 'string') throw new Error('Note content must be a string')
    if (Buffer.byteLength(content, 'utf8') > NOTES_MAX_FILE_BYTES) {
      throw new Error('Note exceeds the 5 MB limit')
    }

    await this.assertNoSymlink(relativePath, true)
    const expected =
      typeof expectedMtimeMs === 'number' && Number.isFinite(expectedMtimeMs)
        ? expectedMtimeMs
        : null

    const absolute = this.absolutePath(relativePath)
    const current = await stat(absolute).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })

    if (current && !current.isFile()) throw new Error(`Not a file: ${relativePath}`)

    if (!current && expected !== null) {
      return { status: 'missing' }
    }

    if (current && expected !== null && Math.abs(current.mtimeMs - expected) > 1) {
      return { status: 'conflict' }
    }

    const parentPath = notesParentPath(relativePath)
    if (parentPath) {
      await this.folderInfo(parentPath)
    }

    await this.writeAtomic(absolute, content)
    await this.notifyChanged()
    return { status: 'saved', file: await this.readFileAt(relativePath) }
  }

  private commentsDirRelative(): string {
    return `${NOTES_META_DIR_NAME}/${NOTES_COMMENTS_DIR_NAME}`
  }

  private commentSidecarRelative(notePath: string): string {
    return notesCommentSidecarRelative(notePath)
  }

  private requireCommentNotePath(value: unknown): string {
    const notePath = this.requirePath(value)
    if (!isMarkdownNotesPath(notePath)) {
      throw new Error('Comments are only available for Markdown notes')
    }
    return notePath
  }

  private async requireExistingMarkdownNote(value: unknown): Promise<string> {
    await this.ensureRoot()
    const notePath = this.requireCommentNotePath(value)
    await this.assertNoSymlink(notePath)
    const info = await lstat(this.absolutePath(notePath))
    if (!info.isFile()) throw new Error(`Note not found: ${notePath}`)
    return notePath
  }

  private async ensureCommentsDirectory(): Promise<void> {
    await this.ensureRoot()
    const dir = this.commentsDirRelative()
    await this.assertNoSymlink(NOTES_META_DIR_NAME, true)
    await mkdir(this.absolutePath(dir), { recursive: true })
    await this.assertNoSymlink(dir)
  }

  private async readCommentsFile(notePath: string): Promise<NotesComment[]> {
    const sidecar = this.commentSidecarRelative(notePath)
    await this.assertNoSymlink(sidecar, true)
    let raw: string
    try {
      raw = await readFile(this.absolutePath(sidecar), 'utf8')
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') return []
      throw error
    }
    if (Buffer.byteLength(raw, 'utf8') > NOTES_MAX_COMMENTS_FILE_BYTES) {
      throw new Error('Notes comments exceed the 512 KB limit')
    }
    if (raw.includes('\u0000')) throw new Error('Notes comments are not a text file')
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new Error('Notes comments file is not valid JSON')
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Notes comments file is invalid')
    }
    const record = parsed as Record<string, unknown>
    if (record.schemaVersion !== NOTES_COMMENTS_SCHEMA_VERSION) {
      throw new Error('Notes comments have an unsupported schema version')
    }
    if (record.notePath !== notePath) {
      throw new Error('Notes comments do not belong to this note')
    }
    return sanitizeNotesComments(record.comments)
  }

  private async writeCommentsFile(notePath: string, comments: NotesComment[]): Promise<void> {
    await this.ensureCommentsDirectory()
    const sidecar = this.commentSidecarRelative(notePath)
    await this.assertNoSymlink(sidecar, true)
    const serialized = JSON.stringify(
      { schemaVersion: NOTES_COMMENTS_SCHEMA_VERSION, notePath, comments },
      null,
      2
    )
    if (Buffer.byteLength(serialized, 'utf8') > NOTES_MAX_COMMENTS_FILE_BYTES) {
      throw new Error('Notes comments exceed the 512 KB limit')
    }
    await this.writeAtomic(this.absolutePath(sidecar), serialized)
  }

  private async removeCommentSidecar(notePath: string): Promise<void> {
    const sidecar = this.commentSidecarRelative(notePath)
    await this.assertNoSymlink(sidecar, true)
    await rm(this.absolutePath(sidecar), { force: true })
  }

  private async notifyCommentsChanged(notePath: string): Promise<void> {
    await this.notifyChanged()
    try {
      this.onCommentsChanged?.(notePath)
    } catch (error) {
      console.warn('[ditto] notes comment listeners could not be notified', error)
    }
  }

  private async commentSidecarNames(): Promise<string[]> {
    await this.assertNoSymlink(this.commentsDirRelative(), true)
    let entries
    try {
      entries = await readdir(this.absolutePath(this.commentsDirRelative()), {
        withFileTypes: true
      })
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') return []
      throw error
    }
    return entries
      .filter(
        (entry) =>
          entry.isFile() &&
          !entry.isSymbolicLink() &&
          isNotesCommentSidecarFileName(entry.name)
      )
      .map((entry) => entry.name)
  }

  /** Reads every comment attached to one Markdown note. */
  async readComments(path: unknown): Promise<NotesComment[]> {
    const notePath = await this.requireExistingMarkdownNote(path)
    return this.readCommentsFile(notePath)
  }

  /** Adds one plain-text comment to a Markdown note. */
  async addComment(path: unknown, input: unknown): Promise<NotesCommentMutation> {
    const notePath = await this.requireExistingMarkdownNote(path)
    const normalized = normalizeNotesCommentInput(input)
    const comments = await this.readCommentsFile(notePath)
    if (comments.length >= NOTES_MAX_COMMENTS_PER_NOTE) {
      throw new Error('This note has too many comments')
    }
    const now = Date.now()
    const comment: NotesComment = {
      id: randomUUID(),
      body: normalized.body,
      quote: normalized.quote,
      prefix: normalized.prefix ?? '',
      suffix: normalized.suffix ?? '',
      resolved: false,
      createdAt: now,
      updatedAt: now
    }
    comments.push(comment)
    await this.writeCommentsFile(notePath, comments)
    await this.notifyCommentsChanged(notePath)
    return { comment, comments }
  }

  /** Edits a comment body or flips its resolved flag. */
  async updateComment(
    path: unknown,
    id: unknown,
    patch: unknown
  ): Promise<NotesCommentMutation> {
    const notePath = await this.requireExistingMarkdownNote(path)
    if (!isNotesCommentId(id)) throw new Error('Invalid comment id')
    const normalized = normalizeNotesCommentPatch(patch)
    const comments = await this.readCommentsFile(notePath)
    const index = comments.findIndex((comment) => comment.id === id)
    if (index < 0) throw new Error('Comment not found')
    const current = comments[index]!
    const next: NotesComment = {
      ...current,
      ...(normalized.body !== undefined ? { body: normalized.body } : {}),
      ...(normalized.resolved !== undefined ? { resolved: normalized.resolved } : {}),
      updatedAt: Date.now()
    }
    comments[index] = next
    await this.writeCommentsFile(notePath, comments)
    await this.notifyCommentsChanged(notePath)
    return { comment: next, comments }
  }

  /** Removes one comment; the sidecar is deleted when the last one goes. */
  async removeComment(path: unknown, id: unknown): Promise<NotesCommentMutation> {
    const notePath = await this.requireExistingMarkdownNote(path)
    if (!isNotesCommentId(id)) throw new Error('Invalid comment id')
    const comments = await this.readCommentsFile(notePath)
    const index = comments.findIndex((comment) => comment.id === id)
    if (index < 0) throw new Error('Comment not found')
    comments.splice(index, 1)
    if (comments.length) {
      await this.writeCommentsFile(notePath, comments)
    } else {
      await this.removeCommentSidecar(notePath)
    }
    await this.notifyCommentsChanged(notePath)
    return { comments }
  }

  private async remapComments(source: string, target: string): Promise<void> {
    try {
      const names = await this.commentSidecarNames()
      for (const name of names) {
        const sidecar = `${this.commentsDirRelative()}/${name}`
        let raw: string
        try {
          raw = await readFile(this.absolutePath(sidecar), 'utf8')
        } catch {
          continue
        }
        let parsed: unknown
        try {
          parsed = JSON.parse(raw)
        } catch {
          continue
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
        const record = parsed as Record<string, unknown>
        const notePath = record.notePath
        if (typeof notePath !== 'string') continue
        if (notePath !== source && !notePath.startsWith(`${source}/`)) continue
        const nextPath =
          notePath === source ? target : `${target}${notePath.slice(source.length)}`
        const nextSidecar = this.commentSidecarRelative(nextPath)
        const comments = sanitizeNotesComments(record.comments)
        if (nextSidecar === sidecar) {
          await this.writeCommentsFile(nextPath, comments)
        } else {
          await this.writeCommentsFile(nextPath, comments)
          await rm(this.absolutePath(sidecar), { force: true })
        }
      }
    } catch (error) {
      console.warn('[ditto] notes comments could not be remapped', error)
    }
  }

  private async clearComments(path: string): Promise<void> {
    try {
      await this.removeCommentSidecar(path).catch(() => undefined)
      const names = await this.commentSidecarNames()
      for (const name of names) {
        const sidecar = `${this.commentsDirRelative()}/${name}`
        let raw: string
        try {
          raw = await readFile(this.absolutePath(sidecar), 'utf8')
        } catch {
          continue
        }
        let parsed: unknown
        try {
          parsed = JSON.parse(raw)
        } catch {
          continue
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
        const notePath = (parsed as Record<string, unknown>).notePath
        if (typeof notePath !== 'string') continue
        if (notePath !== path && !notePath.startsWith(`${path}/`)) continue
        await rm(this.absolutePath(sidecar), { force: true })
      }
    } catch (error) {
      console.warn('[ditto] notes comments could not be cleared', error)
    }
  }

  async createFile(parentPath: unknown, name: unknown): Promise<NotesEntry> {
    await this.ensureRoot()
    const parent = this.requirePath(parentPath, true)
    const normalizedName = normalizeNotesName(name)
    if (!normalizedName) throw new Error('Invalid note name')
    const fileName = ensureNotesFileExtension(normalizedName)
    if (!isNotesFilePath(fileName)) throw new Error('Only Markdown notes can be created')

    if (parent) await this.folderInfo(parent)
    await this.assertNoSymlink(joinNotesPath(parent, fileName), true)

    const relativePath = joinNotesPath(parent, fileName)
    const absolute = this.absolutePath(relativePath)
    try {
      await writeFile(absolute, '', { encoding: 'utf8', flag: 'wx' })
    } catch (error) {
      if (isNodeError(error) && error.code === 'EEXIST') {
        throw new Error(`A note named "${fileName}" already exists`)
      }
      throw error
    }
    const info = await stat(absolute)
    await this.removeCommentSidecar(relativePath).catch((error) => {
      console.warn('[ditto] stale notes comments could not be cleared', error)
    })
    await this.notifyChanged()
    return this.entry(relativePath, info)
  }

  async createFolder(parentPath: unknown, name: unknown): Promise<NotesEntry> {
    await this.ensureRoot()
    const parent = this.requirePath(parentPath, true)
    const normalizedName = normalizeNotesName(name)
    if (!normalizedName) throw new Error('Invalid folder name')
    if (notesFileExtension(normalizedName)) {
      throw new Error('A folder name must not end with a Markdown extension')
    }
    if (parent) await this.folderInfo(parent)
    await this.assertNoSymlink(joinNotesPath(parent, normalizedName), true)

    const relativePath = joinNotesPath(parent, normalizedName)
    try {
      await mkdir(this.absolutePath(relativePath))
    } catch (error) {
      if (isNodeError(error) && error.code === 'EEXIST') {
        throw new Error(`A folder named "${normalizedName}" already exists`)
      }
      throw error
    }
    const info = await stat(this.absolutePath(relativePath))
    await this.notifyChanged()
    return this.entry(relativePath, info, [])
  }

  async rename(path: unknown, nextName: unknown): Promise<NotesEntry> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    const normalizedName = normalizeNotesName(nextName)
    if (!normalizedName) throw new Error('Invalid name')
    await this.assertNoSymlink(relativePath)

    const info = await lstat(this.absolutePath(relativePath))
    const isFolder = info.isDirectory()
    const finalName = isFolder ? normalizedName : ensureNotesFileExtension(normalizedName)
    if (isFolder && notesFileExtension(finalName)) {
      throw new Error('A folder name must not end with a Markdown extension')
    }

    const parent = notesParentPath(relativePath)
    const targetPath = joinNotesPath(parent, finalName)
    if (targetPath === relativePath) {
      const iconId = (await this.readMeta()).icons[relativePath] ?? null
      return this.entry(
        relativePath,
        info,
        isFolder ? await this.childrenOf(relativePath) : undefined,
        iconId
      )
    }

    await this.assertNoSymlink(targetPath, true)
    const targetAbsolute = this.absolutePath(targetPath)
    const targetExists = await lstat(targetAbsolute).then(
      () => true,
      (error: unknown) => {
        if (isNodeError(error) && error.code === 'ENOENT') return false
        throw error
      }
    )
    if (targetExists) throw new Error(`"${finalName}" already exists`)

    const sourceAbsolute = this.absolutePath(relativePath)
    if (targetPath.toLowerCase() === relativePath.toLowerCase()) {
      // Case-only rename on a case-insensitive filesystem needs a stopover.
      const temp = `${sourceAbsolute}.${randomUUID()}.rename`
      await rename(sourceAbsolute, temp)
      try {
        await rename(temp, targetAbsolute)
      } catch (error) {
        await rename(temp, sourceAbsolute).catch(() => undefined)
        throw error
      }
    } else {
      await rename(sourceAbsolute, targetAbsolute)
    }

    const iconId = await this.remapIcons(relativePath, targetPath)
    await this.remapComments(relativePath, targetPath)
    await this.notifyChanged()
    const nextInfo = await stat(targetAbsolute)
    return this.entry(
      targetPath,
      nextInfo,
      isFolder ? await this.childrenOf(targetPath) : undefined,
      iconId
    )
  }

  private async childrenOf(relativePath: string): Promise<NotesEntry[]> {
    const tree = await this.list()
    return findNotesEntry(tree.entries, relativePath)?.children ?? []
  }

  async move(path: unknown, targetFolder: unknown): Promise<NotesEntry> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    const target = this.requirePath(targetFolder, true)
    await this.assertNoSymlink(relativePath)
    if (target) await this.folderInfo(target)

    const info = await lstat(this.absolutePath(relativePath))
    const isFolder = info.isDirectory()
    if (target === notesParentPath(relativePath)) {
      const iconId = (await this.readMeta()).icons[relativePath] ?? null
      return this.entry(
        relativePath,
        info,
        isFolder ? await this.childrenOf(relativePath) : undefined,
        iconId
      )
    }
    if (!canMoveNotesEntry(relativePath, target)) {
      throw new Error('Cannot move a note into its own folder')
    }

    const targetPath = joinNotesPath(target, notesBaseName(relativePath))
    if (targetPath === relativePath) {
      const iconId = (await this.readMeta()).icons[relativePath] ?? null
      return this.entry(
        relativePath,
        info,
        isFolder ? await this.childrenOf(relativePath) : undefined,
        iconId
      )
    }

    await this.assertNoSymlink(targetPath, true)
    const targetExists = await lstat(this.absolutePath(targetPath)).then(
      () => true,
      (error: unknown) => {
        if (isNodeError(error) && error.code === 'ENOENT') return false
        throw error
      }
    )
    if (targetExists) throw new Error(`"${notesBaseName(relativePath)}" already exists there`)

    await rename(this.absolutePath(relativePath), this.absolutePath(targetPath))
    const iconId = await this.remapIcons(relativePath, targetPath)
    await this.remapComments(relativePath, targetPath)
    await this.notifyChanged()
    const nextInfo = await stat(this.absolutePath(targetPath))
    return this.entry(
      targetPath,
      nextInfo,
      isFolder ? await this.childrenOf(targetPath) : undefined,
      iconId
    )
  }

  async remove(path: unknown): Promise<void> {
    await this.ensureRoot()
    const relativePath = this.requirePath(path)
    await this.assertNoSymlink(relativePath)
    const absolute = this.absolutePath(relativePath)
    const info = await lstat(absolute)
    if (!info.isFile() && !info.isDirectory()) throw new Error('Unsupported notes entry')

    if (this.trashItem) {
      await this.trashItem(absolute)
    } else {
      await rm(absolute, { recursive: info.isDirectory(), force: false })
    }
    await this.clearIcons(relativePath)
    await this.clearComments(relativePath)
    await this.notifyChanged()
  }
}

function relativePathOf(root: string, directory: string): string {
  if (directory === root) return ''
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  if (!directory.startsWith(prefix)) return ''
  return directory.slice(prefix.length).split(sep).join('/')
}
