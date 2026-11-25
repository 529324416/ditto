import { isNotesArchive, type NotesArchive } from './notes'

export const WORKSPACE_REGISTRY_SCHEMA_VERSION = 3
export const WORKSPACE_MANIFEST_SCHEMA_VERSION = 1
export const WORKSPACE_EXPORT_FORMAT = 'ditto.workspace'
export const WORKSPACE_EXPORT_FORMAT_VERSION = 1
export const WORKSPACE_ARCHIVE_FORMAT_VERSION = 2
export const WORKSPACE_ARCHIVE_ENTRY = 'bundle.json'
export const WORKSPACE_ARCHIVE_MAX_BYTES = 52 * 1024 * 1024 * 1024
export const WORKSPACE_ARCHIVE_MAX_ENTRIES = 60_000
export const WORKSPACE_FILE_EXTENSION = '.ditto'
export const WORKSPACE_MAX_IMPORT_BYTES = 60 * 1024 * 1024
export const MODULE_EXPORT_FORMAT = 'ditto.module'
export const MODULE_EXPORT_FORMAT_VERSION = 1
export const MODULE_FILE_EXTENSION = '.ditto-module'

export type WorkspaceStorageMode = 'local' | 'cloud'

export interface WorkspaceSummary {
  id: string
  name: string
  rootPath: string
  mode: WorkspaceStorageMode
  available: boolean
  createdAt: string
  updatedAt: string
  lastOpenedAt: string
}

export interface WorkspaceState {
  current: WorkspaceSummary
  workspaces: WorkspaceSummary[]
}

export interface WorkspaceModuleSnapshot {
  id: string
  schemaVersion: number
  updatedAt: string
  data: unknown
}

export interface WorkspaceBundle {
  format: typeof WORKSPACE_EXPORT_FORMAT
  formatVersion: typeof WORKSPACE_EXPORT_FORMAT_VERSION
  appId: string
  appVersion: string
  exportedAt: string
  workspace: {
    name: string
    createdAt: string
    updatedAt: string
  }
  modules: WorkspaceModuleSnapshot[]
  /** Native `<workspace>/notes/` tree; absent in old exports. */
  notes?: NotesArchive
}

export interface WorkspaceArchiveModule {
  id: string
  schemaVersion: number
  updatedAt: string
}

/**
 * `bundle.json` inside a `.ditto` ZIP v2. Module / Notes / Files content lives
 * in archive entries; this manifest only carries metadata and counts.
 */
export interface WorkspaceArchiveManifest {
  format: typeof WORKSPACE_EXPORT_FORMAT
  formatVersion: typeof WORKSPACE_ARCHIVE_FORMAT_VERSION
  appId: string
  appVersion: string
  exportedAt: string
  workspace: {
    name: string
    createdAt: string
    updatedAt: string
  }
  modules: WorkspaceArchiveModule[]
  notes: {
    files: number
  }
  files: {
    schemaVersion: number
    files: number
    bytes: number
  } | null
  /** Wireclaw AI sessions; absent in archives written before Step 2. */
  ai?: {
    sessions: number
  }
}

export interface WorkspaceExportResult {
  canceled: boolean
  path?: string
  error?: string
}

export interface WorkspaceImportPickResult {
  canceled: boolean
  path?: string
  fileName?: string
  bundle?: unknown
  /** Present for a `.ditto` ZIP v2; main process extracts it after folder pick. */
  archivePath?: string
  error?: string
}

export interface WorkspaceFolderResult {
  canceled: boolean
  error?: string
  state?: WorkspaceState
}

export interface WorkspaceImportResult {
  canceled: boolean
  error?: string
  state?: WorkspaceState
}

export interface WorkspaceForgetResult {
  canceled: boolean
  error?: string
  state?: WorkspaceState
}

export interface ModuleBundle {
  format: typeof MODULE_EXPORT_FORMAT
  formatVersion: typeof MODULE_EXPORT_FORMAT_VERSION
  appId: string
  appVersion: string
  exportedAt: string
  workspaceName: string
  module: WorkspaceModuleSnapshot
}

export interface ModuleExportResult {
  canceled: boolean
  path?: string
  error?: string
}

