import type { WorkspaceState, WorkspaceStorageMode } from './workspace'
import {
  GIT_PROVIDERS,
  defaultGitAuthOption,
  gitAuthOption,
  gitProviderById,
  gitProviderForHost,
  gitProviderForRepoKey,
  type GitAuthOption,
  type GitAuthScope,
  type GitAuthStrategyId,
  type GitTransport
} from './git-providers'

export const GIT_SYNC_CONFIG_SCHEMA_VERSION = 2
export const GIT_SYNC_DEFAULT_INTERVAL_MINUTES = 5
export const GIT_SYNC_MIN_INTERVAL_MINUTES = 1
export const GIT_SYNC_MAX_INTERVAL_MINUTES = 60
export const GIT_SYNC_MAX_REPO_URL_LENGTH = 512
export const GIT_SYNC_MAX_BRANCH_LENGTH = 120
export const GIT_SYNC_MAX_USERNAME_LENGTH = 100
export const GIT_SYNC_MAX_TOKEN_LENGTH = 512
export const GIT_SYNC_MAX_MODULE_COUNT = 64
export const GIT_SYNC_MAX_NOTES_FILES = 5000
export const GIT_SYNC_MAX_AI_SESSIONS = 2000
export const GIT_SYNC_MAX_SCRIPT_FILES = 2000
export const GIT_SYNC_MAX_REMOTE_FILE_BYTES = 5 * 1024 * 1024
export const GIT_SYNC_MAX_REMOTE_TOTAL_BYTES = 60 * 1024 * 1024
export const GIT_SYNC_MAX_FILES_ENTRIES = 50_000
export const GIT_SYNC_MAX_FILES_NORMAL_TOTAL_BYTES = 2 * 1024 * 1024 * 1024
export const GIT_SYNC_MAX_LFS_POINTER_BYTES = 1024
export const GIT_SYNC_SYNC_PATH_ROOT = 'workspace.json'
export const GIT_SYNC_SYNC_PATH_MODULES = 'modules'
export const GIT_SYNC_SYNC_PATH_NOTES = 'notes'
export const GIT_SYNC_SYNC_PATH_FILES = 'files'
export const GIT_SYNC_SYNC_PATH_AI = 'ai'
export const GIT_SYNC_SYNC_PATH_SCRIPTS = 'scripts'
export const GIT_SYNC_EXCLUDED_MODULE_KEYS = ['todo-brief'] as const

export type GitSyncPhase =
  | 'idle'
  | 'checking'
  | 'syncing'
  | 'pulling'
  | 'pushing'
  | 'offline'
  | 'error'
  | 'disabled'

export type GitSyncErrorCode =
  | 'AUTH'
  | 'NETWORK'
  | 'REPO_NOT_EMPTY'
  | 'REPO_EMPTY'
  | 'REPO_NOT_FOUND'
  | 'REMOTE_INVALID'
  | 'SCHEMA_TOO_NEW'
  | 'WORKSPACE_MISMATCH'
  | 'WORKSPACE_NOT_FOUND'
  | 'GIT_MISSING'
  | 'GIT_LFS_MISSING'
  | 'GIT_FAILED'
  | 'TOKEN_UNAVAILABLE'
  | 'SSH_KEY_MISSING'
  | 'SSH_KEY_INVALID'
  | 'SSH_HOST_KEY'
  | 'CONFIG'
  | 'BUSY'
  | 'UNKNOWN'

const GIT_SYNC_ERROR_CODES: ReadonlySet<string> = new Set<GitSyncErrorCode>([
  'AUTH',
  'NETWORK',
  'REPO_NOT_EMPTY',
  'REPO_EMPTY',
  'REPO_NOT_FOUND',
  'REMOTE_INVALID',
  'SCHEMA_TOO_NEW',
  'WORKSPACE_MISMATCH',
  'WORKSPACE_NOT_FOUND',
  'GIT_MISSING',
  'GIT_LFS_MISSING',
  'GIT_FAILED',
  'TOKEN_UNAVAILABLE',
  'SSH_KEY_MISSING',
  'SSH_KEY_INVALID',
  'SSH_HOST_KEY',
  'CONFIG',
  'BUSY',
  'UNKNOWN'
])

export const GIT_REPO_HOSTS = GIT_PROVIDERS.flatMap((provider) => provider.hosts)

export interface GitRepoUrlInfo {
  /** Canonical URL passed to git (HTTPS or SSH). */
  url: string
  providerId: string
  transport: GitTransport
  host: string
  owner: string
  repo: string
  repoKey: string
  display: string
}

