import { BrowserWindow, screen } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  PANEL_IDS,
  PANEL_MIN_HEIGHT,
  PANEL_MIN_WIDTH,
  emptyPanelConfig,
  isPanelAction,
  isPanelId,
  isPanelTopmostLocked,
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
 * Windows 11 22H2 (build 22621) is the first release where Electron can request
 * the DWM acrylic backdrop. Older Windows keeps the transparent window without
 * the blur instead of receiving an unsupported material.
 */
function supportsAcrylicBackdrop(): boolean {
  if (process.platform !== 'win32') return false
  const build = Number(process.getSystemVersion().split('.')[2] ?? 0)
  return Number.isFinite(build) && build >= 22621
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
      alwaysOnTop: isPanelTopmostLocked(id) || (this.config.panels[id]?.alwaysOnTop ?? true),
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
      this.reveal(id, window)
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
    if (isPanelTopmostLocked(id)) {
      const window = this.windows.get(id)
      if (window && !window.isDestroyed()) this.applyAlwaysOnTop(id, window, true)
      return this.getState(id)
    }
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
    // Only the AI chat panel uses the glass surface. On Windows 11 22H2+ the
    // DWM acrylic material makes the page backing transparent by itself; adding
    // `transparent: true` would disable native rounded corners and window shadow.
    // Older Windows / other platforms fall back to a transparent window.
    const glass = id === PANEL_IDS.aiChat
    const acrylic = glass && supportsAcrylicBackdrop()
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
      backgroundColor: glass ? '#00000000' : '#121316',
      ...(glass && !acrylic ? { transparent: true } : {}),
      ...(acrylic ? { backgroundMaterial: 'acrylic' as const } : {}),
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
    this.applyAlwaysOnTop(id, window)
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
      if (this.pendingShow.delete(id)) this.reveal(id, window)
    })
    if (isPanelTopmostLocked(id)) {
      window.on('focus', () => this.applyAlwaysOnTop(id, window, true))
      window.on('blur', () => {
        // Focus can move to another app's topmost window or to the main Ditto
        // window. Re-assert the locked panel after the focus change settles,
        // but leave the order between two locked panels to whoever is focused.
        setTimeout(() => {
          if (window.isDestroyed() || !window.isVisible()) return
          const focused = BrowserWindow.getFocusedWindow()
          const focusedPanel = focused ? this.panelIdForWindow(focused) : null
          if (focusedPanel && isPanelTopmostLocked(focusedPanel)) return
          this.applyAlwaysOnTop(id, window, true)
        }, 0)
      })
    }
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

  private reveal(id: string, window: BrowserWindow): void {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    if (isPanelTopmostLocked(id)) this.applyAlwaysOnTop(id, window, true)
  }

  /**
   * Locked panels use the highest always-on-top band so another Ditto window
   * (Message Box, General Toolbar, a second panel) cannot cover them. Raising
   * only reorders the z-order; it must never activate the window.
   */
  private applyAlwaysOnTop(id: string, window: BrowserWindow, raise = false): void {
    if (window.isDestroyed()) return
    const locked = isPanelTopmostLocked(id)
    const alwaysOnTop = locked || (this.config.panels[id]?.alwaysOnTop ?? true)
    window.setAlwaysOnTop(alwaysOnTop, locked ? 'screen-saver' : 'floating')
    if (raise && alwaysOnTop) {
      try {
        window.moveTop()
      } catch {
        // The window may be closing, or the platform may lack moveTop.
      }
    }
  }

  private panelIdForWindow(window: BrowserWindow): string | null {
    for (const [id, candidate] of this.windows) {
      if (candidate === window) return id
    }
    return null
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
    // The appearance dialog opens beside the chat window it edits, so the live
    // preview is visible instead of being covered by a centered settings window.
    if (id === PANEL_IDS.aiChatSettings) {
      const chat = this.windows.get(PANEL_IDS.aiChat)
      if (chat && !chat.isDestroyed()) {
        const chatBounds = chat.getBounds()
        const display = screen.getDisplayMatching(chatBounds)
        const area = display.workArea
        const preferred = preferredPanelSize(id)
        const width = Math.min(preferred.width, area.width)
        const height = Math.min(preferred.height, area.height)
        const gap = 12
        const right = chatBounds.x + chatBounds.width + gap
        const left = chatBounds.x - width - gap
        const below = chatBounds.y + chatBounds.height + gap
        const above = chatBounds.y - height - gap
        // Prefer a side-by-side layout so the live glass preview is visible.
        // On a portrait display neither side fits, so fall back to below / above.
        const candidates: Array<{ x: number; y: number }> = [
          { x: right, y: chatBounds.y },
          { x: left, y: chatBounds.y },
          { x: chatBounds.x, y: below },
          { x: chatBounds.x, y: above }
        ]
        const fits = (candidate: { x: number; y: number }): boolean =>
          candidate.x >= area.x &&
          candidate.x + width <= area.x + area.width &&
          candidate.y >= area.y &&
          candidate.y + height <= area.y + area.height
        const chosen = candidates.find(fits) ?? candidates[0]
        return {
          x: Math.max(area.x, Math.min(chosen.x, area.x + area.width - width)),
          y: Math.max(area.y, Math.min(chosen.y, area.y + area.height - height)),
          width,
          height
        }
      }
    }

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