export interface ModuleImportPickResult {
  canceled: boolean
  path?: string
  fileName?: string
  bundle?: unknown
  error?: string
}

export interface ModuleImportResult {
  canceled: boolean
  error?: string
}

export type ModuleImportMode = 'merge' | 'replace'

export interface ModuleBackupEntry {
  fileName: string
  moduleId: string
  schemaVersion: number
  createdAt: string
  size: number
}

export interface ModuleBackupRestoreResult {
  canceled: boolean
  error?: string
  moduleId?: string
}

export type CloudSyncState =
  | 'not-linked'
  | 'local-only'
  | 'clean'
  | 'local-ahead'
  | 'remote-ahead'
  | 'conflict'
  | 'error'

export interface CloudSyncStatus {
  linked: boolean
  state: CloudSyncState
  folderPath?: string
  localUpdatedAt?: string
  remoteUpdatedAt?: string
  lastSyncedAt?: string
  message?: string
}

export interface CloudSyncResult {
  canceled: boolean
  error?: string
  status?: CloudSyncStatus
  moduleIds?: string[]
}

export interface CloudSyncBridge {
  status(): Promise<CloudSyncStatus>
  link(): Promise<CloudSyncResult>
  unlink(): Promise<CloudSyncResult>
  push(): Promise<CloudSyncResult>
  pull(): Promise<CloudSyncResult>
}

export interface ModuleBridge {
  export(moduleId: string): Promise<ModuleExportResult>
  pickImport(): Promise<ModuleImportPickResult>
  chooseImportMode(moduleId: string): Promise<ModuleImportMode | null>
  importBundle(bundle: ModuleBundle): Promise<ModuleImportResult>
  listBackups(): Promise<ModuleBackupEntry[]>
  restoreBackup(fileName: string): Promise<ModuleBackupRestoreResult>
}

export interface WorkspaceBridge {
  bootstrap(): Promise<WorkspaceState>
  openFolder(): Promise<WorkspaceFolderResult>
  switch(id: string): Promise<WorkspaceState>
  locate(id: string): Promise<WorkspaceFolderResult>
  forget(id: string): Promise<WorkspaceForgetResult>
  exportCurrent(): Promise<WorkspaceExportResult>
  pickImport(): Promise<WorkspaceImportPickResult>
  importBundle(bundle: WorkspaceBundle): Promise<WorkspaceImportResult>
  importArchive(archivePath: string): Promise<WorkspaceImportResult>
}

const MODULE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

export function isWorkspaceBundle(value: unknown): value is WorkspaceBundle {
  if (!value || typeof value !== 'object') return false
  const bundle = value as Record<string, unknown>
  if (bundle.format !== WORKSPACE_EXPORT_FORMAT) return false
  if (bundle.formatVersion !== WORKSPACE_EXPORT_FORMAT_VERSION) return false
  if (typeof bundle.appId !== 'string' || typeof bundle.appVersion !== 'string') return false
  if (typeof bundle.exportedAt !== 'string') return false
  if (!bundle.workspace || typeof bundle.workspace !== 'object') return false
  const workspace = bundle.workspace as Record<string, unknown>
  if (typeof workspace.name !== 'string' || !workspace.name.trim()) return false
  if (typeof workspace.createdAt !== 'string' || typeof workspace.updatedAt !== 'string') {
    return false
  }
  if (!Array.isArray(bundle.modules)) return false
  const ids = new Set<string>()
  for (const raw of bundle.modules) {
    if (!raw || typeof raw !== 'object') return false
    const module = raw as Record<string, unknown>
    if (typeof module.id !== 'string' || !MODULE_ID_PATTERN.test(module.id)) return false
    if (ids.has(module.id)) return false
    ids.add(module.id)
    if (
      typeof module.schemaVersion !== 'number' ||
      !Number.isInteger(module.schemaVersion) ||
      module.schemaVersion < 1
    ) {
      return false
    }
    if (typeof module.updatedAt !== 'string' || !('data' in module)) return false
  }
  if (bundle.notes !== undefined && !isNotesArchive(bundle.notes)) return false
  return true
}

