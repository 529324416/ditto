import { reactive } from 'vue'
import { localDateISO, type TodoNode, type TodoProject } from '../model'
import {
  DEFAULT_HEALTH_WEIGHTS,
  applyCompletionDelta,
  calculateProjectHealthTrend,
  calculateWorkspaceHealth,
  pruneCompletionDays,
  pruneHealthDays,
  sanitizeHealthWeights,
  sanitizeTodoHealthDocument,
  seedCompletionDays,
  timestampDate,
  upsertHealthDay,
  type HealthWeights,
  type ProjectHealthSnapshot,
  type ProjectHealthTrend,
  type TodoCompletionDay,
  type TodoHealthDay,
  type TodoHealthDocument
} from './model'
import { loadTodoHealth, saveTodoHealth } from './repository'

export interface TodoHealthState {
  loaded: boolean
  loading: boolean
  saving: boolean
  error: string | null
  completionDays: TodoCompletionDay[]
  healthDays: TodoHealthDay[]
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
  healthDays: [],
  weights: { ...DEFAULT_HEALTH_WEIGHTS },
  snapshots: {},
  lastCalculatedOn: null
})

let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving = false
let saveQueued = false
let clock: ReturnType<typeof setInterval> | null = null
let lastProjects: readonly TodoProject[] = []
let lastNodes: readonly TodoNode[] = []

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Recomputes the in-memory snapshots and folds the current overall scores into
 * today's history entry. Returns true when the stored history changed.
 */
function refreshSnapshots(
  projects: readonly TodoProject[],
  nodes: readonly TodoNode[],
  today: string
): boolean {
  lastProjects = projects
  lastNodes = nodes
  state.snapshots = calculateWorkspaceHealth(
    projects,
    nodes,
    state.completionDays,
    today,
    state.weights
  )
  state.lastCalculatedOn = today

  const scores: Record<string, number> = {}
  for (const project of projects) {
    if (project.archivedAt) continue
    const overall = state.snapshots[project.id]?.overall
    if (typeof overall === 'number') scores[project.id] = overall
  }
  const nextDays = upsertHealthDay(pruneHealthDays(state.healthDays, today), today, scores)
  const changed = JSON.stringify(nextDays) !== JSON.stringify(state.healthDays)
  state.healthDays = nextDays
  return changed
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
      healthDays: state.healthDays.map((day) => ({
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
      healthDays: [],
      weights: { ...DEFAULT_HEALTH_WEIGHTS },
      lastCalculatedOn: null
    }
    const beforePrune = document.completionDays.length
    state.completionDays = pruneCompletionDays(document.completionDays, today)
    state.healthDays = pruneHealthDays(document.healthDays, today)
    state.weights = sanitizeHealthWeights(document.weights)
    state.lastCalculatedOn = document.lastCalculatedOn
    if (!document.seeded) {
      state.completionDays = seedCompletionDays(nodes)
    }
    const dateChanged = state.lastCalculatedOn !== today
    const seedsCurrentCompleteTasks = !hadDocument || !document.seeded
    const historyChanged = refreshSnapshots(projects, nodes, today)
    state.loaded = true
    state.error = null

    if (
      seedsCurrentCompleteTasks ||
      dateChanged ||
      !hadDocument ||
      historyChanged ||
      beforePrune !== state.completionDays.length
    ) {
      await persist()
    }
  } catch (error) {
    state.error = errorMessage(error)
    // A corrupt health document must not make the whole TODO module unusable.
    state.completionDays = pruneCompletionDays(seedCompletionDays(nodes), today)
    state.healthDays = []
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
  const historyChanged = refreshSnapshots(projects, nodes, today)
  if (previousDate !== today || historyChanged) scheduleSave()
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
  state.healthDays = []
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

/** Recency-weighted 7-day trend for one Project, or null with < 2 samples. */
export function projectHealthTrend(projectId: string): ProjectHealthTrend | null {
  return calculateProjectHealthTrend(state.healthDays, projectId, localDateISO())
}

/**
 * Keeps the daily history correct when the app stays open across midnight.
 * Recomputes only when the local date moved past the last calculation.
 */
export function startTodoHealthClock(): void {
  if (clock) return
  clock = setInterval(() => {
    if (!state.loaded) return
    const today = localDateISO()
    if (state.lastCalculatedOn === today) return
    const historyChanged = refreshSnapshots(lastProjects, lastNodes, today)
    if (historyChanged) scheduleSave()
  }, 60_000)
}
