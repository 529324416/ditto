import { reactive } from 'vue'
import type { CloudSyncStatus } from '@shared/workspace'

interface CloudSyncLifecycle {
  beforeSnapshot?: () => Promise<void>
  reloadModules?: () => Promise<void>
}

interface CloudRuntimeState {
  status: CloudSyncStatus | null
  loading: boolean
  busy: boolean
  error: string | null
  notice: string | null
}

const state = reactive<CloudRuntimeState>({
  status: null,
  loading: false,
  busy: false,
  error: null,
  notice: null
})

let lifecycle: CloudSyncLifecycle = {}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Cloud sync failed'
}

function applyStatus(status: CloudSyncStatus | undefined): void {
  if (status) state.status = status
}

export function setCloudSyncLifecycle(next: CloudSyncLifecycle): void {
  lifecycle = next
}

export async function refreshCloudStatus(): Promise<void> {
  state.loading = true
  state.error = null
  try {
    if (!window.ditto?.cloudSync) throw new Error('Cloud sync bridge is unavailable')
    state.status = await window.ditto.cloudSync.status()
  } catch (error) {
    state.error = messageOf(error)
  } finally {
    state.loading = false
  }
}

export async function linkCloudFolder(): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.cloudSync) throw new Error('Cloud sync bridge is unavailable')
    const result = await window.ditto.cloudSync.link()
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    applyStatus(result.status)
    state.notice = 'Cloud folder linked.'
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function unlinkCloudFolder(): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.cloudSync) throw new Error('Cloud sync bridge is unavailable')
    const result = await window.ditto.cloudSync.unlink()
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    applyStatus(result.status)
    state.notice = 'Cloud folder unlinked.'
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function pushCloud(): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.cloudSync) throw new Error('Cloud sync bridge is unavailable')
    await lifecycle.beforeSnapshot?.()
    const result = await window.ditto.cloudSync.push()
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    applyStatus(result.status)
    state.notice = 'Workspace pushed to cloud folder.'
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function pullCloud(): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.cloudSync) throw new Error('Cloud sync bridge is unavailable')
    await lifecycle.beforeSnapshot?.()
    const result = await window.ditto.cloudSync.pull()
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    applyStatus(result.status)
    await lifecycle.reloadModules?.()
    state.notice = 'Cloud snapshot pulled. Local data was backed up first.'
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  } finally {
    state.busy = false
  }
}

export function clearCloudMessage(): void {
  state.error = null
  state.notice = null
}

export function useCloudSyncStore(): {
  state: CloudRuntimeState
  refreshCloudStatus: typeof refreshCloudStatus
  linkCloudFolder: typeof linkCloudFolder
  unlinkCloudFolder: typeof unlinkCloudFolder
  pushCloud: typeof pushCloud
  pullCloud: typeof pullCloud
  clearCloudMessage: typeof clearCloudMessage
} {
  return {
    state,
    refreshCloudStatus,
    linkCloudFolder,
    unlinkCloudFolder,
    pushCloud,
    pullCloud,
    clearCloudMessage
  }
}
