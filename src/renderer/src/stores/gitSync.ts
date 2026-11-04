import { reactive } from 'vue'
import type {
  GitSshKeyInfo,
  GitSyncConfigPatch,
  GitSyncConnectionInput,
  GitSyncErrorCode,
  GitSyncHostKeyInfo,
  GitSyncReason,
  GitSyncResult,
  GitSyncStatus,
  GitSyncTick
} from '@shared/git-sync'
import { notify } from '@renderer/stores/notices'
import { useWorkspaceStore } from '@renderer/stores/workspace'

interface GitSyncLifecycle {
  beforeSync?: () => Promise<void>
  afterSync?: () => Promise<void>
  refreshWorkspace?: () => Promise<void>
  knownModuleVersions?: () => Record<string, number>
}

export type GitSyncModalMode = 'publish' | 'adopt' | 'reconnect' | 'token'

interface GitSyncRuntimeState {
  status: GitSyncStatus | null
  loading: boolean
  busy: boolean
  error: string | null
  notice: string | null
}

const state = reactive<GitSyncRuntimeState>({
  status: null,
  loading: false,
  busy: false,
  error: null,
  notice: null
})

let lifecycle: GitSyncLifecycle = {}
let started = false
let startPromise: Promise<void> | null = null
let unsubscribeTick: (() => void) | null = null
let activeOperation: Promise<unknown> | null = null
let lastNoticeKey: string | null = null

function bridge() {
  const tool = window.ditto?.gitSync
  if (!tool) throw new Error('Git sync bridge is unavailable')
  return tool
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Cloud sync failed'
}

export function setGitSyncLifecycle(next: GitSyncLifecycle): void {
  lifecycle = next
}

export function useGitSyncStore(): GitSyncRuntimeState {
  return state
}

export async function refreshGitStatus(): Promise<void> {
  state.loading = true
  try {
    state.status = await bridge().status()
    state.error = null
  } catch (error) {
    state.error = messageOf(error)
  } finally {
    state.loading = false
  }
}

export async function startGitSyncRuntime(): Promise<void> {
  if (started) return startPromise ?? Promise.resolve()
  started = true
  startPromise = (async () => {
    state.loading = true
    try {
      await bridge().attach()
      unsubscribeTick = bridge().onTick((tick: GitSyncTick) => {
        void runSync(tick.reason)
      })
      await refreshGitStatus()
      state.error = null
    } catch (error) {
      state.error = messageOf(error)
    } finally {
      state.loading = false
    }
    // Let the initial render and TODO hydration settle before the first pull.
    window.setTimeout(() => {
      void runSync('startup')
    }, 1_000)
  })()
  return startPromise
}

export async function onGitSyncWorkspaceChanged(): Promise<void> {
  await refreshGitStatus()
  if (state.status?.mode === 'cloud' && state.status.configured) {
    // The workspace transition is still finishing; sync after it releases.
    window.setTimeout(() => {
      void runSync('workspace')
    }, 0)
  }
}

export async function waitForGitSyncIdle(): Promise<void> {
  if (activeOperation) await activeOperation.catch(() => undefined)
}

export async function runSync(reason: GitSyncReason): Promise<GitSyncResult | null> {
  if (useWorkspaceStore().state.busy) return null
  return withOperation(async () => {
    const current = state.status
    if (!current || current.mode !== 'cloud' || !current.configured) return null
    try {
      await lifecycle.beforeSync?.()
      const result = await bridge().sync({
        reason,
        workspaceId: useWorkspaceStore().current.value?.id,
        knownModuleVersions: lifecycle.knownModuleVersions?.()
      })
      state.status = result.status
      if (result.ok) {
        state.error = null
        lastNoticeKey = null
        if (result.action === 'pulled' || result.action === 'pulled-over-local') {
          await lifecycle.refreshWorkspace?.()
          await lifecycle.afterSync?.()
          if (result.action === 'pulled-over-local') notifyPulledOverLocal(result)
        }
      } else {
        handleFailure(result)
      }
      return result
    } catch (error) {
      notifyUnexpected(error)
      return null
    }
  })
}

export async function syncGitNow(): Promise<boolean> {
  const result = await runSync('manual')
  return Boolean(result?.ok)
}

