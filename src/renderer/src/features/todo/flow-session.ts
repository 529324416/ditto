import type { FlowPoint } from './flow'

/** Per-Project FLOW viewport; a UI preference persisted in localStorage. */
const STORAGE_KEY = 'ditto:tasks:flow-viewports'
const PROJECT_KEY = 'ditto:tasks:flow-project'

let viewports: Map<string, FlowPoint> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

function isPoint(value: unknown): value is FlowPoint {
  return Boolean(
    value &&
      typeof value === 'object' &&
      Number.isFinite((value as FlowPoint).x) &&
      Number.isFinite((value as FlowPoint).y)
  )
}

function loadViewports(): Map<string, FlowPoint> {
  if (viewports) return viewports
  viewports = new Map()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return viewports
    const parsed = JSON.parse(raw) as Record<string, unknown>
    for (const [projectId, point] of Object.entries(parsed)) {
      if (!projectId || !isPoint(point)) continue
      viewports.set(projectId, { x: point.x, y: point.y })
    }
  } catch {
    // UI preference only; a malformed or unavailable store starts empty.
  }
  return viewports
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    try {
      const payload = Object.fromEntries(loadViewports())
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Browser previews may not persist; the current session still works.
    }
  }, 160)
}

/** Returns the last saved viewport, or `null` when this Project has never opened. */
export function getTodoFlowViewport(projectId: string): FlowPoint | null {
  const point = loadViewports().get(projectId)
  return point ? { ...point } : null
}

export function setTodoFlowViewport(projectId: string, point: FlowPoint): void {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return
  loadViewports().set(projectId, { x: point.x, y: point.y })
  scheduleSave()
}

/** Writes pending viewport changes before the window unloads. */
export function flushTodoFlowViewport(): void {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  saveTimer = null
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(loadViewports())))
  } catch {
    // UI preference only.
  }
}

/** The last Project browsed in FLOW, restored the next time FLOW opens. */
export function getTodoFlowProjectId(): string | null {
  try {
    const value = localStorage.getItem(PROJECT_KEY)
    return value && value.length > 0 ? value : null
  } catch {
    return null
  }
}

export function setTodoFlowProjectId(projectId: string | null): void {
  try {
    if (projectId) localStorage.setItem(PROJECT_KEY, projectId)
    else localStorage.removeItem(PROJECT_KEY)
  } catch {
    // UI preference only.
  }
}