export type GitRepoUrlPolicy = (input: unknown) => GitRepoUrlInfo | null

export interface GitSyncBinding {
  workspaceId: string
  providerId: string
  authOptionId: string
  authStrategyId: GitAuthStrategyId
  authScope: GitAuthScope
  repoUrl: string
  repoKey: string
  branch: string
  username: string | null
  sshKeySource: 'generated' | 'imported' | null
  sshKeyPath: string | null
  sshPublicKey: string | null
  sshKeyFingerprint: string | null
  autoSync: boolean
  intervalMinutes: number
  lastSyncedAt: string | null
  lastCommit: string | null
  lastRemoteCommit: string | null
  lastErrorCode: GitSyncErrorCode | null
  lastErrorMessage: string | null
  lastErrorAt: string | null
}

export interface GitSyncConfigDocument {
  schemaVersion: number
  workspaces: Record<string, GitSyncBinding>
}

export interface GitSyncStatus {
  mode: WorkspaceStorageMode
  configured: boolean
  providerId: string | null
  authOptionId: string | null
  authStrategyId: GitAuthStrategyId | null
  authScope: GitAuthScope | null
  repoUrl: string | null
  branch: string | null
  username: string | null
  autoSync: boolean
  intervalMinutes: number
  phase: GitSyncPhase
  lastSyncedAt: string | null
  lastCommit: string | null
  hasToken: boolean
  hasSshKey: boolean
  sshKeySource: 'generated' | 'imported' | null
  sshKeyPath: string | null
  sshPublicKey: string | null
  sshKeyFingerprint: string | null
  errorCode: GitSyncErrorCode | null
  message: string | null
}

export type GitSyncReason = 'startup' | 'interval' | 'resume' | 'focus' | 'workspace' | 'manual'

export interface GitSyncTick {
  reason: GitSyncReason
}

export interface GitSshKeyInput {
  source: 'generated' | 'imported'
  path?: string
}

export interface GitSyncConnectionInput {
  repoUrl: string
  branch?: string
  authOptionId?: string
  username?: string
  token?: string
  sshKey?: GitSshKeyInput
  sshHostKeyFingerprint?: string
  autoSync?: boolean
  intervalMinutes?: number
  knownModuleVersions?: Record<string, number>
}

export interface GitSshKeyInfo {
  providerId: string
  publicKey: string
  fingerprint: string
  source: 'generated' | 'imported'
  path: string | null
}

export interface GitSyncHostKeyInfo {
  providerId: string
  host: string
  fingerprint: string
  algorithm: string
  known: boolean
  matchesKnown: boolean
}

export interface GitSyncSyncInput {
  reason: GitSyncReason
  workspaceId?: string
  knownModuleVersions?: Record<string, number>
}

export interface GitSyncConfigPatch {
  autoSync?: boolean
  intervalMinutes?: number
}

export type GitSyncAction =
  | 'none'
  | 'pushed'
  | 'pulled'
  | 'pulled-over-local'
  | 'published'
  | 'adopted'
  | 'reconnected'
  | 'disconnected'
  | 'error'

export interface GitSyncResult {
  ok: boolean
  canceled?: boolean
  action: GitSyncAction
  status: GitSyncStatus
  errorCode?: GitSyncErrorCode
  message?: string
  detail?: string
  backupPath?: string
  moduleIds?: string[]
  workspace?: WorkspaceState
}

export interface GitSyncBridge {
  status(): Promise<GitSyncStatus>
  attach(): Promise<void>
  connect(input: GitSyncConnectionInput): Promise<GitSyncResult>
  adopt(input: GitSyncConnectionInput): Promise<GitSyncResult>
  reconnect(input: GitSyncConnectionInput): Promise<GitSyncResult>
  disconnect(): Promise<GitSyncResult>
  sync(input: GitSyncSyncInput): Promise<GitSyncResult>
  updateConfig(patch: GitSyncConfigPatch): Promise<GitSyncStatus>
  replaceToken(token: string): Promise<GitSyncStatus>
  generateSshKey(): Promise<GitSshKeyInfo>
  getSshKey(): Promise<GitSshKeyInfo | null>
  chooseSshKey(): Promise<string | null>
  scanHostKey(repoUrl: string): Promise<GitSyncHostKeyInfo>
  getProxy(): Promise<string | null>
  setProxy(url: string | null): Promise<string | null>
  onTick(callback: (tick: GitSyncTick) => void): () => void
}

