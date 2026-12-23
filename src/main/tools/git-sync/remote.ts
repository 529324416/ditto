import {
  GIT_SYNC_MAX_AI_SESSIONS,
  GIT_SYNC_MAX_FILES_ENTRIES,
  GIT_SYNC_MAX_MODULE_COUNT,
  GIT_SYNC_MAX_NOTES_FILES,
  GIT_SYNC_MAX_REMOTE_FILE_BYTES,
  GIT_SYNC_MAX_REMOTE_TOTAL_BYTES,
  GIT_SYNC_MAX_SCRIPT_FILES,
  GIT_SYNC_SYNC_PATH_AI,
  GIT_SYNC_SYNC_PATH_FILES,
  GIT_SYNC_SYNC_PATH_MODULES,
  GIT_SYNC_SYNC_PATH_NOTES,
  GIT_SYNC_SYNC_PATH_ROOT,
  GIT_SYNC_SYNC_PATH_SCRIPTS,
  isExcludedModuleKey,
  isValidModuleDocumentKey
} from '../../../shared/git-sync'
import {
  AI_SESSION_INDEX_SCHEMA_VERSION,
  AI_SESSION_MAX_BYTES,
  AI_SESSIONS_INDEX_FILE,
  AI_SESSIONS_META_DIR,
  isAiSessionFilePath,
  sanitizeAiSessionIndex
} from '../../../shared/ai-session'
import { validateRemoteFiles, type RemoteFilesInfo } from './files-remote'
import {
  NOTES_META_SCHEMA_VERSION,
  isNotesFilePath,
  isValidNotesIconId,
  normalizeNotesPath
} from '../../../shared/notes'
import {
  NOTES_MAX_COMMENTS_FILE_BYTES,
  NOTES_MAX_COMMENT_SIDECARS,
  isNotesCommentSidecarPath
} from '../../../shared/notes-comments'
import { isScriptId } from '../../../shared/scripts'
import { WORKSPACE_MANIFEST_SCHEMA_VERSION } from '../../../shared/workspace'
import { GitSyncError } from './errors'
import type { GitSyncEngine, GitTreeEntry } from './git-engine'

export interface RemoteModuleInfo {
  id: string
  schemaVersion: number
}

export interface RemoteWorkspaceInfo {
  oid: string
  workspaceId: string
  manifestSchemaVersion: number
  modules: RemoteModuleInfo[]
  files: RemoteFilesInfo | null
  hasLfs: boolean
}

export interface RemoteValidationOptions {
  expectedWorkspaceId?: string | null
  knownModuleVersions?: Record<string, number>
  maxFiles?: number
  maxFileBytes?: number
  maxTotalBytes?: number
}

function invalid(message: string): never {
  throw new GitSyncError('REMOTE_INVALID', message)
}

function parseJson(value: string, label: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return invalid(`${label} is not valid JSON.`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return invalid(`${label} is not a JSON object.`)
  }
  return parsed as Record<string, unknown>
}

/**
 * Validates a fetched remote tree before it is allowed to touch the local
 * workspace. Only regular `workspace.json` / `modules/<key>.json` blobs are
 * accepted; symlinks, submodules, executables and unknown root files are
 * rejected so a wrong or malicious repository cannot escape the workspace.
 */
