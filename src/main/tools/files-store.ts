import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import {
  copyFile,
  link,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  rmdir,
  stat,
  writeFile
} from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import {
  FILES_BLOB_DIR_NAME,
  FILES_DIR_NAME,
  FILES_LFS_DIR_NAME,
  FILES_MAX_FILE_BYTES,
  FILES_MAX_NAME_LENGTH,
  FILES_MAX_WORKSPACE_BYTES,
  FILES_META_DIR_NAME,
  FILES_META_FILE_NAME,
  FILES_META_MAX_BYTES,
  FILES_META_SCHEMA_VERSION,
  FILES_NORMAL_MAX_BYTES,
  FILES_REF_PREFIX,
  FILES_THUMBNAIL_MAX_BYTES,
  FILES_TMP_DIR_NAME,
  buildFilesTree,
  emptyFilesDocument,
  filesExtension,
  filesThumbnailKind,
  guessFilesMime,
  isFilesHash,
  normalizeFilesName,
  pruneExpiredFilesTrash,
  sanitizeFilesDocument,
  searchFiles,
  totalFilesBytes,
  uniqueFilesName,
  type FilesDocument,
  type FilesEntry,
  type FilesFile,
  type FilesFolder,
  type FilesImportResult,
  type FilesReference,
  type FilesStorageTier,
  type FilesThumbnailKind,
  type FilesTree,
  type FilesTrashEntry
} from '../../shared/files'

export interface FilesStoreOptions {
  /** Resolved lazily so a workspace switch is picked up without re-creating the store. */
  getWorkspaceRoot: () => string
  /** Native open dialog. Returns absolute source paths. */
  pickFiles?: () => Promise<string[]>
  /** Native save dialog. Returns an absolute destination or null. */
  pickSavePath?: (defaultName: string) => Promise<string | null>
  /** Electron shell.openPath. */
  openPath?: (absolutePath: string) => Promise<string>
  /** Electron shell.showItemInFolder. */
  showItemInFolder?: (absolutePath: string) => void
  /** Touch the workspace manifest so folder-cloud sync sees the change. */
  onFilesChanged?: () => Promise<void> | void
  /** Machine-local thumbnail cache root; never inside the workspace. */
  getThumbnailRoot?: () => string
  /** Injected preview generator; keeps the store Node-only. */
  createThumbnail?: (
    sourcePath: string,
    targetPath: string,
    kind: FilesThumbnailKind,
    file: FilesFile
  ) => Promise<boolean>
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

/**
 * Bump when the preview generator gains formats or fixes a decode engine.
 * Failure markers are cleared on a version change so files that could not be
 * previewed before get one more chance.
 */
export const FILES_THUMBNAIL_GENERATOR_VERSION = 3
const FILES_THUMBNAIL_VERSION_FILE = 'generator.version'

function nowISO(): string {
  return new Date().toISOString()
}

function inside(root: string, path: string): boolean {
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  return path === root || path.startsWith(prefix)
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if (isNodeError(error) && error.code === 'ENOENT') return false
    throw error
  }
}

/**
 * Workspace-scoped content-addressed file store.
 *
 * - `<workspace>/files/.ditto/files.json` is the logical tree.
 * - `<workspace>/files/blobs/**` and `files/lfs/**` are immutable blobs.
 * - deletes go to the module trash first; blobs are collected only after the
 *   trash entry is permanently removed and the grace period has passed.
 */
export class FilesStore {
  private readonly getWorkspaceRoot: () => string
  private readonly pickFiles?: () => Promise<string[]>
  private readonly pickSavePath?: (defaultName: string) => Promise<string | null>
  private readonly openPath?: (absolutePath: string) => Promise<string>
  private readonly showItemInFolder?: (absolutePath: string) => void
  private readonly onFilesChanged?: () => Promise<void> | void
  private readonly getThumbnailRoot?: () => string
  private readonly createThumbnail?: (
    sourcePath: string,
    targetPath: string,
    kind: FilesThumbnailKind,
    file: FilesFile
  ) => Promise<boolean>
  private thumbnailScan: Promise<number> | null = null

  constructor(options: FilesStoreOptions) {
    this.getWorkspaceRoot = options.getWorkspaceRoot
    this.pickFiles = options.pickFiles
    this.pickSavePath = options.pickSavePath
    this.openPath = options.openPath
    this.showItemInFolder = options.showItemInFolder
    this.onFilesChanged = options.onFilesChanged
    this.getThumbnailRoot = options.getThumbnailRoot
    this.createThumbnail = options.createThumbnail
  }

