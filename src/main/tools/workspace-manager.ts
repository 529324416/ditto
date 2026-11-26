import { randomUUID } from 'node:crypto'
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { isValidDocumentKey, type DocumentWriteOptions, type JsonDocument } from '../../shared/documents'
import { NOTES_DIR_NAME } from '../../shared/notes'
import {
  WORKSPACE_EXPORT_FORMAT,
  WORKSPACE_EXPORT_FORMAT_VERSION,
  WORKSPACE_MANIFEST_SCHEMA_VERSION,
  WORKSPACE_REGISTRY_SCHEMA_VERSION,
  isWorkspaceBundle,
  type CloudSyncStatus,
  type WorkspaceBundle,
  type ModuleBackupEntry,
  type WorkspaceModuleSnapshot,
  type WorkspaceState,
  type WorkspaceStorageMode,
  type WorkspaceSummary
} from '../../shared/workspace'
import { JsonDocumentStore } from './json-document-store'
import { exportNotesArchive, importNotesArchive } from './notes-archive'
import {
  applyFolderSnapshot,
  folderSnapshotDir,
  folderSnapshotManifestPath,
  readFolderSnapshot,
  writeFolderSnapshot,
  type FolderSnapshotManifest
} from './folder-snapshot'
import { backupWorkspace, restoreWorkspaceBackup } from './git-sync/backup'
import {
  buildWorkspaceArchiveManifest,
  extractWorkspaceArchive,
  validateWorkspaceArchive,
  writeWorkspaceArchive
} from './workspace-archive'

interface RegistryEntry {
  id: string
  rootPath: string
  lastOpenedAt: string
  mode?: WorkspaceStorageMode
}

interface RegistryFile {
  schemaVersion: number
  currentWorkspaceId: string | null
  workspaces: RegistryEntry[]
  legacyMigratedAt?: string
}

interface ModuleEntry {
  schemaVersion: number
  updatedAt: string
}

interface WorkspaceManifest {
  schemaVersion: number
  id: string
  createdAt: string
  updatedAt: string
  modules: Record<string, ModuleEntry>
}

interface SyncEntry {
  folderPath: string
  lastLocalUpdatedAt?: string
  lastRemoteUpdatedAt?: string
  lastSyncedAt?: string
}

interface SyncFile {
  schemaVersion: number
  workspaces: Record<string, SyncEntry>
}

export interface CloudSyncAdapter {
  status(): Promise<CloudSyncStatus>
  link(folderPath: string): Promise<CloudSyncStatus>
  unlink(): Promise<CloudSyncStatus>
  push(): Promise<CloudSyncStatus>
  pull(): Promise<{ status: CloudSyncStatus; moduleIds: string[] }>
}

/**
 * Storage boundary for workspaces. A Workspace is a user-owned folder; the
 * registry only remembers its local root path. A future cloud adapter can
 * implement this same contract without changing feature modules or IPC.
 */
