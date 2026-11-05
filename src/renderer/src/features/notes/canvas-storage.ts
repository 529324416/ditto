/**
 * Machine-local canvas UI state: pan / zoom and collapsed subtrees per canvas
 * file, plus the canvas-only settings. None of this is written into the
 * `.canvas` file, so the file stays a clean Obsidian JSON Canvas document.
 */

import {
  clampCanvasScale,
  clampCanvasTension,
  CANVAS_TENSION_DEFAULT,
  type CanvasViewport
} from './canvas'

const VIEW_KEY_PREFIX = 'ditto:notes:canvas-view:'
const SETTINGS_KEY = 'ditto:notes:canvas-settings'
const MAX_COLLAPSED = 500

export interface CanvasViewState {
  viewport: CanvasViewport
  collapsed: string[]
}

export interface CanvasSettings {
  /** Bézier handle reach, 0.1–1. */
  tension: number
  /** Show the overview minimap in the corner. */
  minimap: boolean
  /** Snap card moves / resizes to the world grid. */
  snapGrid: boolean
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function viewKey(workspaceId: string | null, path: string): string {
  return `${VIEW_KEY_PREFIX}${workspaceId ?? 'local'}:${path}`
}

export function defaultCanvasView(): CanvasViewState {
  return { viewport: { x: 0, y: 0, scale: 1 }, collapsed: [] }
}

export function defaultCanvasSettings(): CanvasSettings {
  return { tension: CANVAS_TENSION_DEFAULT, minimap: true, snapGrid: false }
}

export function readCanvasSettings(): CanvasSettings {
  const store = storage()
  if (!store) return defaultCanvasSettings()
  try {
    const raw = store.getItem(SETTINGS_KEY)
    if (!raw) return defaultCanvasSettings()
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return defaultCanvasSettings()
    const value = parsed as { tension?: unknown; minimap?: unknown; snapGrid?: unknown }
    return {
      tension: clampCanvasTension(value.tension),
      minimap: typeof value.minimap === 'boolean' ? value.minimap : true,
      snapGrid: value.snapGrid === true
    }
  } catch {
    return defaultCanvasSettings()
  }
}

export function writeCanvasSettings(settings: CanvasSettings): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        tension: clampCanvasTension(settings.tension),
        minimap: settings.minimap !== false,
        snapGrid: settings.snapGrid === true
      })
    )
  } catch {
    // localStorage can be unavailable (private mode / quota); canvas keeps working.
  }
}

/** True once this canvas has a stored pan / zoom / collapse state. */
export function hasCanvasView(workspaceId: string | null, path: string): boolean {
  const store = storage()
  if (!store) return false
  try {
    return store.getItem(viewKey(workspaceId, path)) !== null
  } catch {
    return false
  }
}

export function readCanvasView(workspaceId: string | null, path: string): CanvasViewState {
  const store = storage()
  const fallback = defaultCanvasView()
  if (!store) return fallback
  try {
    const raw = store.getItem(viewKey(workspaceId, path))
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return fallback
    const value = parsed as {
      viewport?: { x?: unknown; y?: unknown; scale?: unknown }
      collapsed?: unknown
    }
    const number = (candidate: unknown, fallbackValue: number): number =>
      typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : fallbackValue
    const collapsed = Array.isArray(value.collapsed)
      ? value.collapsed
          .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 96)
          .slice(0, MAX_COLLAPSED)
      : []
    return {
      viewport: {
        x: number(value.viewport?.x, 0),
        y: number(value.viewport?.y, 0),
        // Documents saved before zoom existed have no scale; open them at 100%.
        scale: clampCanvasScale(value.viewport?.scale ?? 1)
      },
      collapsed
    }
  } catch {
    return fallback
  }
}

export function writeCanvasView(
  workspaceId: string | null,
  path: string,
  state: CanvasViewState
): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(
      viewKey(workspaceId, path),
      JSON.stringify({
        viewport: {
          x: Math.round(state.viewport.x),
          y: Math.round(state.viewport.y),
          scale: Math.round(clampCanvasScale(state.viewport.scale) * 1000) / 1000
        },
        collapsed: state.collapsed.slice(0, MAX_COLLAPSED)
      })
    )
  } catch {
    // Ignore quota / privacy-mode failures; the canvas still works in-session.
  }
}

/** Drop stored view state for a canvas that no longer exists. */
export function clearCanvasView(workspaceId: string | null, path: string): void {
  const store = storage()
  if (!store) return
  try {
    store.removeItem(viewKey(workspaceId, path))
  } catch {
    // Ignore.
  }
}
