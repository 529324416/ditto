import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, screen, type BrowserWindow } from 'electron'
import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  sanitizeWindowState,
  type WindowState
} from '../shared/window-state'

let state: WindowState = sanitizeWindowState(null)
let stateFilePath = ''
let saveTimer: ReturnType<typeof setTimeout> | null = null

function persistNow(): void {
  if (!stateFilePath) return
  try {
    writeFileSync(stateFilePath, JSON.stringify(state, null, 2), 'utf8')
  } catch {
    // Window state is best-effort; a read-only profile must not break startup.
  }
}

function schedulePersist(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    persistNow()
  }, 220)
}

export function initWindowState(): WindowState {
  stateFilePath = join(app.getPath('userData'), 'window-state.json')
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    state = sanitizeWindowState(JSON.parse(readFileSync(stateFilePath, 'utf8')))
  } catch {
    state = sanitizeWindowState(null)
    persistNow()
  }
  return state
}

export function getWindowState(): WindowState {
  return state
}

/**
 * Restores the persisted size, clamped to the primary display so a workspace
 * moved from a larger monitor cannot open larger than the current screen.
 */
export function getInitialWindowSize(): { width: number; height: number } {
  const workArea = screen.getPrimaryDisplay().workAreaSize
  return {
    width: Math.max(MIN_WINDOW_WIDTH, Math.min(state.width, workArea.width)),
    height: Math.max(MIN_WINDOW_HEIGHT, Math.min(state.height, workArea.height))
  }
}

function record(window: BrowserWindow, maximized: boolean): void {
  if (window.isDestroyed()) return
  const bounds = window.getNormalBounds()
  state = sanitizeWindowState({
    width: bounds.width,
    height: bounds.height,
    maximized
  })
  schedulePersist()
}

export function trackWindowState(window: BrowserWindow): void {
  window.on('resize', () => {
    if (window.isMaximized() || window.isMinimized() || window.isFullScreen()) return
    record(window, false)
  })

  window.on('maximize', () => {
    record(window, true)
  })

  window.on('unmaximize', () => {
    // The restored bounds are only final after the platform finishes the
    // transition; read them on the next tick.
    setTimeout(() => record(window, false), 50)
  })

  window.on('close', () => {
    if (window.isMaximized()) record(window, true)
    else if (!window.isMinimized()) record(window, false)
    flushWindowState()
  })
}

export function flushWindowState(): void {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  persistNow()
}
