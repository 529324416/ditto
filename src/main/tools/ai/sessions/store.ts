import { randomUUID } from 'node:crypto'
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
import { dirname, join, resolve, sep } from 'node:path'
import { SessionHistory, SessionSerializer } from 'wireclaw'
import {
  AI_SESSION_MAX_BYTES,
  AI_SESSION_MAX_COUNT,
  AI_SESSION_MAX_DEPTH,
  AI_SESSION_MAX_FOLDERS,
  AI_SESSION_TITLE_MAX,
  AI_SESSIONS_DIR,
  AI_SESSIONS_INDEX_FILE,
  AI_SESSIONS_META_DIR,
  aiSessionFolderOf,
  aiSessionIdFromPath,
  createEmptyAiSessionIndex,
  isAiSessionId,
  joinAiSessionPath,
  normalizeAiSessionFolderPath,
  normalizeAiSessionPath,
  sanitizeAiSessionEnvelope,
  sanitizeAiSessionIndex,
  type AiSessionEnvelope,
  type AiSessionFile,
  type AiSessionIndex,
  type AiSessionSummary,
  type AiSessionTree,
  type AiSessionWriteResult
} from '../../../../shared/ai-session'

export interface AiSessionStoreOptions {
  /** Resolved lazily so a workspace switch is picked up without re-creating the store. */
  getWorkspaceRoot: () => string
  /** Injected from Electron so deletes go to the OS recycle bin. */
  trashItem?: (absolutePath: string) => Promise<void>
  /** Touch the workspace manifest so folder-cloud sync sees native Session changes. */
  onSessionsChanged?: () => Promise<void> | void
  now?: () => Date
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

function safeTitle(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.trim().slice(0, AI_SESSION_TITLE_MAX)
}

/**
 * Workspace-scoped AI Session tree.
 *
 * - root: `<workspace>/ai/sessions/`
 * - files: `<folder...>/<sessionId>.json`; the title lives in the envelope
 * - folders are real directories; `.ditto/sessions.json` preserves empty folders
 *   and the last opened session id
 * - writes are temp-file + rename; deletes go to the OS recycle bin when injected
 */
export class AiSessionStore {
  private readonly getWorkspaceRoot: () => string
  private readonly trashItem?: (absolutePath: string) => Promise<void>
  private readonly onSessionsChanged?: () => Promise<void> | void
  private readonly now: () => Date

  constructor(options: AiSessionStoreOptions) {
    this.getWorkspaceRoot = options.getWorkspaceRoot
    this.trashItem = options.trashItem
    this.onSessionsChanged = options.onSessionsChanged
    this.now = options.now ?? (() => new Date())
  }

  private root(): string {
    return join(this.getWorkspaceRoot(), ...AI_SESSIONS_DIR.split('/'))
  }

  private indexPath(): string {
    return join(this.root(), AI_SESSIONS_META_DIR, AI_SESSIONS_INDEX_FILE)
  }

  private async notifyChanged(): Promise<void> {
    try {
      await this.onSessionsChanged?.()
    } catch (error) {
      console.warn('[ditto] AI session change could not touch the workspace manifest', error)
    }
  }

  private async ensureRoot(): Promise<string> {
    const root = this.root()
    const info = await lstat(root).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (info) {
      if (info.isSymbolicLink()) throw new Error('The AI sessions folder must not be a symbolic link')
      if (!info.isDirectory()) throw new Error('The AI sessions path is not a folder')
      return root
    }
    await mkdir(root, { recursive: true })
    return root
  }

  private async absolutePath(relativePath: string, includeLeaf: boolean): Promise<string> {
    const normalized = includeLeaf
      ? normalizeAiSessionPath(relativePath)
      : normalizeAiSessionFolderPath(relativePath)
    if (normalized === null) throw new Error('Invalid AI session path.')
    const root = await this.ensureRoot()
    const absolute = resolve(root, ...normalized.split('/').filter(Boolean))
    const prefix = root.endsWith(sep) ? root : `${root}${sep}`
    if (absolute !== root && !absolute.startsWith(prefix)) {
      throw new Error('AI session path escapes the sessions folder.')
    }

    const segments = normalized.split('/').filter(Boolean)
    const limit = segments.length
    let current = root
    for (let index = 0; index < limit; index += 1) {
      current = join(current, segments[index])
      const info = await lstat(current).catch((error: unknown) => {
        if (isNodeError(error) && error.code === 'ENOENT') return null
        throw error
      })
      if (!info) break
      if (info.isSymbolicLink()) throw new Error('AI session paths must not contain symbolic links.')
      if (index < limit - 1 && !info.isDirectory()) {
        throw new Error('AI session path component is not a folder.')
      }
    }
    return absolute
  }