export async function connectGitRepo(input: GitSyncConnectionInput): Promise<boolean> {
  return (
    (await withOperation(async () => {
      state.error = null
      state.notice = null
      try {
        await lifecycle.beforeSync?.()
        const result = await bridge().connect({
          ...input,
          knownModuleVersions: lifecycle.knownModuleVersions?.()
        })
        state.status = result.status
        if (!result.ok) {
          handleFailure(result)
          return false
        }
        await lifecycle.refreshWorkspace?.()
        state.notice = 'Cloud sync connected.'
        lastNoticeKey = null
        notify({
          level: 'success',
          title: 'CLOUD SYNC ENABLED',
          message: 'This workspace now pushes and pulls through its Git repository.',
          source: 'GIT SYNC'
        })
        return true
      } catch (error) {
        notifyUnexpected(error)
        return false
      }
    })) ?? false
  )
}

export async function adoptCloudWorkspace(input: GitSyncConnectionInput): Promise<boolean> {
  return (
    (await withOperation(async () => {
      state.error = null
      state.notice = null
      try {
        await lifecycle.beforeSync?.()
        const result = await bridge().adopt({
          ...input,
          knownModuleVersions: lifecycle.knownModuleVersions?.()
        })
        state.status = result.status
        if (result.canceled) return false
        if (!result.ok) {
          handleFailure(result)
          return false
        }
        await lifecycle.refreshWorkspace?.()
        await lifecycle.afterSync?.()
        state.notice = 'Cloud workspace added.'
        lastNoticeKey = null
        notify({
          level: 'success',
          title: 'CLOUD WORKSPACE ADDED',
          message: 'The repository was checked out into the selected folder.',
          source: 'GIT SYNC'
        })
        return true
      } catch (error) {
        notifyUnexpected(error)
        return false
      }
    })) ?? false
  )
}

export async function reconnectGitRepo(input: GitSyncConnectionInput): Promise<boolean> {
  return (
    (await withOperation(async () => {
      state.error = null
      state.notice = null
      try {
        await lifecycle.beforeSync?.()
        const result = await bridge().reconnect({
          ...input,
          knownModuleVersions: lifecycle.knownModuleVersions?.()
        })
        state.status = result.status
        if (!result.ok) {
          handleFailure(result)
          return false
        }
        await lifecycle.refreshWorkspace?.()
        await lifecycle.afterSync?.()
        state.notice = 'Cloud sync reconnected.'
        lastNoticeKey = null
        notify({
          level: 'success',
          title: 'CLOUD SYNC RECONNECTED',
          message: result.backupPath
            ? `Cloud data was applied; the previous local data is in ${result.backupPath}`
            : 'Cloud data was applied to this workspace.',
          source: 'GIT SYNC'
        })
        return true
      } catch (error) {
        notifyUnexpected(error)
        return false
      }
    })) ?? false
  )
}

export async function disconnectGitCloud(): Promise<boolean> {
  return (
    (await withOperation(async () => {
      state.error = null
      state.notice = null
      try {
        const result = await bridge().disconnect()
        state.status = result.status
        if (result.canceled) return false
        if (!result.ok) {
          handleFailure(result)
          return false
        }
        await lifecycle.refreshWorkspace?.()
        state.notice = 'Cloud sync disabled.'
        lastNoticeKey = null
        notify({
          level: 'info',
          title: 'LOCAL STORAGE ENABLED',
          message: 'The Git binding was removed; the remote repository is kept.',
          source: 'GIT SYNC'
        })
        return true
      } catch (error) {
        notifyUnexpected(error)
        return false
      }
    })) ?? false
  )
}

export async function updateGitSyncConfig(patch: GitSyncConfigPatch): Promise<boolean> {
  return (
    (await withOperation(async () => {
      try {
        state.status = await bridge().updateConfig(patch)
        state.error = null
        return true
      } catch (error) {
        notifyUnexpected(error)
        return false
      }
    })) ?? false
  )
}

export async function replaceGitToken(token: string): Promise<boolean> {
  return (
    (await withOperation(async () => {
      try {
        state.status = await bridge().replaceToken(token)
        state.error = null
        state.notice = 'Token updated.'
        lastNoticeKey = null
        notify({
          level: 'info',
          title: 'TOKEN UPDATED',
          message: 'The next cloud sync will use the new access token.',
          source: 'GIT SYNC'
        })
        return true
      } catch (error) {
        notifyUnexpected(error)
        return false
      }
    })) ?? false
  )
}