export function isGitSyncErrorCode(value: unknown): value is GitSyncErrorCode {
  return typeof value === 'string' && GIT_SYNC_ERROR_CODES.has(value)
}

export function isSshAuthOption(option: GitAuthOption | null): boolean {
  return option?.strategyId === 'ssh-key'
}

export function resolveGitProviderOption(
  repoHost: string,
  optionId?: string | null
): { providerId: string; option: GitAuthOption } | null {
  const provider = gitProviderForHost(repoHost)
  if (!provider) return null
  const option = optionId
    ? gitAuthOption(provider.id, optionId)
    : defaultGitAuthOption(provider.id)
  if (!option || option.providerId !== provider.id) return null
  return { providerId: provider.id, option }
}

export function gitProviderOptionForBinding(
  binding: Pick<GitSyncBinding, 'providerId' | 'authOptionId'>
): GitAuthOption | null {
  return gitAuthOption(binding.providerId, binding.authOptionId)
}

export function gitProviderForBinding(
  binding: Pick<GitSyncBinding, 'providerId' | 'repoKey'>
) {
  return gitProviderById(binding.providerId) ?? gitProviderForRepoKey(binding.repoKey)
}

/**
 * Only HTTPS / SSH repositories for registered providers (currently GitHub and
 * Gitee) are accepted. The future self-hosted provider can supply its own
 * `GitRepoUrlPolicy`; the core never interprets arbitrary hosts itself.
 */
export function parseGitRepoUrl(input: unknown): GitRepoUrlInfo | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > GIT_SYNC_MAX_REPO_URL_LENGTH) return null

  // SCP-like SSH URL: git@github.com:owner/repo.git
  const scp = /^git@([A-Za-z0-9.-]+):([^\s]+)$/.exec(trimmed)
  if (scp) {
    return repoInfoFromParts(scp[1] ?? '', scp[2] ?? '', 'ssh')
  }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }

  if (url.search || url.hash) return null
  if (url.port) return null

  if (url.protocol === 'https:') {
    if (url.username || url.password) return null
    return repoInfoFromParts(url.hostname, url.pathname, 'https')
  }

  if (url.protocol === 'ssh:') {
    if (url.username !== 'git' || url.password) return null
    return repoInfoFromParts(url.hostname, url.pathname, 'ssh')
  }

  return null
}

function repoInfoFromParts(
  hostInput: string,
  pathInput: string,
  transport: GitTransport
): GitRepoUrlInfo | null {
  const host = hostInput.toLowerCase().replace(/^www\./, '')
  const provider = gitProviderForHost(host)
  if (!provider) return null
  if (transport === 'ssh' && host !== provider.sshHost) return null

  const segments = pathInput.split('/').filter((segment) => segment.length > 0)
  if (segments.length !== 2) return null

  const owner = segments[0] ?? ''
  let repo = segments[1] ?? ''
  if (repo.toLowerCase().endsWith('.git')) repo = repo.slice(0, -4)

  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner)) return null
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) return null
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return null

  return {
    url:
      transport === 'https'
        ? `https://${host}/${owner}/${repo}.git`
        : `git@${host}:${owner}/${repo}.git`,
    providerId: provider.id,
    transport,
    host,
    owner,
    repo,
    repoKey: `${host}/${owner}/${repo}`.toLowerCase(),
    display: `${host}/${owner}/${repo}`
  }
}

/** Test / future self-hosted hook; never used by the production bridge. */
export function createPermissiveRepoUrlPolicy(): GitRepoUrlPolicy {
  return (input: unknown): GitRepoUrlInfo | null => {
    if (typeof input !== 'string') return null
    const trimmed = input.trim()
    if (!trimmed || trimmed.length > GIT_SYNC_MAX_REPO_URL_LENGTH) return null
    const slug = trimmed
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'local'
    return {
      url: trimmed,
      providerId: 'test',
      transport: 'https',
      host: 'local',
      owner: 'local',
      repo: slug,
      repoKey: `local/${slug}`.toLowerCase(),
      display: trimmed
    }
  }
}