export async function validateRemoteWorkspace(
  engine: GitSyncEngine,
  gitDir: string,
  oid: string,
  options: RemoteValidationOptions = {}
): Promise<RemoteWorkspaceInfo> {
  const maxFiles =
    options.maxFiles ??
    GIT_SYNC_MAX_MODULE_COUNT +
      GIT_SYNC_MAX_NOTES_FILES +
      GIT_SYNC_MAX_AI_SESSIONS +
      GIT_SYNC_MAX_FILES_ENTRIES +
      GIT_SYNC_MAX_SCRIPT_FILES +
      NOTES_MAX_COMMENT_SIDECARS +
      4
  const maxFileBytes = options.maxFileBytes ?? GIT_SYNC_MAX_REMOTE_FILE_BYTES
  const maxTotalBytes = options.maxTotalBytes ?? GIT_SYNC_MAX_REMOTE_TOTAL_BYTES
  const known = options.knownModuleVersions ?? {}

  const entries = await engine.lsTree(gitDir, oid)
  if (entries.length === 0) invalid('The remote workspace is empty.')
  if (entries.length > maxFiles) invalid('The remote workspace contains too many files.')

  let totalBytes = 0
  let manifestEntry: GitTreeEntry | null = null
  let notesMetaEntry: GitTreeEntry | null = null
  let filesManifestEntry: GitTreeEntry | null = null
  let aiIndexEntry: GitTreeEntry | null = null
  let notesFileCount = 0
  let notesCommentCount = 0
  let aiSessionCount = 0
  let scriptFileCount = 0
  const moduleEntries = new Map<string, GitTreeEntry>()
  const filesEntries: GitTreeEntry[] = []
  const seenPaths = new Set<string>()

  for (const entry of entries) {
    if (entry.mode !== '100644' || entry.type !== 'blob') {
      invalid(`Unsupported remote file type: ${entry.path}.`)
    }
    if (!entry.path || entry.path.length > 240) {
      invalid('The remote workspace contains an invalid file path.')
    }
    const lowerPath = entry.path.toLowerCase()
    if (seenPaths.has(lowerPath)) {
      invalid(`Duplicate remote path: ${entry.path}.`)
    }
    seenPaths.add(lowerPath)

    if (entry.size === null) invalid(`Remote file size is unknown: ${entry.path}.`)
    if (
      entry.path.startsWith(`${GIT_SYNC_SYNC_PATH_FILES}/`) ||
      entry.path === GIT_SYNC_SYNC_PATH_FILES
    ) {
      if (entry.path === `${GIT_SYNC_SYNC_PATH_FILES}/.ditto/files.json`) {
        filesManifestEntry = entry
      } else {
        filesEntries.push(entry)
      }
      continue
    }

    if (entry.path === '.wireclaw' || entry.path.startsWith('.wireclaw/')) {
      invalid('The remote workspace contains unsupported attachment files.')
    }

    if (entry.path.startsWith(`${GIT_SYNC_SYNC_PATH_AI}/`)) {
      const relative = entry.path.slice(GIT_SYNC_SYNC_PATH_AI.length + 1)
      if (!relative.startsWith('sessions/')) {
        invalid(`Unsupported AI file: ${entry.path}.`)
      }
      const sessionRelative = relative.slice('sessions/'.length)
      if (`${AI_SESSIONS_META_DIR}/${AI_SESSIONS_INDEX_FILE}` === sessionRelative) {
        aiIndexEntry = entry
      } else if (!isAiSessionFilePath(sessionRelative)) {
        invalid(`Unsupported AI session file: ${entry.path}.`)
      } else {
        aiSessionCount += 1
        if (aiSessionCount > GIT_SYNC_MAX_AI_SESSIONS) {
          invalid('The remote workspace contains too many AI sessions.')
        }
      }
      if (entry.size > Math.max(maxFileBytes, AI_SESSION_MAX_BYTES)) {
        invalid(`Remote file is too large: ${entry.path}.`)
      }
      totalBytes += entry.size
      if (totalBytes > maxTotalBytes) invalid('The remote workspace is too large.')
      continue
    }

    if (entry.size > maxFileBytes) invalid(`Remote file is too large: ${entry.path}.`)
    totalBytes += entry.size
    if (totalBytes > maxTotalBytes) invalid('The remote workspace is too large.')

    if (entry.path === GIT_SYNC_SYNC_PATH_ROOT) {
      manifestEntry = entry
      continue
    }

    if (entry.path === `${GIT_SYNC_SYNC_PATH_NOTES}/.ditto/notes.json`) {
      notesMetaEntry = entry
      continue
    }

    if (entry.path.startsWith(`${GIT_SYNC_SYNC_PATH_NOTES}/.ditto/comments/`)) {
      const relative = entry.path.slice(GIT_SYNC_SYNC_PATH_NOTES.length + 1)
      if (!isNotesCommentSidecarPath(relative)) {
        invalid(`Unsupported Notes comment sidecar: ${entry.path}.`)
      }
      if (entry.size > NOTES_MAX_COMMENTS_FILE_BYTES) {
        invalid(`Notes comment sidecar is too large: ${entry.path}.`)
      }
      notesCommentCount += 1
      if (notesCommentCount > NOTES_MAX_COMMENT_SIDECARS) {
        invalid('The remote workspace contains too many Notes comment sidecars.')
      }
      continue
    }

    if (entry.path.startsWith(`${GIT_SYNC_SYNC_PATH_NOTES}/`)) {
      const relative = entry.path.slice(GIT_SYNC_SYNC_PATH_NOTES.length + 1)
      if (normalizeNotesPath(relative) !== relative || !isNotesFilePath(relative)) {
        invalid(`Unsupported Notes file: ${entry.path}.`)
      }
      notesFileCount += 1
      if (notesFileCount > GIT_SYNC_MAX_NOTES_FILES) {
        invalid('The remote workspace contains too many Notes files.')
      }
      continue
    }

    if (entry.path.startsWith(`${GIT_SYNC_SYNC_PATH_SCRIPTS}/`)) {
      const relative = entry.path.slice(GIT_SYNC_SYNC_PATH_SCRIPTS.length + 1)
      if (relative === '.ditto/scripts.json') continue
      const segments = relative.split('/')
      const scriptId = segments[0] ?? ''
      if (!isScriptId(scriptId) || segments.length < 2 || segments.some((part) => !part)) {
        invalid(`Unsupported Scripts file: ${entry.path}.`)
      }
      scriptFileCount += 1
      if (scriptFileCount > GIT_SYNC_MAX_SCRIPT_FILES) {
        invalid('The remote workspace contains too many script files.')
      }
      continue
    }

    const match = new RegExp(
      `^${GIT_SYNC_SYNC_PATH_MODULES}/([a-z0-9][a-z0-9._-]{0,63})\\.json$`
    ).exec(entry.path)
    if (!match) invalid(`Unsupported remote file: ${entry.path}.`)
    const moduleId = match[1] ?? ''
    if (!isValidModuleDocumentKey(moduleId)) invalid(`Invalid remote module: ${moduleId}.`)
    if (isExcludedModuleKey(moduleId)) {
      invalid(`Remote workspace contains unsupported module "${moduleId}".`)
    }
    if (moduleEntries.has(moduleId)) invalid(`Duplicate remote module: ${moduleId}.`)
    moduleEntries.set(moduleId, entry)
  }

  if (!manifestEntry) invalid('The remote workspace is missing workspace.json.')

  const manifestRaw = parseJson(
    await engine.showFile(gitDir, oid, GIT_SYNC_SYNC_PATH_ROOT),
    'workspace.json'
  )
  const manifestSchemaVersion = manifestRaw.schemaVersion
  if (
    typeof manifestSchemaVersion !== 'number' ||
    !Number.isInteger(manifestSchemaVersion) ||
    manifestSchemaVersion < 1
  ) {
    invalid('workspace.json has an invalid schema version.')
  }
  if (manifestSchemaVersion > WORKSPACE_MANIFEST_SCHEMA_VERSION) {
    throw new GitSyncError(
      'SCHEMA_TOO_NEW',
      'The remote workspace was created by a newer version of Ditto.'
    )
  }

  const workspaceId = manifestRaw.id
  if (typeof workspaceId !== 'string' || !workspaceId || workspaceId.length > 200) {
    invalid('workspace.json has an invalid workspace id.')
  }
  if (typeof manifestRaw.createdAt !== 'string' || typeof manifestRaw.updatedAt !== 'string') {
    invalid('workspace.json is missing workspace timestamps.')
  }
  if (
    !manifestRaw.modules ||
    typeof manifestRaw.modules !== 'object' ||
    Array.isArray(manifestRaw.modules)
  ) {
    invalid('workspace.json is missing its module table.')
  }
  if (
    options.expectedWorkspaceId &&
    workspaceId !== options.expectedWorkspaceId
  ) {
    throw new GitSyncError(
      'WORKSPACE_MISMATCH',
      'The remote repository belongs to a different workspace.'
    )
  }

  if (notesMetaEntry) {
    const metaRaw = parseJson(
      await engine.showFile(gitDir, oid, notesMetaEntry.path),
      'notes metadata'
    )
    if (metaRaw.schemaVersion !== NOTES_META_SCHEMA_VERSION) {
      invalid('Notes metadata has an unsupported schema version.')
    }
    if (!metaRaw.icons || typeof metaRaw.icons !== 'object' || Array.isArray(metaRaw.icons)) {
      invalid('Notes metadata is missing its icon table.')
    }
    for (const [path, iconId] of Object.entries(metaRaw.icons as Record<string, unknown>)) {
      if (normalizeNotesPath(path) === null || !isValidNotesIconId(iconId)) {
        invalid('Notes metadata contains an invalid icon entry.')
      }
    }
  }

  if (aiIndexEntry) {
    const raw = parseJson(
      await engine.showFile(gitDir, oid, aiIndexEntry.path),
      'AI session index'
    )
    if (raw.schemaVersion !== AI_SESSION_INDEX_SCHEMA_VERSION) {
      invalid('AI session index has an unsupported schema version.')
    }
    sanitizeAiSessionIndex(raw)
  }

  const modules: RemoteModuleInfo[] = []
  for (const [moduleId, entry] of moduleEntries) {
    const raw = parseJson(
      await engine.showFile(gitDir, oid, entry.path),
      `module ${moduleId}`
    )
    const schemaVersion = raw.schemaVersion
    if (
      typeof schemaVersion !== 'number' ||
      !Number.isInteger(schemaVersion) ||
      schemaVersion < 1
    ) {
      invalid(`Module ${moduleId} has an invalid schema version.`)
    }
    if (typeof raw.updatedAt !== 'string' || !('data' in raw)) {
      invalid(`Module ${moduleId} has an invalid document envelope.`)
    }
    if (typeof raw.key === 'string' && raw.key !== moduleId) {
      invalid(`Module ${moduleId} has a mismatched document key.`)
    }
    const currentVersion = known[moduleId]
    if (typeof currentVersion === 'number' && schemaVersion > currentVersion) {
      throw new GitSyncError(
        'SCHEMA_TOO_NEW',
        `Remote module "${moduleId}" was created by a newer version of Ditto (schema ${schemaVersion}).`
      )
    }
    modules.push({ id: moduleId, schemaVersion })
  }

  const files = filesManifestEntry
    ? await validateRemoteFiles(
        engine,
        gitDir,
        oid,
        filesEntries,
        filesManifestEntry
      )
    : filesEntries.length > 0
      ? invalid('The remote workspace has Files data without a manifest.')
      : null

  return {
    oid,
    workspaceId,
    manifestSchemaVersion,
    modules: modules.sort((a, b) => a.id.localeCompare(b.id)),
    files,
    hasLfs: files?.hasLfs ?? false
  }
}
