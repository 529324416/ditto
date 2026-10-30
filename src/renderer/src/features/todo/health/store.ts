import { reactive } from 'vue'
import { localDateISO, type TodoNode, type TodoProject } from '../model'
import {
  DEFAULT_HEALTH_WEIGHTS,
  applyCompletionDelta,
  calculateWorkspaceHealth,
  pruneCompletionDays,
  sanitizeHealthWeights,
  sanitizeTodoHealthDocument,
  seedCompletionDays,
  timestampDate,
  type HealthWeights,
  type ProjectHealthSnapshot,
  type TodoCompletionDay,
  type TodoHealthDocument
} from './model'
import { loadTodoHealth, saveTodoHealth } from './repository'

export interface TodoHealthState {
  loaded: boolean
  loading: boolean
  saving: boolean
  error: string | null
  completionDays: TodoCompletionDay[]
  weights: HealthWeights
  snapshots: Record<string, ProjectHealthSnapshot>
  lastCalculatedOn: string | null
}

const state = reactive<TodoHealthState>({
  loaded: false,
  loading: false,
  saving: false,
  error: null,
  completionDays: [],
  weights: { ...DEFAULT_HEALTH_WEIGHTS },
  snapshots: {},
  lastCalculatedOn: null
})

let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving = false
let saveQueued = false

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function refreshSnapshots(
  projects: readonly TodoProject[],
  nodes: readonly TodoNode[],
  today: string
): void {
  state.snapshots = calculateWorkspaceHealth(
    projects,
    nodes,
    state.completionDays,
    today,
    state.weights
  )
  state.lastCalculatedOn = today
}

function scheduleSave(): void {
  if (!state.loaded) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void persist()
  }, 220)
}

async function persist(): Promise<void> {
  if (!state.loaded) return
  if (saving) {
    saveQueued = true
    return
  }

  saving = true
  state.saving = true
  try {
    const document: TodoHealthDocument = {
      seeded: true,
      completionDays: state.completionDays.map((day) => ({
        date: day.date,
        byProject: { ...day.byProject }
      })),
      weights: { ...state.weights },
      lastCalculatedOn: state.lastCalculatedOn
    }
    await saveTodoHealth(document)
    state.error = null
  } catch (error) {
    state.error = errorMessage(error)
  } finally {
    saving = false
    state.saving = false
    if (saveQueued) {
      saveQueued = false
      await persist()
    }
  }
}

export async function hydrateTodoHealth(
  projects: readonly TodoProject[],
  nodes: readonly TodoNode[]
): Promise<void> {
  if (state.loaded) return
  state.loading = true
  const today = localDateISO()

  try {
    const stored = await loadTodoHealth()
    const hadDocument = stored !== null
    const document = stored ?? {
      seeded: false,
      completionDays: [],
      weights: { ...DEFAULT_HEALTH_WEIGHTS },
      lastCalculatedOn: null
    }
    const beforePrune = document.completionDays.length
    state.completionDays = pruneCompletionDays(document.completionDays, today)
    state.weights = sanitizeHealthWeights(document.weights)
    state.lastCalculatedOn = document.lastCalculatedOn
    if (!document.seeded) {
      state.completionDays = seedCompletionDays(nodes)
    }
    const dateChanged = state.lastCalculatedOn !== today
    const seedsCurrentCompleteTasks = !hadDocument || !document.seeded
    refreshSnapshots(projects, nodes, today)
    state.loaded = true
    state.error = null

    if (
      seedsCurrentCompleteTasks ||
      dateChanged ||
      !hadDocument ||
      beforePrune !== state.completionDays.length
    ) {
      await persist()
    }
  } catch (error) {
    state.error = errorMessage(error)
    // A corrupt health document must not make the whole TODO module unusable.
    state.completionDays = pruneCompletionDays(seedCompletionDays(nodes), today)
    state.weights = sanitizeHealthWeights(undefined)
    refreshSnapshots(projects, nodes, today)
    state.loaded = true
  } finally {
    state.loading = false
  }
}

/**
 * Recalculate the in-memory snapshots after any TODO mutation. Snapshots are
 * derived data, so they are not written to the health document; completion
 * history itself is persisted by recordTodoCompletion / recordTodoReopen.
 */
export function notifyTodoHealthDataChanged(
  projects: readonly TodoProject[],
  nodes: readonly TodoNode[]
): void {
  if (!state.loaded) return
  const today = localDateISO()
  const previousDate = state.lastCalculatedOn
  refreshSnapshots(projects, nodes, today)
  if (previousDate !== today) scheduleSave()
}

export function recordTodoCompletion(projectId: string, date: string): void {
  if (!state.loaded) return
  state.completionDays = pruneCompletionDays(
    applyCompletionDelta(state.completionDays, projectId, date, 1),
    localDateISO()
  )
  scheduleSave()
}

export function recordTodoReopen(projectId: string, completedAt: string | null): void {
  if (!state.loaded) return
  const date = timestampDate(completedAt)
  if (!date) return
  state.completionDays = pruneCompletionDays(
    applyCompletionDelta(state.completionDays, projectId, date, -1),
    localDateISO()
  )
  scheduleSave()
}

export async function flushTodoHealth(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (!state.loaded) return
  await persist()
  while (saving) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  if (state.error) throw new Error(state.error)
}

export function resetTodoHealth(): void {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  saveQueued = false
  state.loaded = false
  state.loading = false
  state.saving = false
  state.error = null
  state.completionDays = []
  state.weights = { ...DEFAULT_HEALTH_WEIGHTS }
  state.snapshots = {}
  state.lastCalculatedOn = null
}

export function setTodoHealthWeights(
  weights: HealthWeights,
  projects: readonly TodoProject[],
  nodes: readonly TodoNode[]
): void {
  state.weights = sanitizeHealthWeights(weights)
  if (!state.loaded) return
  refreshSnapshots(projects, nodes, localDateISO())
  scheduleSave()
}

export function useTodoHealth(): TodoHealthState {
  return state
}

export function projectHealth(projectId: string): ProjectHealthSnapshot | null {
  return state.snapshots[projectId] ?? null
}