export function sanitizeGitBranch(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const branch = input.trim()
  if (!branch || branch.length > GIT_SYNC_MAX_BRANCH_LENGTH) return null
  if (branch === 'HEAD' || branch === '@') return null
  if (branch.startsWith('-') || branch.startsWith('/') || branch.endsWith('/')) return null
  if (branch.endsWith('.') || branch.endsWith('.lock')) return null
  if (branch.includes('..') || branch.includes('//')) return null
  if (/[\s~^:?*[\\\x00-\x1f\x7f]/.test(branch)) return null

  for (const part of branch.split('/')) {
    if (!part) return null
    if (part.startsWith('.') || part.endsWith('.lock')) return null
  }

  return branch
}

export function sanitizeGitUsername(input: unknown, host: string): string {
  if (typeof input === 'string') {
    const username = input.trim()
    if (
      username.length > 0 &&
      username.length <= GIT_SYNC_MAX_USERNAME_LENGTH &&
      /^[A-Za-z0-9._@-]+$/.test(username)
    ) {
      return username
    }
  }
  return defaultGitUsername(host)
}

export function defaultGitUsername(host: string): string {
  return gitProviderForHost(host)?.defaultUsername ?? 'x-access-token'
}

export function defaultGitBranch(host: string): string {
  return gitProviderForHost(host)?.defaultBranch ?? 'main'
}

export function sanitizeGitToken(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const token = input.trim()
  if (!token || token.length > GIT_SYNC_MAX_TOKEN_LENGTH) return null
  if (/[\s\x00-\x1f\x7f]/.test(token)) return null
  return token
}

export function sanitizeGitSyncInterval(input: unknown): number {
  const value =
    typeof input === 'number'
      ? input
      : typeof input === 'string'
        ? Number.parseInt(input, 10)
        : Number.NaN
  if (!Number.isFinite(value)) return GIT_SYNC_DEFAULT_INTERVAL_MINUTES
  const minutes = Math.round(value)
  return Math.min(
    GIT_SYNC_MAX_INTERVAL_MINUTES,
    Math.max(GIT_SYNC_MIN_INTERVAL_MINUTES, minutes)
  )
}

export function isValidModuleDocumentKey(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/.test(value)
}

export function isExcludedModuleKey(value: string): boolean {
  return (GIT_SYNC_EXCLUDED_MODULE_KEYS as readonly string[]).includes(value)
}

function cleanIsoString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 40) return null
  return trimmed
}

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLength) return null
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(trimmed)) return null
  return trimmed
}

function cleanSshKeyPath(value: unknown): string | null {
  const path = cleanString(value, 1024)
  if (!path) return null
  if (/[\x00-\x1f\x7f]/.test(path)) return null
  return path
}