  private async readIndex(): Promise<AiSessionIndex> {
    try {
      const raw = JSON.parse(await readFile(this.indexPath(), 'utf8')) as unknown
      return sanitizeAiSessionIndex(raw)
    } catch {
      return createEmptyAiSessionIndex()
    }
  }

  /**
   * Writes a temp file over the target. Windows can reject replacing a file
   * that another reader currently holds open (EPERM / EBUSY), so retry briefly
   * and fall back to a copy, mirroring the Notes store's atomic write.
   */
  private async replaceFile(temp: string, target: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await rename(temp, target)
        return
      } catch (error) {
        const code = isNodeError(error) ? error.code : ''
        const transient = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
        if (!transient) throw error
        if (attempt === 2) {
          await copyFile(temp, target)
          await rm(temp, { force: true })
          return
        }
        await new Promise((resolve) => setTimeout(resolve, 30 * (attempt + 1)))
      }
    }
  }

  private async writeIndex(index: AiSessionIndex): Promise<void> {
    const normalized = sanitizeAiSessionIndex(index)
    const path = this.indexPath()
    await mkdir(dirname(path), { recursive: true })
    const temp = `${path}.tmp-${randomUUID()}`
    await writeFile(temp, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8')
    await this.replaceFile(temp, path)
  }

  private async mergeFolders(folder: string): Promise<void> {
    const normalized = normalizeAiSessionFolderPath(folder)
    if (normalized === null || normalized === '') return
    const index = await this.readIndex()
    const folders = new Set(index.folders)
    const segments = normalized.split('/')
    for (let cursor = 1; cursor <= segments.length; cursor += 1) {
      folders.add(segments.slice(0, cursor).join('/'))
    }
    if (folders.size > AI_SESSION_MAX_FOLDERS) throw new Error('Too many AI session folders.')
    await this.writeIndex({ ...index, folders: [...folders].sort((a, b) => a.localeCompare(b)) })
  }

  private async removeIndexFolders(folder: string): Promise<void> {
    const normalized = normalizeAiSessionFolderPath(folder)
    if (!normalized) return
    const index = await this.readIndex()
    const folders = index.folders.filter(
      (entry) => entry !== normalized && !entry.startsWith(`${normalized}/`)
    )
    await this.writeIndex({ ...index, folders })
  }

  async list(): Promise<AiSessionTree> {
    const root = await this.ensureRoot()
    const index = await this.readIndex()
    const folders = new Set(index.folders)
    const sessions: AiSessionSummary[] = []
    let count = 0

    const walk = async (directory: string, relative: string): Promise<void> => {
      const entries = await readdir(directory, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.name === AI_SESSIONS_META_DIR) continue
        const childRelative = relative ? `${relative}/${entry.name}` : entry.name
        if (entry.isSymbolicLink()) continue
        if (entry.isDirectory()) {
          const normalized = normalizeAiSessionFolderPath(childRelative)
          if (normalized === null) continue
          if (normalized.split('/').length > AI_SESSION_MAX_DEPTH) continue
          folders.add(normalized)
          await walk(join(directory, entry.name), childRelative)
          continue
        }
        if (!entry.isFile()) continue
        const normalized = normalizeAiSessionPath(childRelative)
        if (!normalized) continue
        count += 1
        if (count > AI_SESSION_MAX_COUNT) {
          throw new Error('Too many AI sessions in this workspace.')
        }
        try {
          const file = await this.read(normalized)
          sessions.push({
            path: file.path,
            id: file.envelope.id,
            title: file.envelope.title,
            folder: aiSessionFolderOf(file.path),
            updatedAt: file.envelope.updatedAt,
            providerId: file.envelope.providerId,
            model: file.envelope.model,
            favorite: file.envelope.favorite,
            usage: file.envelope.usage,
            mtimeMs: file.mtimeMs
          })
        } catch {
          // Incomplete session files are ignored rather than blocking the tree.
        }
      }
    }

    await walk(root, '')
    sessions.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    return {
      folders: [...folders].sort((a, b) => a.localeCompare(b)),
      sessions,
      lastSessionId: index.lastSessionId
    }
  }

  async read(path: string): Promise<AiSessionFile> {
    const normalized = normalizeAiSessionPath(path)
    if (!normalized) throw new Error('Invalid AI session path.')
    const absolute = await this.absolutePath(normalized, true)
    const info = await stat(absolute).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (!info?.isFile()) throw new Error('AI session does not exist.')
    if (info.size > AI_SESSION_MAX_BYTES) throw new Error('AI session file is too large.')

    let raw: unknown
    try {
      raw = JSON.parse(await readFile(absolute, 'utf8'))
    } catch {
      throw new Error('AI session is not valid JSON.')
    }
    const envelope = sanitizeAiSessionEnvelope(raw)
    if (!envelope) throw new Error('AI session envelope is invalid.')
    if (envelope.id !== aiSessionIdFromPath(normalized)) {
      throw new Error('AI session id does not match its file name.')
    }
    return { path: normalized, mtimeMs: info.mtimeMs, envelope }
  }

  async create(
    folder: string,
    options: { title?: string; providerId?: AiSessionEnvelope['providerId']; model?: string | null } = {}
  ): Promise<AiSessionFile> {
    const normalizedFolder = normalizeAiSessionFolderPath(folder)
    if (normalizedFolder === null) throw new Error('Invalid AI session folder.')
    const tree = await this.list()
    if (tree.sessions.length >= AI_SESSION_MAX_COUNT) {
      throw new Error('Too many AI sessions in this workspace.')
    }

    const id = randomUUID()
    const now = this.now().toISOString()
    const history = new SessionHistory(id)
    const envelope: AiSessionEnvelope = {
      format: 'ditto.ai-session',
      schemaVersion: 1,
      id,
      title: safeTitle(options.title) || 'New session',
      createdAt: now,
      updatedAt: now,
      providerId: options.providerId ?? null,
      model: options.model?.trim().slice(0, 200) || null,
      configureId: null,
      configureSnapshot: null,
      favorite: false,
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      session: SessionSerializer.serialize(history)
    }
    const path = joinAiSessionPath(normalizedFolder, id)
    await this.writeEnvelope(path, envelope)
    await this.mergeFolders(normalizedFolder)
    await this.notifyChanged()
    return this.read(path)
  }

  async save(
    path: string,
    envelope: AiSessionEnvelope,
    expectedMtimeMs?: number
  ): Promise<AiSessionWriteResult> {
    const normalized = normalizeAiSessionPath(path)
    if (!normalized) throw new Error('Invalid AI session path.')
    if (envelope.id !== aiSessionIdFromPath(normalized)) {
      throw new Error('AI session id does not match its file name.')
    }
    const sanitized = sanitizeAiSessionEnvelope(envelope)
    if (!sanitized) throw new Error('AI session envelope is invalid.')

    // Round-trip through wireclaw so a corrupt message cannot be persisted.
    const history = SessionSerializer.deserialize(sanitized.session)
    const result = await this.writeEnvelope(normalized, {
      ...sanitized,
      session: SessionSerializer.serialize(history)
    }, expectedMtimeMs)
    if (result === 'saved') {
      await this.mergeFolders(aiSessionFolderOf(normalized))
      await this.notifyChanged()
    }
    return result
  }

  async rename(path: string, title: string): Promise<AiSessionFile> {
    const file = await this.read(path)
    const nextTitle = safeTitle(title)
    if (!nextTitle) throw new Error('AI session title is required.')
    const result = await this.save(
      file.path,
      { ...file.envelope, title: nextTitle, updatedAt: this.now().toISOString() },
      file.mtimeMs
    )
    if (result !== 'saved') throw new Error('AI session changed while renaming.')
    return this.read(file.path)
  }

  async setFavorite(path: string, favorite: boolean): Promise<AiSessionFile> {
    const file = await this.read(path)
    if (file.envelope.favorite === favorite) return file
    const result = await this.save(
      file.path,
      { ...file.envelope, favorite, updatedAt: file.envelope.updatedAt },
      file.mtimeMs
    )
    if (result !== 'saved') throw new Error('AI session changed while updating favorite.')
    return this.read(file.path)
  }

  async move(path: string, targetFolder: string): Promise<AiSessionFile> {
    const file = await this.read(path)
    const folder = normalizeAiSessionFolderPath(targetFolder)
    if (folder === null) throw new Error('Invalid AI session folder.')
    const destination = joinAiSessionPath(folder, file.envelope.id)
    if (destination === file.path) return file

    const source = await this.absolutePath(file.path, true)
    const target = await this.absolutePath(destination, true)
    await mkdir(dirname(target), { recursive: true })
    await rename(source, target)
    await this.mergeFolders(folder)
    await this.notifyChanged()
    return this.read(destination)
  }

  async remove(path: string): Promise<void> {
    const file = await this.read(path)
    const absolute = await this.absolutePath(file.path, true)
    if (this.trashItem) await this.trashItem(absolute)
    else await rm(absolute, { force: true })

    const index = await this.readIndex()
    if (index.lastSessionId === file.envelope.id) {
      await this.writeIndex({ ...index, lastSessionId: null })
    }
    await this.notifyChanged()
  }

  async createFolder(folder: string): Promise<string> {
    const normalized = normalizeAiSessionFolderPath(folder)
    if (!normalized) throw new Error('AI session folder name is required.')
    if (normalized.split('/').length > AI_SESSION_MAX_DEPTH) {
      throw new Error('AI session folder is too deep.')
    }
    const absolute = await this.absolutePath(normalized, false)
    await mkdir(absolute, { recursive: true })
    await this.mergeFolders(normalized)
    await this.notifyChanged()
    return normalized
  }

  async moveFolder(from: string, to: string): Promise<string> {
    const sourcePath = normalizeAiSessionFolderPath(from)
    const targetPath = normalizeAiSessionFolderPath(to)
    if (!sourcePath || !targetPath) throw new Error('Invalid AI session folder.')
    if (targetPath === sourcePath || targetPath.startsWith(`${sourcePath}/`)) {
      throw new Error('Cannot move an AI session folder into itself.')
    }

    const source = await this.absolutePath(sourcePath, false)
    const target = await this.absolutePath(targetPath, false)
    const targetInfo = await lstat(target).catch((error: unknown) => {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    })
    if (targetInfo) throw new Error('The destination AI session folder already exists.')

    await mkdir(dirname(target), { recursive: true })
    await rename(source, target)

    const index = await this.readIndex()
    const folders = new Set<string>()
    for (const entry of index.folders) {
      if (entry === sourcePath) folders.add(targetPath)
      else if (entry.startsWith(`${sourcePath}/`)) {
        folders.add(`${targetPath}${entry.slice(sourcePath.length)}`)
      } else {
        folders.add(entry)
      }
    }
    const segments = targetPath.split('/')
    for (let cursor = 1; cursor <= segments.length; cursor += 1) {
      folders.add(segments.slice(0, cursor).join('/'))
    }
    await this.writeIndex({
      ...index,
      folders: [...folders].sort((a, b) => a.localeCompare(b))
    })
    await this.notifyChanged()
    return targetPath
  }

  async removeFolder(folder: string): Promise<void> {
    const normalized = normalizeAiSessionFolderPath(folder)
    if (!normalized) throw new Error('AI session folder name is required.')
    const absolute = await this.absolutePath(normalized, false)
    if (this.trashItem) await this.trashItem(absolute)
    else await rm(absolute, { recursive: true, force: true })
    await this.removeIndexFolders(normalized)
    await this.notifyChanged()
  }

  async setLastSession(id: string | null): Promise<void> {
    if (id !== null && !isAiSessionId(id)) throw new Error('Invalid AI session id.')
    const index = await this.readIndex()
    await this.writeIndex({ ...index, lastSessionId: id })
  }

  private async writeEnvelope(
    path: string,
    envelope: AiSessionEnvelope,
    expectedMtimeMs?: number
  ): Promise<AiSessionWriteResult> {
    const normalized = normalizeAiSessionPath(path)
    if (!normalized) throw new Error('Invalid AI session path.')
    const absolute = await this.absolutePath(normalized, true)

    if (expectedMtimeMs !== undefined) {
      const info = await stat(absolute).catch((error: unknown) => {
        if (isNodeError(error) && error.code === 'ENOENT') return null
        throw error
      })
      if (!info?.isFile()) return 'missing'
      if (Math.abs(info.mtimeMs - expectedMtimeMs) > 1) return 'conflict'
    }

    const serialized = `${JSON.stringify(envelope, null, 2)}\n`
    if (Buffer.byteLength(serialized, 'utf8') > AI_SESSION_MAX_BYTES) {
      throw new Error('AI session is too large.')
    }
    await mkdir(dirname(absolute), { recursive: true })
    const temp = `${absolute}.tmp-${randomUUID()}`
    await writeFile(temp, serialized, 'utf8')
    await this.replaceFile(temp, absolute)
    return 'saved'
  }
}