export async function generateGitSshKey(): Promise<GitSshKeyInfo | null> {
  return (
    (await withOperation(async () => {
      try {
        const info = await bridge().generateSshKey()
        state.error = null
        return info
      } catch (error) {
        notifyUnexpected(error)
        return null
      }
    })) ?? null
  )
}

export async function getGitSshKey(): Promise<GitSshKeyInfo | null> {
  try {
    return await bridge().getSshKey()
  } catch {
    return null
  }
}

export async function chooseGitSshKey(): Promise<string | null> {
  try {
    return await bridge().chooseSshKey()
  } catch (error) {
    notifyUnexpected(error)
    return null
  }
}

export async function scanGitHostKey(repoUrl: string): Promise<GitSyncHostKeyInfo | null> {
  try {
    return await bridge().scanHostKey(repoUrl)
  } catch (error) {
    notifyUnexpected(error)
    return null
  }
}

export async function getGitProxy(): Promise<string | null> {
  try {
    return await bridge().getProxy()
  } catch {
    return null
  }
}

export async function setGitProxy(url: string | null): Promise<string | null> {
  try {
    return await bridge().setProxy(url)
  } catch (error) {
    notifyUnexpected(error)
    return null
  }
}

export function clearGitSyncMessage(): void {
  state.error = null
  state.notice = null
}

export function teardownGitSyncRuntime(): void {
  unsubscribeTick?.()
  unsubscribeTick = null
  started = false
  startPromise = null
}

async function withOperation<T>(task: () => Promise<T>): Promise<T | null> {
  if (activeOperation) return null
  const promise = task()
  activeOperation = promise
  state.busy = true
  try {
    return await promise
  } finally {
    activeOperation = null
    state.busy = false
  }
}

function handleFailure(result: GitSyncResult): void {
  state.error = result.message ?? 'Cloud sync failed.'
  if (result.canceled) return
  const code = result.errorCode
  if (!code || code === 'BUSY' || code === 'NETWORK') return
  const key = `${code}:${result.message ?? ''}`
  if (lastNoticeKey === key) return
  lastNoticeKey = key
  notify({
    level: 'error',
    title: errorTitle(code),
    message: result.message ?? 'Cloud sync failed.',
    source: 'GIT SYNC'
  })
}

function notifyPulledOverLocal(result: GitSyncResult): void {
  notify({
    level: 'warning',
    title: 'CLOUD DATA APPLIED',
    message: result.backupPath
      ? `Local changes were replaced by cloud data and backed up to ${result.backupPath}`
      : 'Local changes were replaced by cloud data.',
    source: 'GIT SYNC'
  })
}

function notifyUnexpected(error: unknown): void {
  const message = messageOf(error)
  state.error = message
  const key = `UNEXPECTED:${message}`
  if (lastNoticeKey === key) return
  lastNoticeKey = key
  notify({
    level: 'error',
    title: 'CLOUD SYNC FAILED',
    message,
    source: 'GIT SYNC'
  })
}

function errorTitle(code: GitSyncErrorCode): string {
  switch (code) {
    case 'AUTH':
      return 'CLOUD AUTH FAILED'
    case 'SSH_KEY_MISSING':
      return 'SSH KEY REQUIRED'
    case 'SSH_KEY_INVALID':
      return 'SSH KEY INVALID'
    case 'SSH_HOST_KEY':
      return 'SSH HOST KEY'
    case 'GIT_MISSING':
      return 'GIT NOT FOUND'
    case 'GIT_LFS_MISSING':
      return 'GIT LFS REQUIRED'
    case 'REPO_NOT_EMPTY':
      return 'REPOSITORY NOT EMPTY'
    case 'REPO_EMPTY':
      return 'REPOSITORY EMPTY'
    case 'REMOTE_INVALID':
      return 'REMOTE DATA INVALID'
    case 'SCHEMA_TOO_NEW':
      return 'UPDATE DITTO'
    case 'WORKSPACE_MISMATCH':
      return 'WORKSPACE MISMATCH'
    case 'TOKEN_UNAVAILABLE':
      return 'TOKEN UNAVAILABLE'
    case 'CONFIG':
      return 'CLOUD CONFIG ERROR'
    default:
      return 'CLOUD SYNC FAILED'
  }
}
