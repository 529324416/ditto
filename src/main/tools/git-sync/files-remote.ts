import {
  FILES_MAX_ENTRIES,
  FILES_MAX_FILE_BYTES,
  FILES_MAX_WORKSPACE_BYTES,
  FILES_META_MAX_BYTES,
  FILES_META_SCHEMA_VERSION,
  FILES_NORMAL_MAX_BYTES,
  filesStorageTier,
  isFilesHash,
  isFilesId,
  parseFilesLfsPointer,
  sanitizeFilesDocument,
  type FilesFile
} from '../../../shared/files'
import {
  GIT_SYNC_MAX_FILES_ENTRIES,
  GIT_SYNC_MAX_FILES_NORMAL_TOTAL_BYTES,
  GIT_SYNC_MAX_LFS_POINTER_BYTES,
  GIT_SYNC_SYNC_PATH_FILES
} from '../../../shared/git-sync'
import { GitSyncError } from './errors'
import type { GitSyncEngine, GitTreeEntry } from './git-engine'

const FILES_MANIFEST_PATH = `${GIT_SYNC_SYNC_PATH_FILES}/.ditto/files.json`
const BLOB_PATH = /^files\/blobs\/([a-f0-9]{2})\/([a-f0-9]{64})$/
const LFS_PATH = /^files\/lfs\/([a-f0-9]{2})\/([a-f0-9]{64})$/

export interface RemoteFilesInfo {
  files: number
  hasLfs: boolean
  lfsFiles: number
}

function invalid(message: string): never {
  throw new GitSyncError('REMOTE_INVALID', message)
}

function validFile(file: FilesFile): boolean {
  if (!isFilesId(file.id) || !isFilesHash(file.hash)) return false
  if (!Number.isInteger(file.size) || file.size < 0 || file.size > FILES_MAX_FILE_BYTES) {
    return false
  }
  if (file.tier !== 'blob' && file.tier !== 'lfs') return false
  return file.tier === filesStorageTier(file.size)
}

/**
 * Validate `files/.ditto/files.json`, every blob / LFS pointer path and the LFS
 * pointer contents. The caller passes the already-filtered files tree entries;
 * this function rejects unknown paths so a remote cannot smuggle arbitrary data
 * into the workspace.
 */
export async function validateRemoteFiles(
  engine: GitSyncEngine,
  gitDir: string,
  oid: string,
  entries: GitTreeEntry[],
  manifestEntry: GitTreeEntry
): Promise<RemoteFilesInfo | null> {
  if (manifestEntry.size === null || manifestEntry.size > FILES_META_MAX_BYTES) {
    invalid('The remote Files manifest is too large.')
  }
  if (entries.length > GIT_SYNC_MAX_FILES_ENTRIES + 1) {
    invalid('The remote workspace contains too many Files entries.')
  }

  const blobs = new Map<string, GitTreeEntry>()
  const lfs = new Map<string, GitTreeEntry>()
  for (const entry of entries) {
    if (entry.path === FILES_MANIFEST_PATH) continue
    const blob = BLOB_PATH.exec(entry.path)
    const pointer = LFS_PATH.exec(entry.path)
    const match = blob ?? pointer
    if (!match) invalid(`Unsupported Files path: ${entry.path}.`)
    const shard = match[1] ?? ''
    const hash = match[2] ?? ''
    if (!isFilesHash(hash) || !hash.startsWith(shard)) {
      invalid(`Invalid Files hash path: ${entry.path}.`)
    }
    const target = blob ? blobs : lfs
    if (target.has(hash)) invalid(`Duplicate Files object: ${entry.path}.`)
    if (blob && (entry.size === null || entry.size > FILES_NORMAL_MAX_BYTES)) {
      invalid(`Files blob is too large for normal Git: ${entry.path}.`)
    }
    if (pointer && (entry.size === null || entry.size > GIT_SYNC_MAX_LFS_POINTER_BYTES)) {
      invalid(`Files LFS pointer is invalid: ${entry.path}.`)
    }
    target.set(hash, entry)
  }

  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(
      await engine.showFile(gitDir, oid, FILES_MANIFEST_PATH)
    ) as Record<string, unknown>
  } catch {
    return invalid('The remote Files manifest is not valid JSON.')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    invalid('The remote Files manifest is not an object.')
  }
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0
  if (version < 1 || version > FILES_META_SCHEMA_VERSION) {
    invalid('The remote Files manifest has an unsupported schema version.')
  }
  if (
    !Array.isArray(raw.folders) ||
    !Array.isArray(raw.files) ||
    !Array.isArray(raw.trash)
  ) {
    invalid('The remote Files manifest is missing its tables.')
  }
  let document
  try {
    document = sanitizeFilesDocument(raw)
  } catch {
    invalid('The remote Files manifest uses an unsupported schema.')
  }
  if (
    document.folders.length !== raw.folders.length ||
    document.files.length !== raw.files.length ||
    document.trash.length !== raw.trash.length
  ) {
    invalid('The remote Files manifest contains invalid entries.')
  }
  if (document.files.length > FILES_MAX_ENTRIES) {
    invalid('The remote workspace contains too many Files entries.')
  }
  const folderIds = new Set(document.folders.map((folder) => folder.id))
  const files = document.files
  for (const entry of document.trash) {
    for (const file of entry.files) files.push(file)
  }
  for (const file of files) {
    if (!validFile(file)) invalid(`Invalid Files record: ${file.name}.`)
    if (file.folderId && !folderIds.has(file.folderId)) {
      invalid(`Files record has an unknown folder: ${file.name}.`)
    }
  }

  let totalBytes = 0
  let normalBytes = 0
  let lfsFiles = 0
  const expected = new Map<string, FilesFile>()
  for (const file of files) {
    const previous = expected.get(file.hash)
    if (previous) {
      if (previous.size !== file.size || previous.tier !== file.tier) {
        invalid(`Files records disagree about object ${file.hash}.`)
      }
    } else {
      expected.set(file.hash, file)
      totalBytes += file.size
      if (file.tier === 'blob') normalBytes += file.size
      else lfsFiles += 1
    }
  }
  if (totalBytes > FILES_MAX_WORKSPACE_BYTES) invalid('The remote Files workspace is too large.')
  if (normalBytes > GIT_SYNC_MAX_FILES_NORMAL_TOTAL_BYTES) {
    invalid('The remote Files normal blobs are too large.')
  }

  for (const hash of blobs.keys()) {
    if (!expected.has(hash)) invalid(`Unknown remote Files blob: ${hash}.`)
  }
  for (const hash of lfs.keys()) {
    if (!expected.has(hash)) invalid(`Unknown remote Files LFS object: ${hash}.`)
  }

  for (const [hash, file] of expected) {
    if (file.tier === 'blob') {
      const entry = blobs.get(hash)
      if (!entry) invalid(`Remote Files blob is missing: ${hash}.`)
      if (entry.size !== file.size) invalid(`Remote Files blob size mismatch: ${hash}.`)
      continue
    }
    const entry = lfs.get(hash)
    if (!entry) invalid(`Remote Files LFS pointer is missing: ${hash}.`)
    const pointer = parseFilesLfsPointer(
      await engine.showFile(gitDir, oid, entry.path)
    )
    if (!pointer || pointer.hash !== hash || pointer.size !== file.size) {
      invalid(`Remote Files LFS pointer is invalid: ${hash}.`)
    }
  }

  return {
    files: files.length,
    hasLfs: lfs.size > 0,
    lfsFiles
  }
}