export function isWorkspaceArchiveManifest(
  value: unknown
): value is WorkspaceArchiveManifest {
  if (!value || typeof value !== 'object') return false
  const raw = value as Record<string, unknown>
  if (raw.format !== WORKSPACE_EXPORT_FORMAT) return false
  if (raw.formatVersion !== WORKSPACE_ARCHIVE_FORMAT_VERSION) return false
  if (typeof raw.appId !== 'string' || typeof raw.appVersion !== 'string') return false
  if (typeof raw.exportedAt !== 'string') return false
  if (!raw.workspace || typeof raw.workspace !== 'object') return false
  const workspace = raw.workspace as Record<string, unknown>
  if (typeof workspace.name !== 'string' || !workspace.name.trim()) return false
  if (typeof workspace.createdAt !== 'string' || typeof workspace.updatedAt !== 'string') {
    return false
  }
  if (!Array.isArray(raw.modules)) return false
  const ids = new Set<string>()
  for (const module of raw.modules) {
    if (!module || typeof module !== 'object') return false
    const item = module as Record<string, unknown>
    if (typeof item.id !== 'string' || !MODULE_ID_PATTERN.test(item.id)) return false
    if (ids.has(item.id)) return false
    ids.add(item.id)
    if (
      typeof item.schemaVersion !== 'number' ||
      !Number.isInteger(item.schemaVersion) ||
      item.schemaVersion < 1 ||
      typeof item.updatedAt !== 'string'
    ) {
      return false
    }
  }
  if (!raw.notes || typeof raw.notes !== 'object') return false
  if (
    typeof (raw.notes as Record<string, unknown>).files !== 'number' ||
    !Number.isInteger((raw.notes as Record<string, unknown>).files) ||
    (raw.notes as Record<string, number>).files < 0
  ) {
    return false
  }
  if (raw.files !== null) {
    if (!raw.files || typeof raw.files !== 'object') return false
    const files = raw.files as Record<string, unknown>
    if (
      typeof files.schemaVersion !== 'number' ||
      !Number.isInteger(files.schemaVersion) ||
      files.schemaVersion < 1 ||
      typeof files.files !== 'number' ||
      !Number.isInteger(files.files) ||
      files.files < 0 ||
      typeof files.bytes !== 'number' ||
      !Number.isFinite(files.bytes) ||
      files.bytes < 0
    ) {
      return false
    }
  }
  if (raw.ai !== undefined) {
    if (!raw.ai || typeof raw.ai !== 'object') return false
    const ai = raw.ai as Record<string, unknown>
    if (
      typeof ai.sessions !== 'number' ||
      !Number.isInteger(ai.sessions) ||
      ai.sessions < 0
    ) {
      return false
    }
  }
  return true
}

export function isModuleBundle(value: unknown): value is ModuleBundle {
  if (!value || typeof value !== 'object') return false
  const bundle = value as Record<string, unknown>
  if (bundle.format !== MODULE_EXPORT_FORMAT) return false
  if (bundle.formatVersion !== MODULE_EXPORT_FORMAT_VERSION) return false
  if (typeof bundle.appId !== 'string' || typeof bundle.appVersion !== 'string') return false
  if (typeof bundle.exportedAt !== 'string') return false
  if (typeof bundle.workspaceName !== 'string') return false
  if (!bundle.module || typeof bundle.module !== 'object') return false
  const module = bundle.module as Record<string, unknown>
  if (typeof module.id !== 'string' || !MODULE_ID_PATTERN.test(module.id)) return false
  if (
    typeof module.schemaVersion !== 'number' ||
    !Number.isInteger(module.schemaVersion) ||
    module.schemaVersion < 1
  ) {
    return false
  }
  if (typeof module.updatedAt !== 'string' || !('data' in module)) return false
  return true
}

export function workspaceExportFileName(name: string): string {
  const stem =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'workspace'
  return `${stem}${WORKSPACE_FILE_EXTENSION}`
}

export function moduleExportFileName(workspaceName: string, moduleId: string): string {
  const workspaceStem =
    workspaceName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'workspace'
  return `${workspaceStem}-${moduleId}${MODULE_FILE_EXTENSION}`
}
