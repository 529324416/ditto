/**
 * Persisted desktop window state. This is application-global data, like theme
 * and appearance, and is stored in userData rather than in a Workspace.
 */
export interface WindowState {
  width: number
  height: number
  maximized: boolean
}

export const DEFAULT_WINDOW_WIDTH = 1440
export const DEFAULT_WINDOW_HEIGHT = 920
export const MIN_WINDOW_WIDTH = 1120
export const MIN_WINDOW_HEIGHT = 720
const MAX_WINDOW_WIDTH = 10000
const MAX_WINDOW_HEIGHT = 10000

export const DEFAULT_WINDOW_STATE: WindowState = {
  width: DEFAULT_WINDOW_WIDTH,
  height: DEFAULT_WINDOW_HEIGHT,
  maximized: false
}

function sanitizeDimension(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function sanitizeWindowState(input: unknown): WindowState {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  return {
    width: sanitizeDimension(
      raw.width,
      DEFAULT_WINDOW_STATE.width,
      MIN_WINDOW_WIDTH,
      MAX_WINDOW_WIDTH
    ),
    height: sanitizeDimension(
      raw.height,
      DEFAULT_WINDOW_STATE.height,
      MIN_WINDOW_HEIGHT,
      MAX_WINDOW_HEIGHT
    ),
    maximized: raw.maximized === true
  }
}
