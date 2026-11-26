import { randomUUID } from 'node:crypto'
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { sanitizeFilesDocument, totalFilesBytes } from '../../shared/files'

export const FOLDER_SNAPSHOT_FORMAT = 'ditto.workspace.dir'
export const FOLDER_SNAPSHOT_VERSION = 1
export const FOLDER_SNAPSHOT_FILE = 'snapshot.json'

export interface FolderSnapshotModule {
  id: string
  schemaVersion: number
  updatedAt: string
}

export interface FolderSnapshotManifest {
  format: typeof FOLDER_SNAPSHOT_FORMAT
  formatVersion: typeof FOLDER_SNAPSHOT_VERSION
  appId: string
  appVersion: string
  exportedAt: string
  workspace: {
    id: string
    name: string
    createdAt: string
    updatedAt: string
  }
  modules: FolderSnapshotModule[]
  notes: {
    files: number
  }
  files: {
    schemaVersion: number
    files: number
    bytes: number
  } | null
  /** Wireclaw AI sessions; absent in snapshots written before Step 2. */
  ai?: {
    sessions: number
  }
}

export interface FolderSnapshotWriteOptions {
  appId: string
  appVersion: string
  workspaceName: string
}

export function folderSnapshotDir(folderPath: string, workspaceId: string): string {
  return join(folderPath, `ditto-workspace-${workspaceId}`)
}

export function folderSnapshotManifestPath(folderPath: string, workspaceId: string): string {
  return join(folderSnapshotDir(folderPath, workspaceId), FOLDER_SNAPSHOT_FILE)
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

export function isFolderSnapshotManifest(value: unknown): value is FolderSnapshotManifest {
  if (!value || typeof value !== 'object') return false
  const raw = value as Record<string, unknown>
  if (raw.format !== FOLDER_SNAPSHOT_FORMAT) return false
  if (raw.formatVersion !== FOLDER_SNAPSHOT_VERSION) return false
  if (!isString(raw.appId) || !isString(raw.appVersion) || !isString(raw.exportedAt)) {
    return false
  }
  if (!raw.workspace || typeof raw.workspace !== 'object') return false
  const workspace = raw.workspace as Record<string, unknown>
  if (
    !isString(workspace.id) ||
    !isString(workspace.name) ||
    !isString(workspace.createdAt) ||
    !isString(workspace.updatedAt)
  ) {
    return false
  }
  if (!Array.isArray(raw.modules)) return false
  for (const module of raw.modules) {
    if (!module || typeof module !== 'object') return false
    const item = module as Record<string, unknown>
    if (!isString(item.id) || !isString(item.updatedAt)) return false
    if (
      typeof item.schemaVersion !== 'number' ||
      !Number.isInteger(item.schemaVersion) ||
      item.schemaVersion < 1
    ) {
      return false
    }
  }
  if (!raw.notes || typeof raw.notes !== 'object') return false
  if (typeof (raw.notes as Record<string, unknown>).files !== 'number') return false
  if (raw.files !== null) {
    if (!raw.files || typeof raw.files !== 'object') return false
    const files = raw.files as Record<string, unknown>
    if (
      typeof files.schemaVersion !== 'number' ||
      typeof files.files !== 'number' ||
      typeof files.bytes !== 'number'
    ) {
      return false
    }
  }
  if (raw.ai !== undefined) {
    if (!raw.ai || typeof raw.ai !== 'object') return false
    const ai = raw.ai as Record<string, unknown>
    if (typeof ai.sessions !== 'number' || !Number.isInteger(ai.sessions) || ai.sessions < 0) {
      return false
    }
  }
  return true
}

async function isDirectory(path: string): Promise<boolean> {
  return Boolean((await stat(path).catch(() => null))?.isDirectory())
}

async function isFile(path: string): Promise<boolean> {
  return Boolean((await stat(path).catch(() => null))?.isFile())
}

async function copyAtomic(source: string, target: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true })
  const temp = `${target}.tmp-${randomUUID()}`
  await copyFile(source, temp)
  await rename(temp, target)
}