export function sanitizeGitSyncBinding(
  value: unknown,
  fallbackWorkspaceId?: string
): GitSyncBinding | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>

  const workspaceId =
    typeof raw.workspaceId === 'string' && raw.workspaceId
      ? raw.workspaceId
      : (fallbackWorkspaceId ?? '')
  if (!workspaceId || workspaceId.length > 200) return null

  if (typeof raw.repoUrl !== 'string') return null
  const rawRepoUrl = raw.repoUrl.trim()
  if (!rawRepoUrl || rawRepoUrl.length > GIT_SYNC_MAX_REPO_URL_LENGTH) return null

  const info = parseGitRepoUrl(rawRepoUrl)
  const providerId =
    info?.providerId ??
    (typeof raw.providerId === 'string' && raw.providerId.trim()
      ? raw.providerId.trim().slice(0, 64)
      : (typeof raw.repoKey === 'string' ? gitProviderForRepoKey(raw.repoKey)?.id : null)) ??
    'github'

  let option = gitAuthOption(providerId, typeof raw.authOptionId === 'string' ? raw.authOptionId : null)
  if (option && info && option.transport !== info.transport) option = null
  option = option ?? defaultGitAuthOption(providerId, info?.transport)
  if (!option) {
    const strategyId: GitAuthStrategyId =
      raw.authStrategyId === 'ssh-key' ? 'ssh-key' : 'https-token'
    const authScope: GitAuthScope =
      raw.authScope === 'repository' || raw.authScope === 'account' || raw.authScope === 'both'
        ? raw.authScope
        : 'account'
    option = {
      id:
        typeof raw.authOptionId === 'string' && raw.authOptionId.trim()
          ? raw.authOptionId.trim().slice(0, 100)
          : `${providerId}-${strategyId}`,
      providerId,
      strategyId,
      transport: strategyId === 'ssh-key' ? 'ssh' : 'https',
      scope: authScope,
      label: strategyId === 'ssh-key' ? 'SSH key' : 'HTTPS token',
      description: 'Custom provider credential.',
      recommended: true,
      available: true,
      instructions: []
    }
  }

  const repoUrl = info?.url ?? rawRepoUrl
  const repoKey = info?.repoKey ?? (typeof raw.repoKey === 'string' ? raw.repoKey.trim().toLowerCase() : '')
  if (!repoKey || repoKey.length > GIT_SYNC_MAX_REPO_URL_LENGTH) return null

  const branch = sanitizeGitBranch(raw.branch) ?? defaultGitBranch(info?.host ?? 'github.com')
  const username =
    option.strategyId === 'https-token'
      ? sanitizeGitUsername(raw.username, info?.host ?? 'github.com')
      : null

  const ssh = option.strategyId === 'ssh-key'
  const sshKeySource =
    ssh && (raw.sshKeySource === 'generated' || raw.sshKeySource === 'imported')
      ? raw.sshKeySource
      : null
  const sshKeyPath = ssh && sshKeySource === 'imported' ? cleanSshKeyPath(raw.sshKeyPath) : null
  const sshPublicKey = ssh ? cleanString(raw.sshPublicKey, 8192) : null
  const sshKeyFingerprint = ssh ? cleanString(raw.sshKeyFingerprint, 200) : null

  const errorCode = isGitSyncErrorCode(raw.lastErrorCode) ? raw.lastErrorCode : null
  const lastErrorMessage =
    typeof raw.lastErrorMessage === 'string' && raw.lastErrorMessage.trim()
      ? raw.lastErrorMessage.trim().slice(0, 500)
      : null

  return {
    workspaceId,
    providerId,
    authOptionId: option.id,
    authStrategyId: option.strategyId,
    authScope: option.scope,
    repoUrl,
    repoKey,
    branch,
    username,
    sshKeySource,
    sshKeyPath,
    sshPublicKey,
    sshKeyFingerprint,
    autoSync: raw.autoSync !== false,
    intervalMinutes: sanitizeGitSyncInterval(raw.intervalMinutes),
    lastSyncedAt: cleanIsoString(raw.lastSyncedAt),
    lastCommit: cleanIsoString(raw.lastCommit),
    lastRemoteCommit: cleanIsoString(raw.lastRemoteCommit),
    lastErrorCode: errorCode,
    lastErrorMessage: errorCode ? lastErrorMessage : null,
    lastErrorAt: errorCode ? cleanIsoString(raw.lastErrorAt) : null
  }
}

export function sanitizeGitSyncConfigDocument(value: unknown): GitSyncConfigDocument {
  const empty: GitSyncConfigDocument = {
    schemaVersion: GIT_SYNC_CONFIG_SCHEMA_VERSION,
    workspaces: {}
  }
  if (!value || typeof value !== 'object') return empty
  const raw = value as Record<string, unknown>
  const workspaces: Record<string, GitSyncBinding> = {}
  const source = raw.workspaces
  if (!source || typeof source !== 'object') return empty

  let count = 0
  for (const [workspaceId, entry] of Object.entries(source as Record<string, unknown>)) {
    if (count >= 32) break
    const binding = sanitizeGitSyncBinding(entry, workspaceId)
    if (!binding) continue
    if (binding.workspaceId !== workspaceId) continue
    workspaces[workspaceId] = binding
    count += 1
  }

  return {
    schemaVersion: GIT_SYNC_CONFIG_SCHEMA_VERSION,
    workspaces
  }
}

export function sanitizeKnownModuleVersions(value: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  let count = 0
  for (const [id, version] of Object.entries(value as Record<string, unknown>)) {
    if (count >= GIT_SYNC_MAX_MODULE_COUNT) break
    if (!isValidModuleDocumentKey(id)) continue
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) continue
    out[id] = version
    count += 1
  }
  return out
}

export function createEmptyGitSyncStatus(
  mode: WorkspaceStorageMode,
  intervalMinutes = GIT_SYNC_DEFAULT_INTERVAL_MINUTES
): GitSyncStatus {
  return {
    mode,
    configured: false,
    providerId: null,
    authOptionId: null,
    authStrategyId: null,
    authScope: null,
    repoUrl: null,
    branch: null,
    username: null,
    autoSync: false,
    intervalMinutes: sanitizeGitSyncInterval(intervalMinutes),
    phase: mode === 'cloud' ? 'error' : 'disabled',
    lastSyncedAt: null,
    lastCommit: null,
    hasToken: false,
    hasSshKey: false,
    sshKeySource: null,
    sshKeyPath: null,
    sshPublicKey: null,
    sshKeyFingerprint: null,
    errorCode: null,
    message: null
  }
}
