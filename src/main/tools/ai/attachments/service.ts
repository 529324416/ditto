import { mkdir } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { BrowserWindow, dialog, shell } from 'electron'
import type { AttachmentFileManager } from 'wireclaw'
import type {
  AiAttachmentData,
  AiAttachmentStorageInfo,
  AiAttachmentStorageMode,
  AiAttachmentStorageResult
} from '../../../../shared/ai'
import { createSessionAttachmentManager } from './host'
import {
  assertAttachmentRootPaths,
  collectAttachmentStats,
  copyAttachmentRoot,
  isSameOrInside,
  isSamePath,
  removeAttachmentRoot
} from './migration'
import {
  ATTACHMENT_DEFAULT_DIRECTORY,
  AttachmentRootStore,
  defaultAttachmentRoot
} from './root-store'

export interface AttachmentWorkspaceRef {
  id: string
  rootPath: string
}

interface ResolvedAttachmentRoot {
  workspaceId: string
  workspaceRoot: string
  rootPath: string
  override: string | null
  mode: AiAttachmentStorageMode
  label: string
  inWorkspace: boolean
}

function emptyInfo(): AiAttachmentStorageInfo {
  return {
    mode: 'workspace',
    label: ATTACHMENT_DEFAULT_DIRECTORY,
    inWorkspace: true,
    overridden: false,
    sessionCount: 0,
    fileCount: 0,
    totalBytes: 0
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

/**
 * Owns Wireclaw attachment storage for the current workspace.
 *
 * Layout: `<root>/<sessionId>/<sha256>` plus `<sha256>.json`. The root is
 * `<workspace>/.wireclaw` unless the user picks a machine-local override.
 * Absolute paths stay in main; the renderer only sees a label and stats.
 */
export class AiAttachmentService {
  private readonly roots: AttachmentRootStore
  private readonly getWorkspace: () => AttachmentWorkspaceRef | null
  private readonly managers = new Map<
    string,
    { rootPath: string; manager: AttachmentFileManager }
  >()
  private migrating = false

  constructor(
    userDataPath: string,
    getWorkspace: () => AttachmentWorkspaceRef | null
  ) {
    this.roots = new AttachmentRootStore(userDataPath)
    this.getWorkspace = getWorkspace
  }

  private resolveCurrent(): ResolvedAttachmentRoot | null {
    const workspace = this.getWorkspace()
    if (!workspace) return null
    const override = this.roots.get(workspace.id)
    const rootPath = override ?? defaultAttachmentRoot(workspace.rootPath)
    return {
      workspaceId: workspace.id,
      workspaceRoot: workspace.rootPath,
      rootPath,
      override,
      mode: override ? 'custom' : 'workspace',
      label: override ? basename(rootPath) || rootPath : ATTACHMENT_DEFAULT_DIRECTORY,
      inWorkspace: isSameOrInside(workspace.rootPath, rootPath)
    }
  }

  private requireCurrent(): ResolvedAttachmentRoot {
    const current = this.resolveCurrent()
    if (!current) throw new Error('No workspace is open.')
    return current
  }

  async getInfo(): Promise<AiAttachmentStorageInfo> {
    const current = this.resolveCurrent()
    if (!current) return emptyInfo()
    const stats = await collectAttachmentStats(current.rootPath)
    return {
      mode: current.mode,
      label: current.label,
      inWorkspace: current.inWorkspace,
      overridden: Boolean(current.override),
      ...stats
    }
  }

  /** Lazily creates the per-session attachment manager used by the Session runtime. */
  async getManager(sessionId: string): Promise<AttachmentFileManager> {
    const current = this.requireCurrent()
    const key = `${current.workspaceId}:${sessionId}`
    const existing = this.managers.get(key)
    if (existing && existing.rootPath === current.rootPath) return existing.manager

    if (existing) {
      this.managers.delete(key)
      await existing.manager.close().catch(() => undefined)
    }

    const manager = createSessionAttachmentManager(current.rootPath, sessionId)
    this.managers.set(key, { rootPath: current.rootPath, manager })
    return manager
  }

  async readAttachment(
    sessionId: string,
    contentHash: string
  ): Promise<AiAttachmentData | null> {
    if (!/^[a-f0-9]{64}$/i.test(contentHash)) return null
    const manager = await this.getManager(sessionId)
    const file = await manager.get(contentHash)
    if (!file) return null
    // Chat renders attachments inline as data URLs; do not push huge payloads
    // through IPC just to show a filename chip.
    if (file.size > 20 * 1024 * 1024) return null
    return {
      contentHash: file.contentHash,
      name: file.name,
      mimeType: file.mimeType ?? null,
      size: file.size,
      contentBase64: Buffer.from(file.content).toString('base64')
    }
  }

  async closeAll(): Promise<void> {
    const entries = [...this.managers.values()]
    this.managers.clear()
    await Promise.all(entries.map((entry) => entry.manager.close().catch(() => undefined)))
  }

  /** Releases one session's cached attachment manager. */
  async release(sessionId: string): Promise<void> {
    const current = this.resolveCurrent()
    if (current) {
      const key = `${current.workspaceId}:${sessionId}`
      const entry = this.managers.get(key)
      if (entry) {
        this.managers.delete(key)
        await entry.manager.close().catch(() => undefined)
      }
      return
    }
    for (const [key, entry] of this.managers) {
      if (!key.endsWith(`:${sessionId}`)) continue
      this.managers.delete(key)
      await entry.manager.close().catch(() => undefined)
    }
  }

  async chooseRoot(owner?: BrowserWindow): Promise<AiAttachmentStorageResult> {
    const current = this.resolveCurrent()
    if (!current) return { canceled: false, error: 'No workspace is open.' }

    const options = {
      title: 'Choose AI Attachment Folder',
      defaultPath: current.rootPath,
      properties: ['openDirectory', 'createDirectory'] as const
    }
    const picked = owner
      ? await dialog.showOpenDialog(owner, { ...options, properties: [...options.properties] })
      : await dialog.showOpenDialog({ ...options, properties: [...options.properties] })
    const folderPath = picked.filePaths[0]
    if (picked.canceled || !folderPath) return { canceled: true }

    const target = resolve(folderPath)
    if (isSamePath(target, current.rootPath)) {
      return { canceled: false, info: await this.getInfo() }
    }

    try {
      this.assertTargetAllowed(current.workspaceRoot, target)
      assertAttachmentRootPaths(current.rootPath, target)
    } catch (error) {
      return { canceled: false, error: this.messageOf(error) }
    }

    const nextOverride = isSamePath(target, defaultAttachmentRoot(current.workspaceRoot))
      ? null
      : target
    return await this.runMigration(current, target, nextOverride, owner)
  }

  async resetRoot(owner?: BrowserWindow): Promise<AiAttachmentStorageResult> {
    const current = this.resolveCurrent()
    if (!current) return { canceled: false, error: 'No workspace is open.' }
    if (!current.override) {
      return { canceled: false, info: await this.getInfo() }
    }

    const target = defaultAttachmentRoot(current.workspaceRoot)
    try {
      this.assertTargetAllowed(current.workspaceRoot, target)
      assertAttachmentRootPaths(current.rootPath, target)
    } catch (error) {
      return { canceled: false, error: this.messageOf(error) }
    }

    return await this.runMigration(current, target, null, owner)
  }

  async reveal(): Promise<boolean> {
    const current = this.resolveCurrent()
    if (!current) return false
    await mkdir(current.rootPath, { recursive: true })
    const error = await shell.openPath(current.rootPath)
    return error === ''
  }

  private async runMigration(
    current: ResolvedAttachmentRoot,
    target: string,
    nextOverride: string | null,
    owner?: BrowserWindow
  ): Promise<AiAttachmentStorageResult> {
    if (this.migrating) {
      return { canceled: false, error: 'Another attachment migration is already running.' }
    }

    const stats = await collectAttachmentStats(current.rootPath)
    const label = nextOverride ? basename(target) || target : ATTACHMENT_DEFAULT_DIRECTORY
    const detail =
      stats.fileCount > 0
        ? `${stats.sessionCount} sessions · ${stats.fileCount} files · ${formatBytes(stats.totalBytes)} will be copied and verified, then the old folder is removed.`
        : 'There are no stored attachments yet; only the folder setting changes.'
    const options = {
      type: 'question' as const,
      buttons: ['MOVE', 'CANCEL'],
      defaultId: 0,
      cancelId: 1,
      message: `Move AI attachments to "${label}"?`,
      detail
    }
    const confirmed = owner
      ? await dialog.showMessageBox(owner, options)
      : await dialog.showMessageBox(options)
    if (confirmed.response !== 0) return { canceled: true }

    this.migrating = true
    try {
      await this.closeAll()
      await copyAttachmentRoot(current.rootPath, target)
      if (nextOverride) this.roots.set(current.workspaceId, nextOverride)
      else this.roots.clear(current.workspaceId)

      let warning: string | undefined
      try {
        if (!isSamePath(current.rootPath, target)) {
          await removeAttachmentRoot(current.rootPath)
        }
      } catch (error) {
        warning = `Attachments were moved, but the old folder could not be removed: ${this.messageOf(error)}`
      }

      return { canceled: false, info: await this.getInfo(), warning }
    } catch (error) {
      return { canceled: false, error: this.messageOf(error) }
    } finally {
      this.migrating = false
    }
  }

  private assertTargetAllowed(workspaceRoot: string, targetPath: string): void {
    const workspace = resolve(workspaceRoot)
    const target = resolve(targetPath)
    if (target === workspace) {
      throw new Error('Choose a folder other than the workspace root.')
    }
    for (const name of ['notes', 'files', 'modules', 'backups']) {
      if (isSameOrInside(join(workspace, name), target)) {
        throw new Error(`The attachment root cannot be inside ${name}/.`)
      }
    }
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : 'Attachment storage migration failed.'
  }
}
