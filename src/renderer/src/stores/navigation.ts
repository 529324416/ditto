/**
 * Navigation history store — the app-level jump stack.
 *
 * Records three location shapes:
 * - `route`   every non-Tasks / non-Notes route (Dashboard, Settings, Files,
 *             Scripts, tools, workers …) so "back" works module-wide.
 * - `tasks`   the active Project plus the browse mode, so intra-module jumps
 *             between Projects / views are recorded too.
 * - `notes`   the open document.
 *
 * Restoring sets `restoring` for the whole async restore plus one tick, so the
 * watchers that observe the restored state do not push new entries.
 */

import { computed, nextTick, reactive, watch } from 'vue'
import router from '@renderer/router'
import { findModuleDefinition } from '@shared/modules'
import { notesBaseName } from '@shared/notes'
import { todoBrowseMode, useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTodoStore } from '@renderer/features/todo/store'
import { revealTodoTarget } from '@renderer/features/todo/reveal'
import { openNote, state as notesState } from '@renderer/features/notes/store'
import { ensureModuleRoute } from '@renderer/tools/ditto-links/navigate'
import {
  canNavigateBack,
  canNavigateForward,
  createNavigationHistory,
  currentNavigationEntry,
  navigationLocationKey,
  recordNavigation,
  stepBack,
  stepForward,
  type NavigationEntry,
  type NavigationLocation
} from '../features/navigation/history'

const history = reactive(createNavigationHistory())
let restoring = false
/** A jump can settle through two states (old Project → new Project); merge them. */
const COALESCE_MS = 600
let lastRecordAt = 0

export const canGoBack = computed(() => canNavigateBack(history))
export const canGoForward = computed(() => canNavigateForward(history))
export const currentNavigation = computed(() => currentNavigationEntry(history))

function record(location: NavigationLocation, label: string): void {
  if (restoring) return
  const now = Date.now()
  const previous = history.entries[history.index]
  const canCoalesce =
    previous &&
    history.index === history.entries.length - 1 &&
    now - lastRecordAt < COALESCE_MS &&
    previous.location.type === location.type &&
    previous.key !== navigationLocationKey(location)
  lastRecordAt = now

  if (canCoalesce) {
    // Replace the transitional entry instead of adding a step the user never saw.
    previous.key = navigationLocationKey(location)
    previous.label = label
    previous.location = location
    previous.at = now
    return
  }
  recordNavigation(history, location, label, now)
}

function currentModuleId(): string | null {
  const route = router.currentRoute.value
  return route.name === 'module' && typeof route.params.id === 'string' ? route.params.id : null
}

function routeLabel(path: string): string {
  if (path === '/') return 'Dashboard'
  if (path.startsWith('/modules')) return 'Module Library'
  if (path.startsWith('/settings')) return 'Settings'
  if (path.startsWith('/workers')) return 'Workers'
  if (path.startsWith('/tools/icons')) return 'Icon Pool'
  if (path.startsWith('/tools/local-server')) return 'Local Server'
  if (path.startsWith('/tools/message-box')) return 'Message Box'
  if (path.startsWith('/tools/web-search')) return 'Web Search'
  if (path.startsWith('/tools/translate')) return 'Translate'
  if (path.startsWith('/tools/python')) return 'Python Environment'
  if (path.startsWith('/tools/ai')) return 'AI Console'
  const moduleMatch = /^\/module\/([^/]+)/.exec(path)
  if (moduleMatch) return findModuleDefinition(moduleMatch[1])?.name ?? moduleMatch[1]
  return path
}

const todoStore = useTodoStore()

function recordTasksSnapshot(): void {
  const projectId = todoStore.state.activeProjectId
  const project = projectId ? todoStore.projectById.value.get(projectId) : null
  record(
    { type: 'tasks', projectId, mode: todoBrowseMode.value },
    project?.title ?? 'Tasks'
  )
}

function recordNotesSnapshot(): void {
  const path = notesState.activePath
  if (!path) {
    record({ type: 'route', path: '/module/notes' }, 'Notes')
    return
  }
  record({ type: 'notes', path }, notesBaseName(path))
}

router.afterEach((to) => {
  if (restoring) return
  const moduleId = to.name === 'module' && typeof to.params.id === 'string' ? to.params.id : null
  if (moduleId === 'tasks') {
    recordTasksSnapshot()
    return
  }
  if (moduleId === 'notes') {
    recordNotesSnapshot()
    return
  }
  record({ type: 'route', path: to.fullPath }, routeLabel(to.path))
})

// Intra-module jumps: another Project / view in Tasks, another document in Notes.
watch(
  () => [todoStore.state.activeProjectId, todoBrowseMode.value] as const,
  () => {
    if (restoring) return
    if (currentModuleId() === 'tasks') recordTasksSnapshot()
  }
)

watch(
  () => notesState.activePath,
  () => {
    if (restoring) return
    if (currentModuleId() === 'notes') recordNotesSnapshot()
  }
)

async function restore(entry: NavigationEntry): Promise<void> {
  restoring = true
  try {
    const location = entry.location
    if (location.type === 'tasks') {
      await ensureModuleRoute('tasks')
      const restored = location.projectId
        ? await revealTodoTarget({
            kind: 'project',
            id: location.projectId,
            mode: location.mode
          })
        : false
      if (!restored) useTodoBrowseMode().setMode(location.mode)
    } else if (location.type === 'notes') {
      await ensureModuleRoute('notes')
      await openNote(location.path)
    } else {
      await router.push(location.path)
    }
  } catch (error) {
    console.warn('[ditto] navigation restore failed', error)
  } finally {
    // Let post-flush watchers observe the restored state before recording ends.
    await nextTick()
    restoring = false
    // The next user navigation is a real step, never a coalesced one.
    lastRecordAt = 0
  }
}

export async function goBackNavigation(): Promise<boolean> {
  const entry = stepBack(history)
  if (!entry) return false
  await restore(entry)
  return true
}

export async function goForwardNavigation(): Promise<boolean> {
  const entry = stepForward(history)
  if (!entry) return false
  await restore(entry)
  return true
}