async function copyChanged(
  source: string,
  target: string,
  immutable: boolean
): Promise<boolean> {
  const sourceInfo = await stat(source)
  const targetInfo = await stat(target).catch(() => null)
  if (targetInfo?.isFile()) {
    if (immutable && targetInfo.size === sourceInfo.size) return false
    if (!immutable && targetInfo.size === sourceInfo.size) {
      const [sourceBytes, targetBytes] = await Promise.all([
        readFile(source),
        readFile(target)
      ])
      if (sourceBytes.equals(targetBytes)) return false
    }
  }
  await copyAtomic(source, target)
  return true
}

interface SyncTreeOptions {
  immutable?: boolean
  removeMissing?: boolean
  skip?: (relativePath: string) => boolean
}

/**
 * Copy a tree without rewriting unchanged files. Immutable content (Files
 * blobs) is skipped by size; mutable manifests are copied atomically when
 * size/mtime changes. Modules / notes remove entries that no longer exist;
 * Files blobs are kept because they are immutable and may still be referenced
 * by a trash snapshot.
 */
async function syncTree(
  source: string,
  target: string,
  options: SyncTreeOptions = {},
  relative = ''
): Promise<void> {
  if (!(await isDirectory(source))) return
  await mkdir(target, { recursive: true })
  const sourceEntries = await readdir(source, { withFileTypes: true })
  const targetEntries = new Set(
    await readdir(target).catch(() => [] as string[])
  )
  for (const entry of sourceEntries) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name
    if (options.skip?.(childRelative)) continue
    targetEntries.delete(entry.name)
    const sourcePath = join(source, entry.name)
    const targetPath = join(target, entry.name)
    if (entry.isDirectory()) {
      await syncTree(sourcePath, targetPath, options, childRelative)
      continue
    }
    if (!entry.isFile()) continue
    const immutable =
      options.immutable === true &&
      childRelative !== '.ditto/files.json' &&
      !childRelative.endsWith('/.ditto/files.json')
    await copyChanged(sourcePath, targetPath, immutable)
  }
  if (options.removeMissing) {
    for (const name of targetEntries) {
      await rm(join(target, name), { recursive: true, force: true })
    }
  }
}

async function countFiles(directory: string): Promise<number> {
  let count = 0
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    if (entry.isDirectory()) count += await countFiles(join(directory, entry.name))
    else if (entry.isFile()) count += 1
  }
  return count
}

async function countAiSessions(directory: string): Promise<number> {
  let count = 0
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    if (entry.name === '.ditto') continue
    if (entry.isDirectory()) count += await countAiSessions(join(directory, entry.name))
    else if (entry.isFile() && entry.name.endsWith('.json')) count += 1
  }
  return count
}