  private filesRoot(): string {
    return join(this.getWorkspaceRoot(), FILES_DIR_NAME)
  }

  private metaRoot(): string {
    return join(this.filesRoot(), FILES_META_DIR_NAME)
  }

  private metaPath(): string {
    return join(this.metaRoot(), FILES_META_FILE_NAME)
  }

  private tmpRoot(): string {
    return join(this.metaRoot(), FILES_TMP_DIR_NAME)
  }

  private tierRoot(tier: FilesStorageTier): string {
    return join(
      this.filesRoot(),
      tier === 'lfs' ? FILES_LFS_DIR_NAME : FILES_BLOB_DIR_NAME
    )
  }

  private blobPath(hash: string, tier: FilesStorageTier): string {
    if (!isFilesHash(hash)) throw new Error('Invalid file hash')
    return join(this.tierRoot(tier), hash.slice(0, 2), hash)
  }

  private thumbnailRoot(): string {
    const root = this.getThumbnailRoot?.()
    if (!root) throw new Error('Thumbnail storage is not available')
    return resolve(root)
  }

  private thumbnailPath(file: FilesFile): string {
    return join(this.thumbnailRoot(), file.id, `${file.hash}.png`)
  }

  private thumbnailFailedPath(file: FilesFile): string {
    return join(this.thumbnailRoot(), file.id, `${file.hash}.failed`)
  }

  private async thumbnailSource(file: FilesFile): Promise<string | null> {
    const source = this.blobPath(file.hash, file.tier)
    return (await pathExists(source)) ? source : null
  }

  private async assertDirectory(path: string, label: string): Promise<void> {
    const info = await lstat(path).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (info?.isSymbolicLink()) throw new Error(`${label} must not be a symbolic link`)
    if (info && !info.isDirectory()) throw new Error(`${label} is not a folder`)
    if (!info) await mkdir(path, { recursive: true })
  }

  private async ensureRoot(): Promise<void> {
    await this.assertDirectory(this.filesRoot(), 'Files folder')
    await this.assertDirectory(this.metaRoot(), 'Files metadata folder')
    await this.assertDirectory(this.tmpRoot(), 'Files temp folder')
    await this.assertDirectory(this.tierRoot('blob'), 'Files blob folder')
    await this.assertDirectory(this.tierRoot('lfs'), 'Files LFS folder')
  }

  private async notifyChanged(): Promise<void> {
    try {
      await this.onFilesChanged?.()
    } catch (error) {
      console.warn('[ditto] files change could not touch the workspace manifest', error)
    }
  }

