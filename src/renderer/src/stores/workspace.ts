import { computed, reactive, type ComputedRef } from 'vue'
import type {
  WorkspaceBundle,
  WorkspaceFolderResult,
  WorkspaceImportResult,
  WorkspaceState,
  WorkspaceSummary
} from '@shared/workspace'
import { migrateWorkspaceBundle } from '@renderer/features/data/module-migrations'
import '@renderer/features/todo/migration'

interface WorkspaceLifecycle {
  beforeSwitch?: () => Promise<void>
  afterSwitch?: () => Promise<void>
  beforeSnapshot?: () => Promise<void>
}

interface WorkspaceRuntimeState {
  current: WorkspaceSummary | null
  workspaces: WorkspaceSummary[]
  loading: boolean
  busy: boolean
  error: string | null
  notice: string | null
}

const state = reactive<WorkspaceRuntimeState>({
  current: null,
  workspaces: [],
  loading: false,
  busy: false,
  error: null,
  notice: null
})

let lifecycle: WorkspaceLifecycle = {}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Workspace operation failed'
}

function applyState(next: WorkspaceState): void {
  state.current = next.current
  state.workspaces = next.workspaces
}

export function setWorkspaceLifecycle(next: WorkspaceLifecycle): void {
  lifecycle = next
}

export async function hydrateWorkspaceStore(): Promise<void> {
  state.loading = true
  state.error = null
  try {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    applyState(await window.ditto.workspace.bootstrap())
  } catch (error) {
    state.error = messageOf(error)
  } finally {
    state.loading = false
  }
}

async function transition(action: () => Promise<WorkspaceState>): Promise<void> {
  if (state.busy) return
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    await lifecycle.beforeSwitch?.()
    const next = await action()
    applyState(next)
    await lifecycle.afterSwitch?.()
  } catch (error) {
    state.error = messageOf(error)
  } finally {
    state.busy = false
  }
}

async function folderTransition(
  action: () => Promise<WorkspaceFolderResult | WorkspaceImportResult>,
  message: string
): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    await lifecycle.beforeSwitch?.()
    const result = await action()
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    if (!result.state) throw new Error('Workspace state is missing')
    applyState(result.state)
    await lifecycle.afterSwitch?.()
    state.notice = message
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function openWorkspaceFolder(): Promise<boolean> {
  return folderTransition(async () => {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    return window.ditto.workspace.openFolder()
  }, 'Workspace opened.')
}

export async function switchWorkspace(id: string): Promise<boolean> {
  if (state.current?.id === id) return true
  await transition(async () => {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    return window.ditto.workspace.switch(id)
  })
  if (!state.error) state.notice = 'Workspace switched.'
  return !state.error
}

export async function locateWorkspace(id: string): Promise<boolean> {
  return folderTransition(async () => {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    return window.ditto.workspace.locate(id)
  }, 'Workspace folder re-linked.')
}

export async function forgetWorkspace(id: string): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    const result = await window.ditto.workspace.forget(id)
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    if (!result.state) throw new Error('Workspace state is missing')
    applyState(result.state)
    state.notice = 'Workspace removed from registry. Folder files were kept.'
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function exportWorkspace(): Promise<boolean> {
  state.error = null
  state.notice = null
  try {
    if (!window.ditto?.workspace) throw new Error('Workspace bridge is unavailable')
    await lifecycle.beforeSnapshot?.()
    const result = await window.ditto.workspace.exportCurrent()
    if (result.canceled) return false
    if (result.error) throw new Error(result.error)
    state.notice = 'Workspace exported.'
    return true
  } catch (error) {
    state.error = messageOf(error)
    return false
  }
}

export async function importWorkspace(): Promise<boolean> {
  state.error = null
  state.notice = null
  if (!window.ditto?.workspace) {
    state.error = 'Workspace bridge is unavailable'
    return false
  }

  const picked = await window.ditto.workspace.pickImport()
  if (picked.canceled) return false
  if (picked.error) {
    state.error = picked.error
    return false
  }

  if (picked.archivePath) {
    return folderTransition(
      () => window.ditto!.workspace.importArchive(picked.archivePath!),
      'Workspace imported.'
    )
  }

  let bundle: WorkspaceBundle
  try {
    bundle = migrateWorkspaceBundle(picked.bundle)
  } catch (error) {
    state.error = messageOf(error)
    return false
  }

  return folderTransition(
    () => window.ditto!.workspace.importBundle(bundle),
    'Workspace imported.'
  )
}

export function clearWorkspaceMessage(): void {
  state.error = null
  state.notice = null
}

export function useWorkspaceStore(): {
  state: WorkspaceRuntimeState
  current: ComputedRef<WorkspaceSummary | null>
  workspaces: ComputedRef<WorkspaceSummary[]>
  workspaceLabel: ComputedRef<string>
  hydrateWorkspaceStore: typeof hydrateWorkspaceStore
  openWorkspaceFolder: typeof openWorkspaceFolder
  switchWorkspace: typeof switchWorkspace
  locateWorkspace: typeof locateWorkspace
  forgetWorkspace: typeof forgetWorkspace
  exportWorkspace: typeof exportWorkspace
  importWorkspace: typeof importWorkspace
  clearWorkspaceMessage: typeof clearWorkspaceMessage
} {
  return {
    state,
    current: computed(() => state.current),
    workspaces: computed(() => state.workspaces),
    workspaceLabel: computed(() => state.current?.name ?? 'NO WORKSPACE'),
    hydrateWorkspaceStore,
    openWorkspaceFolder,
    switchWorkspace,
    locateWorkspace,
    forgetWorkspace,
    exportWorkspace,
    importWorkspace,
    clearWorkspaceMessage
  }
}