export interface WorkspaceRepository {
  initialize(): Promise<void>
  getState(): WorkspaceState
  getCurrentWorkspaceId(): string
  getCurrentRootPath(): string
  touchCurrent(): Promise<void>
  getWorkspaceById(id: string): WorkspaceSummary | null
  setWorkspaceMode(id: string, mode: WorkspaceStorageMode): Promise<void>
  refreshCurrent(): Promise<WorkspaceState>
  refreshWorkspace(id: string): Promise<WorkspaceState>
  hasFolderSync(id: string): Promise<boolean>
  openFolder(rootPath: string, mode?: WorkspaceStorageMode): Promise<WorkspaceState>
  switch(id: string): Promise<WorkspaceState>
  locate(id: string, rootPath: string): Promise<WorkspaceState>
  forget(id: string): Promise<WorkspaceState>
  readModule<T = unknown>(key: string): Promise<JsonDocument<T> | null>
  writeModule<T>(key: string, data: T, options?: DocumentWriteOptions): Promise<JsonDocument<T>>
  deleteModule(key: string): Promise<void>
  listModules(): Promise<string[]>
  exportModule(key: string): Promise<WorkspaceModuleSnapshot>
  listBackups(): Promise<ModuleBackupEntry[]>
  restoreBackup(fileName: string): Promise<string>
  exportCurrent(): Promise<WorkspaceBundle>
  exportArchive(targetPath: string): Promise<void>
  importIntoFolder(bundle: unknown, rootPath: string): Promise<WorkspaceState>
  importArchive(archivePath: string, rootPath: string): Promise<WorkspaceState>
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

function nowISO(): string {
  return new Date().toISOString()
}

function cleanFolderName(path: string): string {
  const name = basename(resolve(path)).trim()
  if (!name) throw new Error('Choose a folder with a valid name')
  return name
}

function backupStamp(): string {
  return nowISO().replace(/[:.]/g, '-')
}

function pathKey(path: string): string {
  const normalized = resolve(path)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

export class WorkspaceManager implements WorkspaceRepository, CloudSyncAdapter {
  private readonly workspacesRoot: string
  private readonly registryPath: string
  private readonly syncPath: string
  private readonly legacyRoot: string
  private readonly appId: string
  private readonly appVersion: string
  private readonly defaultWorkspacePath: string
  private registry: RegistryFile | null = null
  private ready: Promise<void> | null = null

  constructor(options: {
    userDataPath: string
    appId: string
    appVersion: string
  }) {
    this.workspacesRoot = join(options.userDataPath, 'workspaces')
    this.registryPath = join(this.workspacesRoot, 'registry.json')
    this.syncPath = join(this.workspacesRoot, 'sync.json')
    this.legacyRoot = join(options.userDataPath, 'documents')
    this.defaultWorkspacePath = join(this.workspacesRoot, 'Local Workspace')
    this.appId = options.appId
    this.appVersion = options.appVersion
  }

  initialize(): Promise<void> {
    if (this.ready) return this.ready
    this.ready = this.initializeInternal()
    return this.ready
  }

  getState(): WorkspaceState {
    return this.stateFromEntries(this.requireRegistry())
  }

  getCurrentWorkspaceId(): string {
    return this.currentEntry().id
  }

  getCurrentRootPath(): string {
    return this.currentRoot()
  }

  /**
   * Mark the current workspace as changed. Notes are native files outside the
   * module document store, so their mutations must touch the manifest for
   * folder-cloud sync status to notice them.
   */
  async touchCurrent(): Promise<void> {
    await this.initialize()
    const entry = this.currentEntry()
    const manifest = await this.requireManifest(entry.rootPath)
    manifest.updatedAt = nowISO()
    await this.writeManifest(entry.rootPath, manifest)
  }

  getWorkspaceById(id: string): WorkspaceSummary | null {
    const registry = this.requireRegistry()
    if (!registry.workspaces.some((entry) => entry.id === id)) return null
    return this.stateFromEntries(registry).workspaces.find((entry) => entry.id === id) ?? null
  }

  async setWorkspaceMode(id: string, mode: WorkspaceStorageMode): Promise<void> {
    await this.initialize()
    const entry = this.requireRegistry().workspaces.find((item) => item.id === id)
    if (!entry) throw new Error('Workspace is not registered')
    entry.mode = mode
    await this.persistRegistry()
  }

  async refreshCurrent(): Promise<WorkspaceState> {
    await this.initialize()
    const entry = this.currentEntry()
    await this.requireManifest(entry.rootPath)
    await this.persistRegistry()
    return this.stateFromEntries(this.requireRegistry())
  }

  async refreshWorkspace(id: string): Promise<WorkspaceState> {
    await this.initialize()
    const entry = this.requireRegistry().workspaces.find((item) => item.id === id)
    if (!entry) throw new Error('Workspace is not registered')
    await this.requireManifest(entry.rootPath)
    await this.persistRegistry()
    return this.stateFromEntries(this.requireRegistry())
  }

  async hasFolderSync(id: string): Promise<boolean> {
    await this.initialize()
    const sync = await this.readSyncConfig()
    return Boolean(sync.workspaces[id])
  }

  async openFolder(rootPath: string, mode: WorkspaceStorageMode = 'local'): Promise<WorkspaceState> {
    await this.initialize()
    return this.openFolderInternal(rootPath, mode)
  }

  async switch(id: string): Promise<WorkspaceState> {
    await this.initialize()
    const registry = this.requireRegistry()
    const entry = registry.workspaces.find((item) => item.id === id)
    if (!entry) throw new Error('Workspace is not registered')
    const manifest = await this.readManifest(entry.rootPath, false)
    if (!manifest) throw new Error('Workspace metadata is missing or invalid')
    registry.currentWorkspaceId = entry.id
    entry.lastOpenedAt = nowISO()
    await this.persistRegistry()
    return this.stateFromEntries(registry)
  }

  async forget(id: string): Promise<WorkspaceState> {
    await this.initialize()
    const registry = this.requireRegistry()
    if (registry.currentWorkspaceId === id) {
      throw new Error('Switch to another workspace before removing this one from the registry')
    }
    const index = registry.workspaces.findIndex((entry) => entry.id === id)
    if (index < 0) throw new Error('Workspace is not registered')
    registry.workspaces.splice(index, 1)
    await this.persistRegistry()
    return this.stateFromEntries(registry)
  }

  async locate(id: string, rootPath: string): Promise<WorkspaceState> {
    await this.initialize()
    const registry = this.requireRegistry()
    const entry = registry.workspaces.find((item) => item.id === id)
    if (!entry) throw new Error('Workspace is not registered')
    const root = resolve(rootPath)
    await this.assertDirectory(root)
    const manifest = await this.requireManifest(root)
    if (manifest.id !== id) {
      throw new Error('Selected folder belongs to a different workspace')
    }
    entry.rootPath = root
    entry.lastOpenedAt = nowISO()
    registry.currentWorkspaceId = id
    await this.persistRegistry()
    return this.stateFromEntries(registry)
  }

  async readModule<T = unknown>(key: string): Promise<JsonDocument<T> | null> {
    await this.initialize()
    return this.store().read<T>(key)
  }

  async writeModule<T>(
    key: string,
    data: T,
    options?: DocumentWriteOptions
  ): Promise<JsonDocument<T>> {
    await this.initialize()
    return this.writeModuleToCurrent(key, data, options)
  }

  async deleteModule(key: string): Promise<void> {
    await this.initialize()
    if (!isValidDocumentKey(key)) throw new Error('Invalid document key')
    await this.store().delete(key)
    await this.removeManifestModule(this.currentRoot(), key)
  }

  async listModules(): Promise<string[]> {
    await this.initialize()
    return this.store().list()
  }

  async exportModule(key: string): Promise<WorkspaceModuleSnapshot> {
    await this.initialize()
    if (!isValidDocumentKey(key)) throw new Error('Invalid module id')
    const document = await this.store().read(key)
    if (!document) throw new Error(`Module "${key}" has no local data`)
    return {
      id: key,
      schemaVersion: document.schemaVersion,
      updatedAt: document.updatedAt,
      data: document.data
    }
  }

  async listBackups(): Promise<ModuleBackupEntry[]> {
    await this.initialize()
    const backupsDir = join(this.currentRoot(), 'backups')
    let names: string[]
    try {
      names = await readdir(backupsDir)
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') return []
      throw error
    }

    const entries: ModuleBackupEntry[] = []
    for (const fileName of names) {
      if (!fileName.endsWith('.json')) continue
      const filePath = join(backupsDir, fileName)
      const info = await stat(filePath).catch(() => null)
      if (!info?.isFile()) continue
      const raw = await this.readJson(filePath, true).catch(() => null)
      if (!raw || typeof raw !== 'object') continue
      const document = raw as Record<string, unknown>
      if (
        typeof document.key !== 'string' ||
        !isValidDocumentKey(document.key) ||
        typeof document.schemaVersion !== 'number' ||
        !Number.isInteger(document.schemaVersion) ||
        document.schemaVersion < 1 ||
        !('data' in document)
      ) {
        continue
      }
      entries.push({
        fileName,
        moduleId: document.key,
        schemaVersion: document.schemaVersion,
        createdAt: info.mtime.toISOString(),
        size: info.size
      })
    }
    return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async restoreBackup(fileName: string): Promise<string> {
    await this.initialize()
    if (fileName !== basename(fileName) || !fileName.endsWith('.json')) {
      throw new Error('Invalid backup file name')
    }
    const root = this.currentRoot()
    const filePath = join(root, 'backups', fileName)
    const raw = await this.readJson(filePath, false)
    if (!raw || typeof raw !== 'object') throw new Error('Backup file is not a valid document')
    const document = raw as Record<string, unknown>
    if (
      typeof document.key !== 'string' ||
      !isValidDocumentKey(document.key) ||
      typeof document.schemaVersion !== 'number' ||
      !Number.isInteger(document.schemaVersion) ||
      document.schemaVersion < 1 ||
      !('data' in document)
    ) {
      throw new Error('Backup file has an invalid document envelope')
    }
    await this.writeModule(document.key, document.data, {
      schemaVersion: document.schemaVersion,
      backup: true
    })
    return document.key
  }

  async exportCurrent(): Promise<WorkspaceBundle> {
    await this.initialize()
    const entry = this.currentEntry()
    const manifest = await this.requireManifest(entry.rootPath)
    const modules: WorkspaceModuleSnapshot[] = []
    for (const key of await this.store().list()) {
      const document = await this.store().read(key)
      if (!document) continue
      modules.push({
        id: key,
        schemaVersion: document.schemaVersion,
        updatedAt: document.updatedAt,
        data: document.data
      })
    }
    const notes = await exportNotesArchive(join(entry.rootPath, NOTES_DIR_NAME))
    return {
      format: WORKSPACE_EXPORT_FORMAT,
      formatVersion: WORKSPACE_EXPORT_FORMAT_VERSION,
      appId: this.appId,
      appVersion: this.appVersion,
      exportedAt: nowISO(),
      workspace: {
        name: cleanFolderName(entry.rootPath),
        createdAt: manifest.createdAt,
        updatedAt: manifest.updatedAt
      },
      modules,
      ...(notes ? { notes } : {})
    }
  }

  async exportArchive(targetPath: string): Promise<void> {
    await this.initialize()
    const entry = this.currentEntry()
    const manifest = await buildWorkspaceArchiveManifest(
      entry.rootPath,
      this.appId,
      this.appVersion,
      cleanFolderName(entry.rootPath)
    )
    await writeWorkspaceArchive(entry.rootPath, targetPath, manifest)
  }

  async importIntoFolder(value: unknown, rootPath: string): Promise<WorkspaceState> {
    await this.initialize()
    if (!isWorkspaceBundle(value)) throw new Error('Unsupported workspace file')
    if (value.appId !== this.appId) throw new Error('Workspace belongs to another application')

    const root = resolve(rootPath)
    await this.assertDirectory(root)
    const entries = await readdir(root)
    if (entries.length > 0) {
      throw new Error('Import destination must be an empty folder')
    }

    let manifest: WorkspaceManifest | null = null
    const registry = this.requireRegistry()
    const duplicate = registry.workspaces.find((item) => pathKey(item.rootPath) === pathKey(root))
    if (duplicate) throw new Error('This folder is already registered as a Workspace')

    try {
      manifest = await this.initializeWorkspaceAt(root)
      const store = new JsonDocumentStore(this.modulesDir(root))
      for (const module of value.modules) {
        if (!isValidDocumentKey(module.id)) throw new Error(`Invalid module id: ${module.id}`)
        await store.write(module.id, module.data, { schemaVersion: module.schemaVersion })
        manifest.modules[module.id] = {
          schemaVersion: module.schemaVersion,
          updatedAt: nowISO()
        }
      }
      if (value.notes) {
        await importNotesArchive(join(root, NOTES_DIR_NAME), value.notes)
      }
      manifest.updatedAt = nowISO()
      await this.writeManifest(root, manifest)
    } catch (error) {
      await this.cleanupFailedWorkspace(root)
      throw error
    }

    const entry: RegistryEntry = {
      id: manifest.id,
      rootPath: root,
      lastOpenedAt: nowISO(),
      mode: 'local'
    }
    registry.workspaces.push(entry)
    registry.currentWorkspaceId = entry.id
    await this.persistRegistry()
    return this.stateFromEntries(registry)
  }

  async importArchive(archivePath: string, rootPath: string): Promise<WorkspaceState> {
    await this.initialize()
    const root = resolve(rootPath)
    await this.assertDirectory(root)
    const entries = await readdir(root)
    if (entries.length > 0) throw new Error('Import destination must be an empty folder')
    const registry = this.requireRegistry()
    if (registry.workspaces.some((item) => pathKey(item.rootPath) === pathKey(root))) {
      throw new Error('This folder is already registered as a Workspace')
    }

    const temp = join(this.workspacesRoot, `import-tmp-${randomUUID()}`)
    try {
      const archive = await extractWorkspaceArchive(archivePath, temp)
      await validateWorkspaceArchive(temp, archive, this.appId)
      const manifest = await this.initializeWorkspaceAt(root)
      const store = new JsonDocumentStore(this.modulesDir(root))
      const moduleFiles = await readdir(join(temp, 'modules')).catch(() => [] as string[])
      for (const name of moduleFiles) {
        if (!name.endsWith('.json')) continue
        const moduleId = name.slice(0, -5)
        if (!isValidDocumentKey(moduleId)) throw new Error(`Invalid module id: ${moduleId}`)
        const document = JSON.parse(await readFile(join(temp, 'modules', name), 'utf8')) as {
          schemaVersion: number
          data: unknown
        }
        const written = await store.write(moduleId, document.data, {
          schemaVersion: document.schemaVersion
        })
        manifest.modules[moduleId] = {
          schemaVersion: written.schemaVersion,
          updatedAt: written.updatedAt
        }
      }
      const notes = join(temp, NOTES_DIR_NAME)
      if (await stat(notes).then((info) => info.isDirectory(), () => false)) {
        await cp(notes, join(root, NOTES_DIR_NAME), { recursive: true, force: true })
      }
      const files = join(temp, 'files')
      if (await stat(files).then((info) => info.isDirectory(), () => false)) {
        await cp(files, join(root, 'files'), { recursive: true, force: true })
      }
      const ai = join(temp, 'ai')
      if (await stat(ai).then((info) => info.isDirectory(), () => false)) {
        await cp(ai, join(root, 'ai'), { recursive: true, force: true })
      }
      const scripts = join(temp, 'scripts')
      if (await stat(scripts).then((info) => info.isDirectory(), () => false)) {
        await cp(scripts, join(root, 'scripts'), { recursive: true, force: true })
      }
      manifest.updatedAt = nowISO()
      await this.writeManifest(root, manifest)
      const entry: RegistryEntry = {
        id: manifest.id,
        rootPath: root,
        lastOpenedAt: nowISO(),
        mode: 'local'
      }
      registry.workspaces.push(entry)
      registry.currentWorkspaceId = entry.id
      await this.persistRegistry()
      return this.stateFromEntries(registry)
    } catch (error) {
      await this.cleanupFailedWorkspace(root)
      throw error
    } finally {
      await rm(temp, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  async status(): Promise<CloudSyncStatus> {
    await this.initialize()
    const entry = this.currentEntry()
    const manifest = await this.requireManifest(entry.rootPath)
    const sync = await this.readSyncConfig()
    const link = sync.workspaces[entry.id]
    if (!link) {
      return {
        linked: false,
        state: 'not-linked',
        localUpdatedAt: manifest.updatedAt
      }
    }

    const folderPath = link.folderPath
    const folderInfo = await stat(folderPath).catch(() => null)
    if (!folderInfo?.isDirectory()) {
      return {
        linked: true,
        state: 'error',
        folderPath,
        localUpdatedAt: manifest.updatedAt,
        message: 'Cloud sync folder is missing or inaccessible'
      }
    }

    let remoteUpdatedAt: string | null = null
    let remote: WorkspaceBundle | null = null
    try {
      const snapshotPath = folderSnapshotManifestPath(folderPath, entry.id)
      const snapshotInfo = await stat(snapshotPath).catch(() => null)
      if (snapshotInfo?.isFile()) {
        const snapshot = await readFolderSnapshot(folderPath, entry.id)
        if (!snapshot || snapshot.appId !== this.appId) {
          throw new Error('Cloud directory snapshot is invalid or incompatible')
        }
        remoteUpdatedAt = snapshot.workspace.updatedAt
      } else {
        const directory = await stat(folderSnapshotDir(folderPath, entry.id)).catch(() => null)
        if (directory?.isDirectory()) {
          throw new Error('Cloud directory snapshot is missing its manifest')
        }
        remote = await this.readCloudBundle(this.cloudFilePath(folderPath, entry.id))
        remoteUpdatedAt = remote?.workspace.updatedAt ?? null
      }
    } catch (error) {
      return {
        linked: true,
        state: 'error',
        folderPath,
        localUpdatedAt: manifest.updatedAt,
        lastSyncedAt: link.lastSyncedAt,
        message: error instanceof Error ? error.message : 'Cloud snapshot is invalid'
      }
    }

    if (!remoteUpdatedAt) {
      return {
        linked: true,
        state: 'local-only',
        folderPath,
        localUpdatedAt: manifest.updatedAt,
        lastSyncedAt: link.lastSyncedAt
      }
    }

    const lastLocal = link.lastLocalUpdatedAt
    const lastRemote = link.lastRemoteUpdatedAt
    let state: CloudSyncStatus['state']
    let message: string | undefined
    if (!lastLocal || !lastRemote) {
      state = 'conflict'
      message = 'Local and cloud snapshots have no common sync baseline'
    } else {
      const localChanged = manifest.updatedAt !== lastLocal
      const remoteChanged = remoteUpdatedAt !== lastRemote
      if (localChanged && remoteChanged) {
        state = 'conflict'
        message = 'Both local and cloud changed since the last sync'
      } else if (localChanged) {
        state = 'local-ahead'
      } else if (remoteChanged) {
        state = 'remote-ahead'
      } else {
        state = 'clean'
      }
    }

    return {
      linked: true,
      state,
      folderPath,
      localUpdatedAt: manifest.updatedAt,
      remoteUpdatedAt,
      lastSyncedAt: link.lastSyncedAt,
      message
    }
  }

  async link(folderPath: string): Promise<CloudSyncStatus> {
    await this.initialize()
    const root = resolve(folderPath)
    await this.assertDirectory(root)
    const entry = this.currentEntry()
    const sync = await this.readSyncConfig()
    sync.workspaces[entry.id] = { folderPath: root }
    await this.persistSyncConfig(sync)
    return this.status()
  }

  async unlink(): Promise<CloudSyncStatus> {
    await this.initialize()
    const entry = this.currentEntry()
    const sync = await this.readSyncConfig()
    delete sync.workspaces[entry.id]
    await this.persistSyncConfig(sync)
    return this.status()
  }

  async push(): Promise<CloudSyncStatus> {
    await this.initialize()
    const entry = this.currentEntry()
    const status = await this.status()
    if (!status.linked || !status.folderPath) throw new Error('Link a cloud folder first')
    if (status.state === 'error') throw new Error(status.message ?? 'Cloud sync is unavailable')
    const sync = await this.readSyncConfig()
    const link = sync.workspaces[entry.id]
    if (!link) throw new Error('Link a cloud folder first')

    const snapshot = await writeFolderSnapshot(
      entry.rootPath,
      link.folderPath,
      entry.id,
      {
        appId: this.appId,
        appVersion: this.appVersion,
        workspaceName: cleanFolderName(entry.rootPath)
      }
    )
    await rm(this.cloudFilePath(link.folderPath, entry.id), { force: true }).catch(() => undefined)
    link.lastLocalUpdatedAt = snapshot.workspace.updatedAt
    link.lastRemoteUpdatedAt = snapshot.workspace.updatedAt
    link.lastSyncedAt = nowISO()
    await this.persistSyncConfig(sync)
    return this.status()
  }

  async pull(): Promise<{ status: CloudSyncStatus; moduleIds: string[] }> {
    await this.initialize()
    const entry = this.currentEntry()
    const status = await this.status()
    if (!status.linked || !status.folderPath) throw new Error('Link a cloud folder first')
    const snapshotManifestPath = folderSnapshotManifestPath(status.folderPath, entry.id)
    const snapshotInfo = await stat(snapshotManifestPath).catch(() => null)
    if (snapshotInfo?.isFile()) {
      const snapshot = await readFolderSnapshot(status.folderPath, entry.id)
      if (!snapshot || snapshot.appId !== this.appId) {
        throw new Error('Cloud directory snapshot is invalid or incompatible')
      }
      if (snapshot.workspace.id !== entry.id) {
        throw new Error('Cloud snapshot belongs to a different workspace')
      }
      return await this.pullFolderSnapshot(entry, status.folderPath, snapshot)
    }
    if (await stat(folderSnapshotDir(status.folderPath, entry.id)).then(
      (info) => info.isDirectory(),
      () => false
    )) {
      throw new Error('Cloud directory snapshot is missing its manifest')
    }

    const remote = await this.readCloudBundle(this.cloudFilePath(status.folderPath, entry.id))
    if (!remote) throw new Error('No cloud snapshot exists yet')
    if (remote.appId !== this.appId) throw new Error('Cloud snapshot belongs to another application')

    const moduleIds: string[] = []
    for (const module of remote.modules) {
      if (!isValidDocumentKey(module.id)) throw new Error(`Invalid module id: ${module.id}`)
      moduleIds.push(module.id)
    }

    const root = entry.rootPath
    const modulesDir = this.modulesDir(root)
    const notesDir = join(root, NOTES_DIR_NAME)
    const backupDir = join(root, 'backups', `cloud-${backupStamp()}`)
    const backupModulesDir = join(backupDir, 'modules')
    const backupNotesDir = join(backupDir, 'notes')
    await mkdir(backupDir, { recursive: true })
    let hadModules = true
    try {
      await cp(modulesDir, backupModulesDir, { recursive: true })
    } catch (error) {
      if (!isNodeError(error) || error.code !== 'ENOENT') throw error
      hadModules = false
    }
    let hadNotes = true
    try {
      await cp(notesDir, backupNotesDir, { recursive: true })
    } catch (error) {
      if (!isNodeError(error) || error.code !== 'ENOENT') throw error
      hadNotes = false
    }

    const manifest = await this.requireManifest(root)
    try {
      await rm(modulesDir, { recursive: true, force: true })
      const store = new JsonDocumentStore(modulesDir)
      const nextModules: Record<string, ModuleEntry> = {}
      for (const module of remote.modules) {
        const document = await store.write(module.id, module.data, {
          schemaVersion: module.schemaVersion
        })
        nextModules[module.id] = {
          schemaVersion: document.schemaVersion,
          updatedAt: document.updatedAt
        }
      }
      if (remote.notes) {
        await importNotesArchive(notesDir, remote.notes)
      }
      manifest.modules = nextModules
      manifest.updatedAt = nowISO()
      await this.writeManifest(root, manifest)
    } catch (error) {
      await rm(modulesDir, { recursive: true, force: true })
      if (hadModules) await cp(backupModulesDir, modulesDir, { recursive: true })
      if (remote.notes) {
        await rm(notesDir, { recursive: true, force: true })
        if (hadNotes) await cp(backupNotesDir, notesDir, { recursive: true })
      }
      throw error
    }

    const sync = await this.readSyncConfig()
    const link = sync.workspaces[entry.id]
    if (!link) throw new Error('Cloud folder link was lost')
    link.lastLocalUpdatedAt = manifest.updatedAt
    link.lastRemoteUpdatedAt = remote.workspace.updatedAt
    link.lastSyncedAt = nowISO()
    await this.persistSyncConfig(sync)
    return { status: await this.status(), moduleIds }
  }

  private async pullFolderSnapshot(
    entry: RegistryEntry,
    folderPath: string,
    snapshot: FolderSnapshotManifest
  ): Promise<{ status: CloudSyncStatus; moduleIds: string[] }> {
    const moduleIds: string[] = []
    const nextModules: Record<string, ModuleEntry> = {}
    for (const module of snapshot.modules) {
      if (!isValidDocumentKey(module.id)) throw new Error(`Invalid module id: ${module.id}`)
      moduleIds.push(module.id)
      nextModules[module.id] = {
        schemaVersion: module.schemaVersion,
        updatedAt: module.updatedAt
      }
    }

    const root = entry.rootPath
    const backup = await backupWorkspace(root, new Date())
    try {
      await applyFolderSnapshot(folderSnapshotDir(folderPath, entry.id), root)
      const manifest = await this.requireManifest(root)
      manifest.modules = nextModules
      manifest.updatedAt = nowISO()
      await this.writeManifest(root, manifest)
      const sync = await this.readSyncConfig()
      const link = sync.workspaces[entry.id]
      if (!link) throw new Error('Cloud folder link was lost')
      link.lastLocalUpdatedAt = manifest.updatedAt
      link.lastRemoteUpdatedAt = snapshot.workspace.updatedAt
      link.lastSyncedAt = nowISO()
      await this.persistSyncConfig(sync)
      const state = await this.refreshCurrent()
      void state
    } catch (error) {
      await restoreWorkspaceBackup(root, backup.directory)
      throw error
    }

    return { status: await this.status(), moduleIds }
  }

  private cloudFilePath(folderPath: string, workspaceId: string): string {
    return join(folderPath, `ditto-workspace-${workspaceId}.ditto`)
  }

  private async readCloudBundle(path: string): Promise<WorkspaceBundle | null> {
    const info = await stat(path).catch(() => null)
    if (!info?.isFile()) return null
    const value = await this.readJson(path, false)
    if (!isWorkspaceBundle(value)) throw new Error('Cloud snapshot is invalid or incompatible')
    return value
  }

  private async readSyncConfig(): Promise<SyncFile> {
    const value = await this.readJson(this.syncPath, true).catch(() => null)
    const workspaces: Record<string, SyncEntry> = {}
    if (value && typeof value === 'object') {
      const raw = (value as { workspaces?: unknown }).workspaces
      if (raw && typeof raw === 'object') {
        for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
          if (!entry || typeof entry !== 'object') continue
          const candidate = entry as Partial<SyncEntry>
          if (typeof candidate.folderPath !== 'string' || !candidate.folderPath) continue
          workspaces[id] = {
            folderPath: candidate.folderPath,
            ...(typeof candidate.lastLocalUpdatedAt === 'string'
              ? { lastLocalUpdatedAt: candidate.lastLocalUpdatedAt }
              : {}),
            ...(typeof candidate.lastRemoteUpdatedAt === 'string'
              ? { lastRemoteUpdatedAt: candidate.lastRemoteUpdatedAt }
              : {}),
            ...(typeof candidate.lastSyncedAt === 'string'
              ? { lastSyncedAt: candidate.lastSyncedAt }
              : {})
          }
        }
      }
    }
    return { schemaVersion: 1, workspaces }
  }

  private async persistSyncConfig(sync: SyncFile): Promise<void> {
    await this.writeJson(this.syncPath, sync)
  }

  private async initializeInternal(): Promise<void> {
    await mkdir(this.workspacesRoot, { recursive: true })
    const loaded = await this.readRegistry()
    const registry: RegistryFile = loaded ?? {
      schemaVersion: WORKSPACE_REGISTRY_SCHEMA_VERSION,
      currentWorkspaceId: null,
      workspaces: []
    }
    registry.schemaVersion = WORKSPACE_REGISTRY_SCHEMA_VERSION

    const normalized: RegistryEntry[] = []
    const seenIds = new Set<string>()
    const seenPaths = new Set<string>()
    for (const entry of registry.workspaces) {
      if (!entry || typeof entry.rootPath !== 'string') continue
      const root = resolve(entry.rootPath)
      const key = pathKey(root)
      if (seenPaths.has(key)) continue
      const manifest = await this.readManifest(root, true)
      const id = manifest?.id ?? entry.id
      if (seenIds.has(id)) continue
      seenPaths.add(key)
      seenIds.add(id)
      normalized.push({
        id,
        rootPath: root,
        lastOpenedAt:
          typeof entry.lastOpenedAt === 'string'
            ? entry.lastOpenedAt
            : (manifest?.updatedAt ?? nowISO()),
        mode: entry.mode === 'cloud' ? 'cloud' : 'local'
      })
    }
    registry.workspaces = normalized

    const available = registry.workspaces.filter((entry) =>
      this.manifestCache.has(entry.rootPath)
    )
    if (available.length === 0) {
      const defaultEntry = await this.ensureDefaultWorkspace()
      registry.workspaces.push(defaultEntry)
      registry.currentWorkspaceId = defaultEntry.id
    } else if (
      !registry.currentWorkspaceId ||
      !available.some((entry) => entry.id === registry.currentWorkspaceId)
    ) {
      const latest = [...available].sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))[0]
      registry.currentWorkspaceId = latest?.id ?? null
    }

    this.registry = registry
    const current = this.currentEntry()
    current.lastOpenedAt = nowISO()

    if (!registry.legacyMigratedAt) {
      try {
        await this.importLegacyDocuments(current)
        registry.legacyMigratedAt = nowISO()
      } catch (error) {
        console.warn('[ditto] legacy document import failed; will retry on next launch', error)
      }
    }

    await this.persistRegistry()
  }

  private async openFolderInternal(
    rootPath: string,
    mode: WorkspaceStorageMode = 'local'
  ): Promise<WorkspaceState> {
    const root = resolve(rootPath)
    await this.assertDirectory(root)
    const folderName = cleanFolderName(root)

    const registry = this.requireRegistry()
    const existing = registry.workspaces.find(
      (entry) => pathKey(entry.rootPath) === pathKey(root)
    )
    if (existing) {
      await this.requireManifest(existing.rootPath)
      registry.currentWorkspaceId = existing.id
      existing.lastOpenedAt = nowISO()
      await this.persistRegistry()
      return this.stateFromEntries(registry)
    }

    let manifest = await this.readManifest(root, true)
    if (!manifest) {
      const manifestExists = await stat(join(root, 'workspace.json'))
        .then((info) => info.isFile())
        .catch(() => false)
      if (manifestExists) {
        throw new Error(`"${folderName}" contains an invalid or unsupported workspace.json`)
      }
      const entries = await readdir(root)
      if (entries.length > 0) {
        throw new Error(
          `"${folderName}" is not empty and does not contain a Ditto workspace.json`
        )
      }
      manifest = await this.initializeWorkspaceAt(root)
    }

    if (registry.workspaces.some((entry) => entry.id === manifest.id)) {
      // The folder was moved or renamed. Re-opening it explicitly relocates the
      // registry entry rather than duplicating the workspace id.
      registry.workspaces = registry.workspaces.filter((entry) => entry.id !== manifest.id)
    }

    const entry: RegistryEntry = {
      id: manifest.id,
      rootPath: root,
      lastOpenedAt: nowISO(),
      mode
    }
    registry.workspaces.push(entry)
    registry.currentWorkspaceId = entry.id
    await this.persistRegistry()
    return this.stateFromEntries(registry)
  }

  private async ensureDefaultWorkspace(): Promise<RegistryEntry> {
    for (let index = 1; index <= 100; index += 1) {
      const folderName = index === 1 ? 'Local Workspace' : `Local Workspace ${index}`
      const root = index === 1 ? this.defaultWorkspacePath : join(this.workspacesRoot, folderName)
      const info = await stat(root).catch(() => null)
      if (info?.isDirectory()) {
        const manifest = await this.readManifest(root, true)
        if (manifest) {
          return { id: manifest.id, rootPath: root, lastOpenedAt: nowISO() }
        }
        const entries = await readdir(root)
        if (entries.length === 0) {
          const created = await this.initializeWorkspaceAt(root)
          return { id: created.id, rootPath: root, lastOpenedAt: nowISO() }
        }
        continue
      }
      await mkdir(root, { recursive: true })
      const created = await this.initializeWorkspaceAt(root)
      return { id: created.id, rootPath: root, lastOpenedAt: nowISO() }
    }
    throw new Error('Could not create a default workspace folder')
  }

  private async initializeWorkspaceAt(root: string): Promise<WorkspaceManifest> {
    await mkdir(this.modulesDir(root), { recursive: true })
    await mkdir(join(root, 'backups'), { recursive: true })
    const now = nowISO()
    const manifest: WorkspaceManifest = {
      schemaVersion: WORKSPACE_MANIFEST_SCHEMA_VERSION,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      modules: {}
    }
    await this.writeManifest(root, manifest)
    return manifest
  }

  private async cleanupFailedWorkspace(root: string): Promise<void> {
    await rm(join(root, 'workspace.json'), { force: true })
    await rm(join(root, 'modules'), { recursive: true, force: true })
    await rm(join(root, 'backups'), { recursive: true, force: true })
  }

  private async importLegacyDocuments(entry: RegistryEntry): Promise<void> {
    const legacy = new JsonDocumentStore(this.legacyRoot)
    const keys = await legacy.list()
    if (keys.length === 0) return

    const store = new JsonDocumentStore(this.modulesDir(entry.rootPath))
    const manifest = await this.requireManifest(entry.rootPath)
    for (const key of keys) {
      const existing = await store.read(key)
      if (existing) continue
      const document = await legacy.read(key)
      if (!document) continue
      const imported = await store.write(key, document.data, {
        schemaVersion: document.schemaVersion
      })
      manifest.modules[key] = {
        schemaVersion: imported.schemaVersion,
        updatedAt: imported.updatedAt
      }
    }
    manifest.updatedAt = nowISO()
    await this.writeManifest(entry.rootPath, manifest)
  }

  private async writeModuleToCurrent<T>(
    key: string,
    data: T,
    options?: DocumentWriteOptions
  ): Promise<JsonDocument<T>> {
    const entry = this.currentEntry()
    const root = entry.rootPath
    const store = new JsonDocumentStore(this.modulesDir(root))
    const schemaVersion = options?.schemaVersion ?? 1
    const previous = await store.read(key)

    if (previous && (options?.backup || schemaVersion > previous.schemaVersion)) {
      const source = join(this.modulesDir(root), `${key}.json`)
      const target = join(root, 'backups', `${key}-${schemaVersion}-${backupStamp()}.json`)
      await mkdir(join(root, 'backups'), { recursive: true })
      await copyFile(source, target)
    }

    const document = await store.write(key, data, options)
    const manifest = await this.requireManifest(root)
    manifest.modules[key] = {
      schemaVersion: document.schemaVersion,
      updatedAt: document.updatedAt
    }
    manifest.updatedAt = document.updatedAt
    await this.writeManifest(root, manifest)
    return document
  }

  private async removeManifestModule(root: string, key: string): Promise<void> {
    const manifest = await this.readManifest(root, true)
    if (!manifest || !manifest.modules[key]) return
    delete manifest.modules[key]
    manifest.updatedAt = nowISO()
    await this.writeManifest(root, manifest)
  }

  private store(): JsonDocumentStore {
    return new JsonDocumentStore(this.modulesDir(this.currentRoot()))
  }

  private currentRoot(): string {
    return this.currentEntry().rootPath
  }

  private modulesDir(root: string): string {
    return join(root, 'modules')
  }

  private requireRegistry(): RegistryFile {
    if (!this.registry) throw new Error('Workspace repository is not initialized')
    return this.registry
  }

  private currentEntry(): RegistryEntry {
    const registry = this.requireRegistry()
    const entry = registry.workspaces.find((item) => item.id === registry.currentWorkspaceId)
    if (!entry) throw new Error('No active workspace')
    return entry
  }

  private stateFromEntries(registry: RegistryFile): WorkspaceState {
    // Summaries are derived from manifests; folder names are the canonical
    // workspace names, so no separate name is stored in the registry.
    const summaries: WorkspaceSummary[] = []
    for (const entry of registry.workspaces) {
      const manifest = this.manifestCache.get(entry.rootPath)
      summaries.push({
        id: entry.id,
        name: cleanFolderName(entry.rootPath),
        rootPath: entry.rootPath,
        mode: entry.mode === 'cloud' ? 'cloud' : 'local',
        available: Boolean(manifest),
        createdAt: manifest?.createdAt ?? entry.lastOpenedAt,
        updatedAt: manifest?.updatedAt ?? entry.lastOpenedAt,
        lastOpenedAt: entry.lastOpenedAt
      })
    }
    const current = summaries.find((item) => item.id === registry.currentWorkspaceId)
    if (!current) throw new Error('No active workspace')
    return { current, workspaces: summaries }
  }

  private manifestCache = new Map<string, WorkspaceManifest>()

  private async requireManifest(root: string): Promise<WorkspaceManifest> {
    const manifest = await this.readManifest(root, false)
    if (!manifest) throw new Error('Workspace metadata is missing or invalid')
    this.manifestCache.set(root, manifest)
    return manifest
  }

  private async readManifest(
    root: string,
    tolerateMissing: boolean
  ): Promise<WorkspaceManifest | null> {
    const path = join(root, 'workspace.json')
    let value: unknown
    try {
      value = await this.readJson(path, tolerateMissing)
    } catch (error) {
      if (tolerateMissing) {
        console.warn('[ditto] ignoring unreadable workspace metadata', path, error)
        return null
      }
      throw error
    }
    if (!value || typeof value !== 'object') return null
    const manifest = value as Partial<WorkspaceManifest>
    if (
      typeof manifest.id !== 'string' ||
      !manifest.id ||
      typeof manifest.createdAt !== 'string' ||
      typeof manifest.updatedAt !== 'string' ||
      !manifest.modules ||
      typeof manifest.modules !== 'object'
    ) {
      return null
    }
    const normalized: WorkspaceManifest = {
      schemaVersion:
        typeof manifest.schemaVersion === 'number'
          ? manifest.schemaVersion
          : WORKSPACE_MANIFEST_SCHEMA_VERSION,
      id: manifest.id,
      createdAt: manifest.createdAt,
      updatedAt: manifest.updatedAt,
      modules: manifest.modules
    }
    if (normalized.schemaVersion > WORKSPACE_MANIFEST_SCHEMA_VERSION) {
      if (tolerateMissing) return null
      throw new Error('Workspace metadata was created by a newer version of Ditto')
    }
    this.manifestCache.set(root, normalized)
    return normalized
  }

  private async writeManifest(root: string, manifest: WorkspaceManifest): Promise<void> {
    await this.writeJson(join(root, 'workspace.json'), manifest)
    this.manifestCache.set(root, manifest)
  }

  private async assertDirectory(root: string): Promise<void> {
    const info = await stat(root).catch(() => null)
    if (!info || !info.isDirectory()) throw new Error('Selected workspace folder does not exist')
  }

  private async readRegistry(): Promise<RegistryFile | null> {
    const value = await this.readJson(this.registryPath, true)
    if (!value || typeof value !== 'object') return null
    const raw = value as Partial<RegistryFile>
    if (!Array.isArray(raw.workspaces)) return null
    return {
      schemaVersion: WORKSPACE_REGISTRY_SCHEMA_VERSION,
      currentWorkspaceId:
        typeof raw.currentWorkspaceId === 'string' ? raw.currentWorkspaceId : null,
      workspaces: raw.workspaces
        .filter((entry): entry is RegistryEntry => Boolean(entry && typeof entry === 'object'))
        .filter(
          (entry) =>
            typeof entry.id === 'string' &&
            typeof entry.rootPath === 'string' &&
            typeof entry.lastOpenedAt === 'string'
        )
        .map((entry) => ({
          ...entry,
          mode: entry.mode === 'cloud' ? ('cloud' as const) : ('local' as const)
        })),
      ...(typeof raw.legacyMigratedAt === 'string'
        ? { legacyMigratedAt: raw.legacyMigratedAt }
        : {})
    }
  }

  private async persistRegistry(): Promise<void> {
    await mkdir(this.workspacesRoot, { recursive: true })
    await this.writeJson(this.registryPath, this.requireRegistry())
  }

  private async readJson(path: string, tolerateMissing: boolean): Promise<unknown | null> {
    let raw: string
    try {
      raw = await readFile(path, 'utf8')
    } catch (error) {
      if (tolerateMissing && isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    }
    try {
      return JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
    } catch (error) {
      if (tolerateMissing) {
        console.warn('[ditto] ignoring unreadable workspace metadata', path, error)
        return null
      }
      throw new Error(`Workspace metadata is not valid JSON: ${path}`)
    }
  }

  private async writeJson(path: string, value: unknown): Promise<void> {
    const serialized = JSON.stringify(value, null, 2)
    await mkdir(dirname(path), { recursive: true })
    const tempPath = `${path}.${randomUUID()}.tmp`
    await writeFile(tempPath, serialized, 'utf8')
    try {
      await rename(tempPath, path)
    } catch {
      await copyFile(tempPath, path)
      await rm(tempPath, { force: true })
    }
  }
}
