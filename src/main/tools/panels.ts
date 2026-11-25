import { BrowserWindow, screen } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  PANEL_MIN_HEIGHT,
  PANEL_MIN_WIDTH,
  emptyPanelConfig,
  isPanelAction,
  isPanelId,
  preferredPanelSize,
  sanitizePanelBounds,
  sanitizePanelConfigDocument,
  type PanelActionMessage,
  type PanelBounds,
  type PanelConfigDocument,
  type PanelState
} from '../../shared/panels'

export interface PanelManagerOptions {
  userDataPath: string
  preloadPath: string
  /** electron-vite dev server URL, or null in a packaged build. */
  rendererUrl: string | null
  isQuitting: () => boolean
  /** Defaults place a new panel on the main window's display (QA display too). */
  getAnchorBounds?: () => { x: number; y: number; width: number; height: number } | null
}

/**
 * Owns independent panel BrowserWindows.
 *
 * A panel is a frameless top-level window (not a child of the main window), so
 * it keeps working while Ditto is hidden in the tray. The generic manager only
 * knows ids and bounds; the renderer entry resolves the actual PanelDefinition.
 */
export class PanelManager {
  private readonly filePath: string
  private config: PanelConfigDocument = emptyPanelConfig()
  private readonly windows = new Map<string, BrowserWindow>()
  private readonly pendingActions = new Map<string, PanelActionMessage[]>()
  private readonly pendingShow = new Set<string>()
  private readonly readyPanels = new Set<string>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly options: PanelManagerOptions) {
    this.filePath = join(options.userDataPath, 'panels.json')
  }

  load(): void {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      this.config = sanitizePanelConfigDocument(JSON.parse(raw))
    } catch {
      this.config = emptyPanelConfig()
      this.persistNow()
    }
  }

  getState(id: string): PanelState | null {
    if (!isPanelId(id)) return null
    const window = this.windows.get(id)
    const bounds =
      window && !window.isDestroyed()
        ? (sanitizePanelBounds(window.getBounds()) ?? this.defaultBounds(id))
        : (this.config.panels[id]?.bounds ?? this.defaultBounds(id))
    return {
      id,
      visible: Boolean(window && !window.isDestroyed() && window.isVisible()),
      alwaysOnTop: this.config.panels[id]?.alwaysOnTop ?? true,
      bounds
    }
  }

  show(id: string): PanelState | null {
    if (!isPanelId(id)) return null
    const window = this.ensureWindow(id)
    if (!window) return null
    if (window.isMinimized()) window.restore()
    if (window.webContents.isLoadingMainFrame()) {
      this.pendingShow.add(id)
    } else {
      this.reveal(window)
    }
    // Re-focus the content editor every time the panel is shown. The pin /
    // history / close buttons must not steal focus permanently.
    this.sendAction(id, 'focus')
    return this.getState(id)
  }

  toggle(id: string): PanelState | null {
    if (!isPanelId(id)) return null
    const window = this.windows.get(id)
    // A global shortcut may fire while the panel is visible but another app owns
    // focus; visibility (not focus) decides whether the next press closes it.
    if (window && !window.isDestroyed() && window.isVisible()) {
      this.hide(id)
      return this.getState(id)
    }
    return this.show(id)
  }

  hide(id: string): void {
    if (!isPanelId(id)) return
    this.pendingShow.delete(id)
    const window = this.windows.get(id)
    if (window && !window.isDestroyed()) {
      // Let the renderer finish its debounced save while the hidden window
      // keeps running (background throttling is disabled below).
      this.sendAction(id, 'flush')
      window.hide()
    }
  }

  setAlwaysOnTop(id: string, value: boolean): PanelState | null {
    if (!isPanelId(id)) return null
    const preferences = this.config.panels[id] ?? { alwaysOnTop: true }
    this.config.panels[id] = { ...preferences, alwaysOnTop: value }
    const window = this.windows.get(id)
    if (window && !window.isDestroyed()) window.setAlwaysOnTop(value, 'floating')
    this.schedulePersist()
    return this.getState(id)
  }

  /** Marks the renderer ready; actions queued before boot stay for takePending. */
  markReady(id: string): void {
    if (!isPanelId(id)) return
    this.readyPanels.add(id)
  }

  /** Drains actions that arrived before the panel renderer subscribed. */
  takePending(id: string): string[] {
    if (!isPanelId(id)) return []
    const queue = this.pendingActions.get(id) ?? []
    this.pendingActions.delete(id)
    return queue.filter((message) => message.panelId === id).map((message) => message.action)
  }

  /** Sends a main-process action to the panel renderer, queueing until ready. */
  sendAction(id: string, action: string): void {
    if (!isPanelId(id) || !isPanelAction(action)) return
    const window = this.windows.get(id)
    const message: PanelActionMessage = { panelId: id, action }
    if (
      !window ||
      window.isDestroyed() ||
      window.webContents.isLoadingMainFrame() ||
      !this.readyPanels.has(id)
    ) {
      const queue = this.pendingActions.get(id) ?? []
      queue.push(message)
      this.pendingActions.set(id, queue)
      return
    }
    window.webContents.send(IPC_CHANNELS.panelsAction, message)
  }

  hideAll(): void {
    for (const [id, window] of this.windows) {
      if (window.isDestroyed()) continue
      this.sendAction(id, 'flush')
      window.hide()
    }
  }

  dispose(): void {
    this.flushPersist()
    for (const window of this.windows.values()) {
      if (!window.isDestroyed()) window.destroy()
    }
    this.windows.clear()
    this.pendingActions.clear()
    this.pendingShow.clear()
  }

  private ensureWindow(id: string): BrowserWindow | null {
    if (!isPanelId(id)) return null
    const existing = this.windows.get(id)
    if (existing && !existing.isDestroyed()) return existing

    const preferences = this.config.panels[id]
    const bounds = this.clampBounds(preferences?.bounds ?? this.defaultBounds(id))
    const window = new BrowserWindow({
      ...bounds,
      minWidth: PANEL_MIN_WIDTH,
      minHeight: PANEL_MIN_HEIGHT,
      show: false,
      frame: false,
      resizable: true,
      hasShadow: true,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      autoHideMenuBar: true,
      backgroundColor: '#121316',
      webPreferences: {
        preload: this.options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        // Autosave must keep running while the panel is hidden.
        backgroundThrottling: false
      }
    })
    this.windows.set(id, window)
    window.setAlwaysOnTop(preferences?.alwaysOnTop ?? true, 'floating')
    window.setMenuBarVisibility(false)
    // Persist the initial bounds too: a panel that is only shown (never moved)
    // must still reopen at the same place next time.
    this.recordBounds(id, window)

    window.on('move', () => this.recordBounds(id, window))
    window.on('resize', () => this.recordBounds(id, window))
    window.on('close', (event) => {
      if (this.options.isQuitting()) return
      event.preventDefault()
      window.hide()
    })
    window.on('closed', () => {
      this.windows.delete(id)
      this.pendingActions.delete(id)
      this.pendingShow.delete(id)
      this.readyPanels.delete(id)
    })
    window.once('ready-to-show', () => {
      if (this.pendingShow.delete(id)) this.reveal(window)
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (current && url !== current) event.preventDefault()
    })

    const panelUrl = `panel.html?panel=${encodeURIComponent(id)}`
    const url = this.options.rendererUrl
      ? `${this.options.rendererUrl}/panel.html?panel=${encodeURIComponent(id)}`
      : `ditto://app/${panelUrl}`
    void window.loadURL(url)
    return window
  }

  private reveal(window: BrowserWindow): void {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }

  private recordBounds(id: string, window: BrowserWindow): void {
    if (window.isDestroyed()) return
    const bounds = sanitizePanelBounds(window.getBounds())
    if (!bounds) return
    const preferences = this.config.panels[id] ?? { alwaysOnTop: true }
    this.config.panels[id] = { ...preferences, bounds }
    this.schedulePersist()
  }

  private defaultBounds(id: string): PanelBounds {
    const anchor = this.options.getAnchorBounds?.()
    const display = anchor
      ? screen.getDisplayMatching(anchor)
      : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const area = display.workArea
    const preferred = preferredPanelSize(id)
    const width = Math.min(preferred.width, area.width)
    const height = Math.min(preferred.height, area.height)
    return {
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height
    }
  }

  /** Keeps a restored panel inside the display it would otherwise overlap. */
  private clampBounds(bounds: PanelBounds): PanelBounds {
    const area = screen.getDisplayMatching(bounds).workArea
    const width = Math.max(PANEL_MIN_WIDTH, Math.min(bounds.width, area.width))
    const height = Math.max(PANEL_MIN_HEIGHT, Math.min(bounds.height, area.height))
    const x = Math.min(Math.max(bounds.x, area.x), area.x + Math.max(0, area.width - width))
    const y = Math.min(Math.max(bounds.y, area.y), area.y + Math.max(0, area.height - height))
    return { x, y, width, height }
  }

  private schedulePersist(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.persistNow()
    }, 220)
  }

  private flushPersist(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.persistNow()
  }

  private persistNow(): void {
    try {
      mkdirSync(this.options.userDataPath, { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf8')
    } catch (error) {
      console.warn('[ditto] panel configuration could not be written', error)
    }
  }
}