async function writeManifest(path: string, manifest: FolderSnapshotManifest): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.tmp-${randomUUID()}`
  await writeFile(temp, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  await rename(temp, path)
}

export async function readFolderSnapshot(
  folderPath: string,
  workspaceId: string
): Promise<FolderSnapshotManifest | null> {
  const path = folderSnapshotManifestPath(folderPath, workspaceId)
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
  return isFolderSnapshotManifest(raw) ? raw : null
}

export async function writeFolderSnapshot(
  sourceRoot: string,
  folderPath: string,
  workspaceId: string,
  options: FolderSnapshotWriteOptions
): Promise<FolderSnapshotManifest> {
  const workspacePath = join(sourceRoot, 'workspace.json')
  const workspaceRaw = JSON.parse(await readFile(workspacePath, 'utf8')) as Record<string, unknown>
  if (!isString(workspaceRaw.id) || workspaceRaw.id !== workspaceId) {
    throw new Error('Workspace manifest does not match the active workspace')
  }
  const createdAt = isString(workspaceRaw.createdAt) ? workspaceRaw.createdAt : new Date().toISOString()
  const updatedAt = isString(workspaceRaw.updatedAt) ? workspaceRaw.updatedAt : createdAt
  const modulesRaw = workspaceRaw.modules
  const modules: FolderSnapshotModule[] = []
  if (modulesRaw && typeof modulesRaw === 'object' && !Array.isArray(modulesRaw)) {
    for (const [id, value] of Object.entries(modulesRaw as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      if (
        typeof item.schemaVersion === 'number' &&
        Number.isInteger(item.schemaVersion) &&
        item.schemaVersion >= 1 &&
        isString(item.updatedAt)
      ) {
        modules.push({ id, schemaVersion: item.schemaVersion, updatedAt: item.updatedAt })
      }
    }
  }

  let files: FolderSnapshotManifest['files'] = null
  const filesManifest = join(sourceRoot, 'files', '.ditto', 'files.json')
  if (await isFile(filesManifest)) {
    try {
      const document = sanitizeFilesDocument(JSON.parse(await readFile(filesManifest, 'utf8')))
      files = {
        schemaVersion: document.schemaVersion,
        files: document.files.length,
        bytes: totalFilesBytes(document)
      }
    } catch {
      files = null
    }
  }

  const snapshotDir = folderSnapshotDir(folderPath, workspaceId)
  await mkdir(snapshotDir, { recursive: true })
  await copyChanged(workspacePath, join(snapshotDir, 'workspace.json'), false)
  await syncTree(join(sourceRoot, 'modules'), join(snapshotDir, 'modules'), {
    removeMissing: true
  })
  await syncTree(join(sourceRoot, 'notes'), join(snapshotDir, 'notes'), {
    removeMissing: true,
    skip: (path) => path.endsWith('.tmp')
  })
  const sourceFiles = join(sourceRoot, 'files')
  if (await isDirectory(sourceFiles)) {
    await syncTree(sourceFiles, join(snapshotDir, 'files'), {
      immutable: true,
      removeMissing: false,
      skip: (path) => path === 'tmp' || path.startsWith('tmp/')
    })
  }
  await syncTree(join(sourceRoot, 'ai'), join(snapshotDir, 'ai'), {
    removeMissing: true,
    skip: (path) => path.includes('.tmp-') || path.endsWith('.tmp')
  })
  await syncTree(join(sourceRoot, 'scripts'), join(snapshotDir, 'scripts'), {
    removeMissing: true,
    skip: (path) => path.includes('.tmp-') || path.endsWith('.tmp')
  })

  const manifest: FolderSnapshotManifest = {
    format: FOLDER_SNAPSHOT_FORMAT,
    formatVersion: FOLDER_SNAPSHOT_VERSION,
    appId: options.appId,
    appVersion: options.appVersion,
    exportedAt: new Date().toISOString(),
    workspace: {
      id: workspaceId,
      name: options.workspaceName,
      createdAt,
      updatedAt
    },
    modules: modules.sort((a, b) => a.id.localeCompare(b.id)),
    notes: { files: await countFiles(join(sourceRoot, 'notes')) },
    files,
    ai: { sessions: await countAiSessions(join(sourceRoot, 'ai', 'sessions')) }
  }
  await writeManifest(join(snapshotDir, FOLDER_SNAPSHOT_FILE), manifest)
  return manifest
}

/**
 * Apply a cloud directory snapshot. The manifest is written by the caller after
 * the workspace metadata has been updated; this function copies the content
 * only. Files blobs are additive so a local blob that was not in the snapshot
 * remains available for references in old backups.
 */
export async function applyFolderSnapshot(
  snapshotDir: string,
  workspaceRoot: string
): Promise<void> {
  const snapshotManifest = join(snapshotDir, 'workspace.json')
  if (!(await isFile(snapshotManifest))) {
    throw new Error('Cloud snapshot is missing workspace.json')
  }
  await syncTree(join(snapshotDir, 'modules'), join(workspaceRoot, 'modules'), {
    removeMissing: true
  })
  await syncTree(join(snapshotDir, 'notes'), join(workspaceRoot, 'notes'), {
    removeMissing: true
  })
  await syncTree(join(snapshotDir, 'ai'), join(workspaceRoot, 'ai'), {
    removeMissing: true
  })
  await syncTree(join(snapshotDir, 'scripts'), join(workspaceRoot, 'scripts'), {
    removeMissing: true
  })
  if (await isDirectory(join(snapshotDir, 'files'))) {
    await syncTree(join(snapshotDir, 'files'), join(workspaceRoot, 'files'), {
      immutable: true,
      removeMissing: false,
      skip: (path) => path === 'tmp' || path.startsWith('tmp/')
    })
  }
  await copyAtomic(snapshotManifest, join(workspaceRoot, 'workspace.json'))
}