  private async load(): Promise<FilesDocument> {
    const raw = await readFile(this.metaPath(), 'utf8').catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (raw === null) return emptyFilesDocument()
    if (Buffer.byteLength(raw, 'utf8') > FILES_META_MAX_BYTES) {
      throw new Error('Files metadata is too large')
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
    } catch {
      throw new Error('Files metadata is not valid JSON')
    }
    const document = sanitizeFilesDocument(parsed)
    const pruned = pruneExpiredFilesTrash(document)
    const parsedSchemaVersion =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>).schemaVersion
        : null
    const migrated =
      typeof parsedSchemaVersion === 'number' &&
      parsedSchemaVersion < FILES_META_SCHEMA_VERSION
    if (pruned.removed > 0 || migrated) await this.save(pruned.document)
    return pruned.document
  }

  private async save(document: FilesDocument): Promise<void> {
    await this.ensureRoot()
    const serialized = `${JSON.stringify(document, null, 2)}\n`
    if (Buffer.byteLength(serialized, 'utf8') > FILES_META_MAX_BYTES) {
      throw new Error('Files metadata exceeds the 16 MB limit')
    }
    const target = this.metaPath()
    const temp = join(this.tmpRoot(), `files-${randomUUID()}.json`)
    await writeFile(temp, serialized, 'utf8')
    try {
      await rename(temp, target)
    } catch (error) {
      await rm(temp, { force: true }).catch(() => undefined)
      throw error
    }
    await this.notifyChanged()
  }

  async list(): Promise<FilesTree> {
    const document = await this.load()
    const tree = buildFilesTree(document)
    const available = await this.availableThumbnailIds(document)
    const mark = (entries: FilesEntry[]): void => {
      for (const entry of entries) {
        if (entry.kind === 'file') entry.thumbnail = available.has(entry.id)
        if (entry.children) mark(entry.children)
      }
    }
    mark(tree.entries)
    return tree
  }

  private async availableThumbnailIds(document: FilesDocument): Promise<Set<string>> {
    if (!this.getThumbnailRoot) return new Set<string>()
    const root = this.thumbnailRoot()
    const files = new Map(document.files.map((file) => [file.id, file]))
    const directories = await readdir(root, { withFileTypes: true }).catch(() => [])
    const available = new Set<string>()
    for (const directory of directories) {
      if (!directory.isDirectory()) continue
      const file = files.get(directory.name)
      if (!file) continue
      const entries = await readdir(join(root, directory.name), {
        withFileTypes: true
      }).catch(() => [])
      if (entries.some((entry) => entry.isFile() && entry.name === `${file.hash}.png`)) {
        available.add(directory.name)
      }
    }
    return available
  }

  async listTrash(): Promise<FilesTrashEntry[]> {
    const document = await this.load()
    return document.trash.slice()
  }

  /**
   * Reconcile the machine-local thumbnail cache with the manifest. Existing
   * thumbnails are reused; new previewable files get one; removed files lose
   * their cache directory. Serialized so upload / sync / reload can call it
   * concurrently without duplicate work.
   */
  async scanThumbnails(): Promise<number> {
    if (!this.getThumbnailRoot || !this.createThumbnail) return 0
    if (this.thumbnailScan) return this.thumbnailScan
    this.thumbnailScan = this.performThumbnailScan().finally(() => {
      this.thumbnailScan = null
    })
    return this.thumbnailScan
  }

  private async performThumbnailScan(): Promise<number> {
    const document = await this.load()
    const root = this.thumbnailRoot()
    await mkdir(root, { recursive: true })
    await this.reconcileThumbnailGeneratorVersion(root)

    const live = new Map<string, FilesFile>()
    for (const file of document.files) live.set(file.id, file)
    for (const entry of document.trash) {
      for (const file of entry.files) live.set(file.id, file)
    }

    let generated = 0
    for (const file of live.values()) {
      const kind = filesThumbnailKind(file.mime, file.ext)
      if (!kind) continue
      const target = this.thumbnailPath(file)
      if (await pathExists(target)) continue
      if (await pathExists(this.thumbnailFailedPath(file))) continue
      const source = await this.thumbnailSource(file)
      if (!source) continue
      await mkdir(dirname(target), { recursive: true })
      let ok = false
      try {
        ok = await this.createThumbnail!(source, target, kind, file)
      } catch (error) {
        console.warn(`[ditto] thumbnail generation failed for ${file.name}`, error)
      }
      if (ok && (await pathExists(target))) {
        generated += 1
      } else {
        await writeFile(this.thumbnailFailedPath(file), '', 'utf8').catch(() => undefined)
      }
    }

    // Remove thumbnails for files that no longer exist and stale hashes for
    // files whose content was replaced.
    const directories = await readdir(root, { withFileTypes: true }).catch(() => [])
    for (const directory of directories) {
      if (!directory.isDirectory()) continue
      const file = live.get(directory.name)
      const absolute = join(root, directory.name)
      if (!file) {
        await rm(absolute, { recursive: true, force: true })
        continue
      }
      const keep = new Set([`${file.hash}.png`, `${file.hash}.failed`])
      const entries = await readdir(absolute, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (!entry.isFile() || keep.has(entry.name)) continue
        await rm(join(absolute, entry.name), { force: true })
      }
    }

    return generated
  }

  /**
   * Clear failure markers written by an older generator. Successful PNGs are
   * kept; only `<hash>.failed` blocks regeneration, so they are the only files
   * that need to be dropped.
   */
  private async reconcileThumbnailGeneratorVersion(root: string): Promise<void> {
    const versionPath = join(root, FILES_THUMBNAIL_VERSION_FILE)
    const current = await readFile(versionPath, 'utf8').catch(() => null)
    if (current?.trim() === String(FILES_THUMBNAIL_GENERATOR_VERSION)) return
    const directories = await readdir(root, { withFileTypes: true }).catch(() => [])
    for (const directory of directories) {
      if (!directory.isDirectory()) continue
      const absolute = join(root, directory.name)
      const entries = await readdir(absolute, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.failed')) continue
        await rm(join(absolute, entry.name), { force: true })
      }
    }
    await writeFile(
      versionPath,
      `${FILES_THUMBNAIL_GENERATOR_VERSION}\n`,
      'utf8'
    ).catch(() => undefined)
  }

  private async removeThumbnails(fileIds: readonly string[]): Promise<void> {
    if (!this.getThumbnailRoot || fileIds.length === 0) return
    const root = this.thumbnailRoot()
    for (const id of new Set(fileIds)) {
      await rm(join(root, id), { recursive: true, force: true })
    }
  }

  /** Serve a generated thumbnail; null means the client should fall back to an icon. */
  async thumbnailFor(id: string): Promise<{ file: FilesFile; path: string } | null> {
    if (!this.getThumbnailRoot) return null
    const document = await this.load()
    const file =
      document.files.find((item) => item.id === id) ??
      document.trash.flatMap((entry) => entry.files).find((item) => item.id === id)
    if (!file) return null
    const path = this.thumbnailPath(file)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile() || info.size <= 0 || info.size > FILES_THUMBNAIL_MAX_BYTES) return null
    return { file, path }
  }

  async search(query: string): Promise<FilesFile[]> {
    const document = await this.load()
    return searchFiles(document, query)
  }

  async createFolder(parentId: string | null, name: unknown): Promise<FilesFolder> {
    const document = await this.load()
    const parent = parentId ? this.requireFolder(document, parentId) : null
    const normalized = normalizeFilesName(name)
    if (!normalized) throw new Error('Invalid folder name')
    const used = this.usedNames(document, parent?.id ?? null)
    const folder: FilesFolder = {
      id: randomUUID(),
      parentId: parent?.id ?? null,
      name: uniqueFilesName(used, normalized, 'folder'),
      createdAt: nowISO(),
      updatedAt: nowISO()
    }
    document.folders.push(folder)
    await this.save(document)
    return folder
  }

  async renameFile(id: string, name: unknown): Promise<FilesFile> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    const normalized = normalizeFilesName(name)
    if (!normalized) throw new Error('Invalid file name')
    const used = this.usedNames(document, file.folderId, file.id)
    file.name = uniqueFilesName(used, normalized, 'file')
    file.ext = filesExtension(file.name)
    file.mime = guessFilesMime(file.ext)
    file.updatedAt = nowISO()
    await this.save(document)
    return file
  }

  async renameFolder(id: string, name: unknown): Promise<FilesFolder> {
    const document = await this.load()
    const folder = this.requireFolder(document, id)
    const normalized = normalizeFilesName(name)
    if (!normalized) throw new Error('Invalid folder name')
    const used = this.usedNames(document, folder.parentId, folder.id)
    folder.name = uniqueFilesName(used, normalized, 'folder')
    folder.updatedAt = nowISO()
    await this.save(document)
    return folder
  }

  async move(ids: string[], folderId: string | null): Promise<void> {
    const document = await this.load()
    const target = folderId ? this.requireFolder(document, folderId) : null
    const targetId = target?.id ?? null
    for (const id of ids) {
      const file = document.files.find((item) => item.id === id)
      if (file) {
        const used = this.usedNames(document, targetId, file.id)
        file.name = uniqueFilesName(used, file.name, 'file')
        file.folderId = targetId
        file.updatedAt = nowISO()
        continue
      }
      const folder = document.folders.find((item) => item.id === id)
      if (!folder) continue
      if (folder.id === targetId) continue
      if (targetId && this.isFolderDescendant(document, targetId, folder.id)) {
        throw new Error('A folder cannot be moved into its own subtree')
      }
      const used = this.usedNames(document, targetId, folder.id)
      folder.name = uniqueFilesName(used, folder.name, 'folder')
      folder.parentId = targetId
      folder.updatedAt = nowISO()
    }
    await this.save(document)
  }

  async importFiles(folderId: string | null): Promise<FilesImportResult> {
    if (!this.pickFiles) {
      return { imported: 0, files: [], skipped: [], canceled: true }
    }
    const paths = await this.pickFiles()
    if (paths.length === 0) {
      return { imported: 0, files: [], skipped: [], canceled: true }
    }
    return this.importPaths(paths, folderId)
  }

  async importPaths(paths: string[], folderId: string | null): Promise<FilesImportResult> {    const document = await this.load()
    const folder = folderId ? this.requireFolder(document, folderId) : null
    const targetId = folder?.id ?? null
    const used = this.usedNames(document, targetId)
    let total = totalFilesBytes(document)
    const imported: FilesFile[] = []
    const skipped: string[] = []

    for (const source of paths) {
      try {
        const sourceInfo = await lstat(source)
        if (sourceInfo.isSymbolicLink()) {
          skipped.push(`${basename(source)}: symbolic links are not supported`)
          continue
        }
        if (!sourceInfo.isFile()) {
          skipped.push(`${basename(source)}: not a regular file`)
          continue
        }
        if (sourceInfo.size > FILES_MAX_FILE_BYTES) {
          skipped.push(`${basename(source)}: exceeds the 2 GB limit`)
          continue
        }
        if (total + sourceInfo.size > FILES_MAX_WORKSPACE_BYTES) {
          skipped.push(`${basename(source)}: workspace storage limit reached`)
          continue
        }

        const hashed = await this.hashToTemp(source)
        if (hashed.size !== sourceInfo.size) {
          await rm(hashed.temp, { force: true }).catch(() => undefined)
          skipped.push(`${basename(source)}: file changed while importing`)
          continue
        }
        const tier = hashed.size > FILES_NORMAL_MAX_BYTES ? 'lfs' : 'blob'
        const target = this.blobPath(hashed.hash, tier)
        await mkdir(dirname(target), { recursive: true })
        if (await pathExists(target)) {
          await rm(hashed.temp, { force: true })
        } else {
          await rename(hashed.temp, target)
        }

        const name = uniqueFilesName(used, basename(source), 'file')
        used.add(name.toLowerCase())
        const ext = filesExtension(name)
        const timestamp = nowISO()
        const file: FilesFile = {
          id: randomUUID(),
          folderId: targetId,
          name,
          ext,
          mime: guessFilesMime(ext),
          size: hashed.size,
          hash: hashed.hash,
          tier,
          origin: 'upload',
          uploadedAt: Math.floor(Date.now() / 1000),
          createdAt: timestamp,
          updatedAt: timestamp
        }
        document.files.push(file)
        imported.push(file)
        total += hashed.size
      } catch (error) {
        skipped.push(
          `${basename(source)}: ${error instanceof Error ? error.message : 'import failed'}`
        )
      }
    }

    if (imported.length > 0) {
      await this.save(document)
      await this.scanThumbnails().catch((error) => {
        console.warn('[ditto] files thumbnails could not be generated after import', error)
      })
    }
    return { imported: imported.length, files: imported, skipped, canceled: false }
  }

  /**
   * Imports an in-memory buffer (the system clipboard bitmap has no host path).
   * Reuses the normal content-addressed blob / tier / manifest path.
   */
  async importBytes(
    bytes: Buffer,
    name: string,
    mime: string,
    folderId: string | null = null
  ): Promise<FilesImportResult> {
    const document = await this.load()
    const folder = folderId ? this.requireFolder(document, folderId) : null
    const targetId = folder?.id ?? null
    const used = this.usedNames(document, targetId)
    let total = totalFilesBytes(document)
    const imported: FilesFile[] = []
    const skipped: string[] = []
    const label = normalizeFilesName(name) ?? `pasted-image-${Date.now()}.png`

    if (bytes.length === 0) {
      skipped.push(`${label}: empty clipboard image`)
    } else if (bytes.length > FILES_MAX_FILE_BYTES) {
      skipped.push(`${label}: exceeds the 2 GB limit`)
    } else if (total + bytes.length > FILES_MAX_WORKSPACE_BYTES) {
      skipped.push(`${label}: workspace storage limit reached`)
    } else {
      const hash = createHash('sha256').update(bytes).digest('hex')
      const tier = bytes.length > FILES_NORMAL_MAX_BYTES ? 'lfs' : 'blob'
      const target = this.blobPath(hash, tier)
      await mkdir(dirname(target), { recursive: true })
      if (!(await pathExists(target))) await writeFile(target, bytes)

      const unique = uniqueFilesName(used, label, 'file')
      used.add(unique.toLowerCase())
      const ext = filesExtension(unique)
      const timestamp = nowISO()
      const file: FilesFile = {
        id: randomUUID(),
        folderId: targetId,
        name: unique,
        ext,
        mime: mime || guessFilesMime(ext),
        size: bytes.length,
        hash,
        tier,
        origin: 'paste',
        uploadedAt: Math.floor(Date.now() / 1000),
        createdAt: timestamp,
        updatedAt: timestamp
      }
      document.files.push(file)
      imported.push(file)
      total += bytes.length
    }

    if (imported.length > 0) {
      await this.save(document)
      await this.scanThumbnails().catch((error) => {
        console.warn('[ditto] files thumbnails could not be generated after paste', error)
      })
    }
    return { imported: imported.length, files: imported, skipped, canceled: false }
  }

  async remove(ids: string[]): Promise<void> {
    const document = await this.load()
    for (const id of ids) {
      const fileIndex = document.files.findIndex((item) => item.id === id)
      if (fileIndex >= 0) {
        const [file] = document.files.splice(fileIndex, 1)
        if (file) {
          document.trash.unshift({
            id: randomUUID(),
            kind: 'file',
            parentId: file.folderId,
            deletedAt: nowISO(),
            folders: [],
            files: [file]
          })
        }
        continue
      }
      const folder = document.folders.find((item) => item.id === id)
      if (!folder) continue
      const subtree = this.collectSubtree(document, folder.id)
      document.folders = document.folders.filter(
        (item) => !subtree.folders.some((removed) => removed.id === item.id)
      )
      document.files = document.files.filter(
        (item) => !subtree.files.some((removed) => removed.id === item.id)
      )
      document.trash.unshift({
        id: randomUUID(),
        kind: 'folder',
        parentId: folder.parentId,
        deletedAt: nowISO(),
        folders: subtree.folders,
        files: subtree.files
      })
    }
    document.trash = document.trash.slice(0, 200)
    await this.save(document)
  }

  async restore(trashId: string): Promise<void> {
    const document = await this.load()
    const index = document.trash.findIndex((entry) => entry.id === trashId)
    if (index < 0) throw new Error('The trash entry no longer exists')
    const entry = document.trash[index] as FilesTrashEntry
    for (const file of entry.files) await this.requireBlob(file)

    if (entry.kind === 'file') {
      const file = entry.files[0]
      if (!file) throw new Error('The trash entry has no file')
      const folder =
        entry.parentId && document.folders.some((item) => item.id === entry.parentId)
          ? document.folders.find((item) => item.id === entry.parentId) ?? null
          : null
      const used = this.usedNames(document, folder?.id ?? null)
      document.files.push({
        ...file,
        folderId: folder?.id ?? null,
        name: uniqueFilesName(used, file.name, 'file'),
        updatedAt: nowISO()
      })
    } else {
      const snapshotFolderIds = new Set(entry.folders.map((folder) => folder.id))
      const rootFolder =
        entry.folders.find((folder) => !folder.parentId || !snapshotFolderIds.has(folder.parentId)) ??
        entry.folders[0]
      const liveParent =
        entry.parentId && document.folders.some((item) => item.id === entry.parentId)
          ? entry.parentId
          : null
      const folderMap = new Map<string, string>()
      for (const folder of entry.folders) {
        const parentId = folder.id === rootFolder?.id ? liveParent : folder.parentId
        folderMap.set(folder.id, parentId ?? '')
      }
      for (const folder of entry.folders) {
        const parentId = folderMap.get(folder.id) || null
        const name = uniqueFilesName(
          this.usedNames(document, parentId),
          folder.name,
          'folder'
        )
        document.folders.push({ ...folder, parentId, name, updatedAt: nowISO() })
      }
      for (const file of entry.files) {
        const parentId =
          file.folderId && snapshotFolderIds.has(file.folderId) ? file.folderId : null
        const name = uniqueFilesName(this.usedNames(document, parentId), file.name, 'file')
        document.files.push({ ...file, folderId: parentId, name, updatedAt: nowISO() })
      }
    }

    document.trash.splice(index, 1)
    await this.save(document)
    await this.scanThumbnails().catch(() => undefined)
  }

  async deletePermanently(trashId: string): Promise<void> {
    const document = await this.load()
    const entry = document.trash.find((item) => item.id === trashId)
    document.trash = document.trash.filter((item) => item.id !== trashId)
    await this.save(document)
    if (entry) await this.removeThumbnails(entry.files.map((file) => file.id))
    await this.collectGarbage()
  }

  async emptyTrash(): Promise<void> {
    const document = await this.load()
    const fileIds = document.trash.flatMap((entry) => entry.files.map((file) => file.id))
    document.trash = []
    await this.save(document)
    await this.removeThumbnails(fileIds)
    await this.collectGarbage()
  }

  async saveAs(id: string): Promise<boolean> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    if (!this.pickSavePath) return false
    const target = await this.pickSavePath(file.name)
    if (!target) return false
    await this.requireBlob(file)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(this.blobPath(file.hash, file.tier), target)
    return true
  }

  async open(id: string): Promise<void> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    if (!this.openPath) throw new Error('Opening files is not available')
    await this.requireBlob(file)
    const target = await this.materialize(file)
    const result = await this.openPath(target)
    if (result) throw new Error(result)
  }

  async reveal(id: string): Promise<void> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    if (!this.showItemInFolder) throw new Error('Revealing files is not available')
    await this.requireBlob(file)
    const target = await this.materialize(file)
    this.showItemInFolder(target)
  }

  /**
   * Materialize a real file with its display name and extension so the OS
   * clipboard can reference it (file-drop list) instead of Ditto's hashed blob.
   * The clipboard consumer only reads / copies it, so a hard link avoids
   * duplicating large media; cross-volume setups fall back to a file copy.
   */
  async materializeForClipboard(id: string): Promise<string> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    return this.materialize(file, true)
  }

  async refs(id: string): Promise<FilesReference[]> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    const needle = `${FILES_REF_PREFIX}${file.id}`.toLowerCase()
    const root = this.getWorkspaceRoot()
    const references: FilesReference[] = []

    const scan = async (moduleId: string, filePath: string): Promise<void> => {
      try {
        const info = await stat(filePath)
        if (!info.isFile() || info.size > 8 * 1024 * 1024) return
        const text = await readFile(filePath, 'utf8')
        const haystack = text.toLowerCase()
        let count = 0
        let cursor = haystack.indexOf(needle)
        while (cursor >= 0) {
          count += 1
          cursor = haystack.indexOf(needle, cursor + needle.length)
        }
        if (count > 0) {
          references.push({
            moduleId,
            path: filePath.slice(root.length + 1).split(sep).join('/'),
            count
          })
        }
      } catch {
        // A missing / unreadable consumer document is not a reason to fail refs().
      }
    }

    const walkNotes = async (directory: string, depth: number): Promise<void> => {
      if (depth > 32) return
      const dirents = await readdir(directory, { withFileTypes: true }).catch(() => [])
      for (const dirent of dirents) {
        if (dirent.name.startsWith('.')) continue
        const absolute = join(directory, dirent.name)
        if (dirent.isSymbolicLink()) continue
        if (dirent.isDirectory()) {
          await walkNotes(absolute, depth + 1)
          continue
        }
        if (!dirent.isFile()) continue
        if (!/\.(md|markdown)$/i.test(dirent.name)) continue
        await scan('notes', absolute)
      }
    }
    await walkNotes(join(root, 'notes'), 0)

    const modules = await readdir(join(root, 'modules'), { withFileTypes: true }).catch(() => [])
    for (const dirent of modules) {
      if (!dirent.isFile() || !dirent.name.endsWith('.json')) continue
      await scan(dirent.name.slice(0, -'.json'.length), join(root, 'modules', dirent.name))
    }
    return references
  }

  async readBlob(id: string): Promise<{ file: FilesFile; path: string }> {
    const document = await this.load()
    const file = this.requireFile(document, id)
    await this.requireBlob(file)
    return { file, path: this.blobPath(file.hash, file.tier) }
  }

  /** Remove unreferenced blobs after a grace period. Safe to call repeatedly. */
  async collectGarbage(now = Date.now()): Promise<number> {
    const document = await this.load()
    const referenced = new Set<string>()
    for (const file of document.files) referenced.add(file.hash)
    for (const entry of document.trash) {
      for (const file of entry.files) referenced.add(file.hash)
    }

    let removed = 0
    for (const tier of ['blob', 'lfs'] as const) {
      const root = this.tierRoot(tier)
      const shards = await readdir(root, { withFileTypes: true }).catch(() => [])
      for (const shard of shards) {
        if (!shard.isDirectory() || !/^[a-f0-9]{2}$/.test(shard.name)) continue
        const shardPath = join(root, shard.name)
        const entries = await readdir(shardPath, { withFileTypes: true }).catch(() => [])
        for (const entry of entries) {
          if (!entry.isFile() || !isFilesHash(entry.name)) continue
          if (referenced.has(entry.name)) continue
          const absolute = join(shardPath, entry.name)
          const info = await stat(absolute).catch(() => null)
          if (!info || now - info.mtimeMs < 24 * 60 * 60 * 1000) continue
          await rm(absolute, { force: true })
          removed += 1
        }
        await rmdir(shardPath).catch(() => undefined)
      }
    }
    return removed
  }

  private requireFile(document: FilesDocument, id: string): FilesFile {
    const file = document.files.find((item) => item.id === id)
    if (!file) throw new Error('File not found')
    return file
  }

  private requireFolder(document: FilesDocument, id: string): FilesFolder {
    const folder = document.folders.find((item) => item.id === id)
    if (!folder) throw new Error('Folder not found')
    return folder
  }

  private async requireBlob(file: FilesFile): Promise<void> {
    if (!isFilesHash(file.hash)) throw new Error('File content is missing')
    const path = this.blobPath(file.hash, file.tier)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) throw new Error('File content is missing')
    if (info.size !== file.size) throw new Error('File content is incomplete')
  }

  private usedNames(
    document: FilesDocument,
    parentId: string | null,
    excludeId?: string
  ): Set<string> {
    const used = new Set<string>()
    for (const folder of document.folders) {
      if (folder.parentId === parentId && folder.id !== excludeId) {
        used.add(folder.name.toLowerCase())
      }
    }
    for (const file of document.files) {
      if (file.folderId === parentId && file.id !== excludeId) {
        used.add(file.name.toLowerCase())
      }
    }
    return used
  }

  private collectSubtree(
    document: FilesDocument,
    folderId: string
  ): { folders: FilesFolder[]; files: FilesFile[] } {
    const folderIds = new Set<string>([folderId])
    let changed = true
    while (changed) {
      changed = false
      for (const folder of document.folders) {
        if (folder.parentId && folderIds.has(folder.parentId) && !folderIds.has(folder.id)) {
          folderIds.add(folder.id)
          changed = true
        }
      }
    }
    return {
      folders: document.folders.filter((folder) => folderIds.has(folder.id)),
      files: document.files.filter((file) => file.folderId && folderIds.has(file.folderId))
    }
  }

  private isFolderDescendant(
    document: FilesDocument,
    candidateId: string,
    ancestorId: string
  ): boolean {
    const byId = new Map(document.folders.map((folder) => [folder.id, folder]))
    let cursor: string | null = candidateId
    const seen = new Set<string>()
    while (cursor && !seen.has(cursor)) {
      if (cursor === ancestorId) return true
      seen.add(cursor)
      cursor = byId.get(cursor)?.parentId ?? null
    }
    return false
  }

  private async hashToTemp(source: string): Promise<{
    hash: string
    size: number
    temp: string
  }> {
    await this.ensureRoot()
    const temp = join(this.tmpRoot(), `${randomUUID()}.part`)
    const hash = createHash('sha256')
    let size = 0
    const sourceStream = createReadStream(source)
    sourceStream.on('data', (chunk: string | Buffer) => {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      hash.update(buffer)
      size += buffer.length
    })
    try {
      await pipeline(sourceStream, createWriteStream(temp))
      return { hash: hash.digest('hex'), size, temp }
    } catch (error) {
      await rm(temp, { force: true }).catch(() => undefined)
      throw error
    }
  }

  private async materialize(file: FilesFile, linkBlob = false): Promise<string> {
    await this.requireBlob(file)
    const directory = join(this.tmpRoot(), 'open', randomUUID())
    await mkdir(directory, { recursive: true })
    const safeName =
      normalizeFilesName(file.name) ?? `file-${file.id}${file.ext ? `.${file.ext}` : ''}`
    const target = join(directory, safeName.slice(0, FILES_MAX_NAME_LENGTH))
    if (linkBlob) {
      try {
        await link(this.blobPath(file.hash, file.tier), target)
        return target
      } catch {
        // Different volume or a filesystem without hard links: copy instead.
      }
    }
    await copyFile(this.blobPath(file.hash, file.tier), target)
    return target
  }
}

/** Used by the protocol handler: reject a path that escapes the workspace. */
export function isFilesBlobInsideRoot(root: string, path: string): boolean {
  return inside(resolve(root), resolve(path))
}
