import { randomUUID } from 'node:crypto'
import { BrowserWindow, clipboard, screen, shell } from 'electron'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { sanitizeExternalUrl } from '../../../shared/links'
import {
  MESSAGE_BOX_SHADOW_GUTTER,
  MessageBoxRequestError,
  messageBoxBounds,
  resolveMessageBoxRequest,
  type MessageBoxActionResult,
  type MessageBoxConfig,
  type MessageBoxRecord,
  type MessageBoxSummary
} from '../../../shared/message-box'
import { MessageBoxConfigStore } from './config-store'

export interface MessageBoxManagerOptions {
  userDataPath: string
  preloadPath: string
  rendererUrl: string | null
  isQuitting: () => boolean
}

interface ActiveBox {
  record: MessageBoxRecord
  window: BrowserWindow
  timer: ReturnType<typeof setTimeout> | null
  closing: boolean
  shown: boolean
  senderId: number
}

const RECENT_LIMIT = 30

/**
 * Owns the short-lived MessageBox BrowserWindows.
 *
 * Each request creates an independent frameless window, so a translation card
 * and an alarm can coexist. `tag` is the caller's logical request kind (e.g.
 * translate / alarm); `requestId` is the caller's own tracking id; the server
 * adds a stable `id`. `replace: true` replaces open boxes with the same tag.
 */
export class MessageBoxManager {
  private readonly store: MessageBoxConfigStore
  private readonly options: MessageBoxManagerOptions
  private readonly boxes = new Map<string, ActiveBox>()
  private readonly tagIndex = new Map<string, Set<string>>()
  private readonly recent: MessageBoxSummary[] = []

  constructor(options: MessageBoxManagerOptions) {
    this.options = options
    this.store = new MessageBoxConfigStore(options.userDataPath)
  }

  getConfig(): MessageBoxConfig {
    return this.store.get()
  }

  updateConfig(value: unknown): MessageBoxConfig {
    return this.store.update(value)
  }

  list(): MessageBoxSummary[] {
    return this.recent.map((entry) => ({ ...entry }))
  }

  findSummary(id: string): MessageBoxSummary | null {
    const entry = this.recent.find((item) => item.id === id)
    return entry ? { ...entry } : null
  }

  summaryOf(record: MessageBoxRecord): MessageBoxSummary {
    return {
      id: record.id,
      requestId: record.requestId,
      tag: record.tag,
      source: record.source,
      preset: record.preset,
      title: record.title,
      tone: record.tone,
      icon: record.icon,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      status: record.status,
      actionCount: record.actions.length
    }
  }

  async create(input: unknown): Promise<MessageBoxRecord> {
    const config = this.store.get()
    const request = resolveMessageBoxRequest(input, config)
    if (request.replace && request.tag) this.closeByTag(request.tag)
    const openCount = [...this.boxes.values()].filter((box) => !box.closing).length
    if (openCount >= config.maxBoxes) {
      throw new MessageBoxRequestError(
        429,
        'TOO_MANY_BOXES',
        `At most ${config.maxBoxes} message boxes can be open at once.`
      )
    }

    const id = randomUUID()
    const createdAt = new Date()
    const expiresAt =
      request.durationMs > 0
        ? new Date(createdAt.getTime() + request.durationMs).toISOString()
        : null
    const record: MessageBoxRecord = {
      id,
      requestId: request.requestId,
      tag: request.tag,
      source: request.source,
      preset: request.preset,
      title: request.title,
      tone: request.tone,
      icon: request.icon,
      titlebar: request.titlebar,
      closable: request.closable,
      durationMs: request.durationMs,
      focus: request.focus,
      mouse: request.mouse,
      level: request.level,
      position: request.position,
      appearance: request.appearance,
      sections: request.sections,
      actions: request.actions,
      createdAt: createdAt.toISOString(),
      expiresAt,
      status: 'open'
    }

    const display = this.resolveDisplay(request.position.display)
    const windowWidth = request.appearance.width + MESSAGE_BOX_SHADOW_GUTTER * 2
    const windowHeight = request.appearance.height + MESSAGE_BOX_SHADOW_GUTTER * 2
    const bounds = messageBoxBounds(
      display.workArea,
      { width: windowWidth, height: windowHeight },
      request.position
    )

    const window = new BrowserWindow({
      ...bounds,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      focusable: request.focus !== 'none',
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false
      }
    })
    const active: ActiveBox = {
      record,
      window,
      timer: null,
      closing: false,
      shown: false,
      senderId: window.webContents.id
    }
    this.boxes.set(id, active)
    this.indexTag(record.tag, id)
    this.remember(record)

    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true, request.level === 'screen-saver' ? 'screen-saver' : 'floating')
    window.setSkipTaskbar(true)
    if (request.mouse === 'pass-through') {
      window.setIgnoreMouseEvents(true, { forward: true })
    }
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (current && url !== current) event.preventDefault()
    })
    window.webContents.on('did-fail-load', () => this.closeBox(id))
    window.webContents.on('render-process-gone', () => this.closeBox(id))
    window.on('closed', () => this.handleClosed(id))

    if (request.durationMs > 0) {
      active.timer = setTimeout(() => this.closeBox(id), request.durationMs)
    }
    void window.loadURL(this.windowUrl(id)).catch(() => this.closeBox(id))
    return record
  }

  async test(profileId: string): Promise<MessageBoxSummary | null> {
    const config = this.store.get()
    const id = config.profiles[profileId] ? profileId : config.defaultProfile
    const profile = config.profiles[id] ?? config.profiles.default
    const record = await this.create({
      tag: 'message-box-test',
      source: 'settings',
      preset: id,
      title: 'Message box test',
      sections: [
        { label: 'PROFILE', text: profile?.name ?? id },
        {
          label: 'BODY',
          text: 'Live preview from the Message Box settings page.\nThis is a real Ditto message box.'
        }
      ],
      actions: [
        {
          id: 'copy',
          label: 'COPY SAMPLE',
          kind: 'copy',
          value: 'Ditto message box preview.',
          primary: true
        },
        { id: 'close', label: 'CLOSE', kind: 'dismiss' }
      ],
      replace: true
    })
    return this.summaryOf(record)
  }

  getForSender(id: string, senderId: number): MessageBoxRecord | null {
    const active = this.boxes.get(id)
    return active && active.senderId === senderId ? active.record : null
  }

  ready(id: string, senderId: number): boolean {
    const active = this.boxes.get(id)
    if (!active || active.senderId !== senderId || active.closing) return false
    if (active.shown) return true
    active.shown = true
    const window = active.window
    if (window.isDestroyed()) return false
    if (active.record.focus === 'show') {
      window.show()
      window.focus()
    } else {
      window.showInactive()
    }
    return true
  }

  async action(
    id: string,
    actionId: string,
    senderId: number
  ): Promise<MessageBoxActionResult> {
    const active = this.boxes.get(id)
    if (!active || active.senderId !== senderId) {
      return { ok: false, error: 'Unknown message box.' }
    }
    const action = active.record.actions.find((item) => item.id === actionId)
    if (!action) return { ok: false, error: 'Unknown action.' }
    if (action.kind === 'copy') {
      try {
        clipboard.writeText(action.value.slice(0, 1_000_000))
        return { ok: true }
      } catch {
        return { ok: false, error: 'Clipboard write failed.' }
      }
    }
    if (action.kind === 'dismiss') {
      this.closeBox(id)
      return { ok: true }
    }
    if (action.kind === 'open-url') {
      const url = sanitizeExternalUrl(action.value)
      if (!url) return { ok: false, error: 'Invalid URL.' }
      try {
        await shell.openExternal(url)
        return { ok: true }
      } catch {
        return { ok: false, error: 'Could not open the URL.' }
      }
    }
    return { ok: false, error: 'Unsupported action.' }
  }

  dismiss(id: string): boolean {
    const active = this.boxes.get(id)
    if (!active) return false
    this.closeBox(id)
    return true
  }

  dispose(): void {
    for (const active of [...this.boxes.values()]) {
      if (active.timer) clearTimeout(active.timer)
      if (!active.window.isDestroyed()) active.window.destroy()
    }
    this.boxes.clear()
    this.tagIndex.clear()
  }

  private closeBox(id: string): void {
    const active = this.boxes.get(id)
    if (!active || active.closing) return
    active.closing = true
    if (active.timer) {
      clearTimeout(active.timer)
      active.timer = null
    }
    active.record.status = 'closed'
    this.updateRecentStatus(id)
    const window = active.window
    if (window.isDestroyed()) {
      this.handleClosed(id)
      return
    }
    try {
      window.webContents.send(IPC_CHANNELS.messageBoxClosing, id)
    } catch {
      // The renderer may already be gone.
    }
    const animation = active.record.appearance.animation
    const delay = this.options.isQuitting()
      ? 0
      : animation.exit === 'none'
        ? 0
        : Math.min(animation.durationMs + 40, 600)
    setTimeout(() => {
      if (!window.isDestroyed()) window.destroy()
    }, delay)
  }

  private closeByTag(tag: string): void {
    const ids = this.tagIndex.get(tag)
    if (!ids) return
    for (const id of [...ids]) this.closeBox(id)
  }

  private indexTag(tag: string, id: string): void {
    const ids = this.tagIndex.get(tag) ?? new Set<string>()
    ids.add(id)
    this.tagIndex.set(tag, ids)
  }

  private handleClosed(id: string): void {
    const active = this.boxes.get(id)
    if (!active) return
    if (active.timer) clearTimeout(active.timer)
    this.boxes.delete(id)
    const ids = this.tagIndex.get(active.record.tag)
    if (ids) {
      ids.delete(id)
      if (ids.size === 0) this.tagIndex.delete(active.record.tag)
    }
    active.record.status = 'closed'
    this.updateRecentStatus(id)
  }

  private remember(record: MessageBoxRecord): void {
    this.recent.unshift(this.summaryOf(record))
    if (this.recent.length > RECENT_LIMIT) this.recent.length = RECENT_LIMIT
  }

  private updateRecentStatus(id: string): void {
    const entry = this.recent.find((item) => item.id === id)
    if (entry) entry.status = 'closed'
  }

  private windowUrl(id: string): string {
    const query = `box=${encodeURIComponent(id)}`
    const base = this.options.rendererUrl
    if (base) return `${base.replace(/\/$/, '')}/message-box.html?${query}`
    return `ditto://app/message-box.html?${query}`
  }

  private resolveDisplay(display: 'primary' | 'cursor' | number): Electron.Display {
    if (display === 'cursor') {
      return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    }
    if (display === 'primary') return screen.getPrimaryDisplay()
    const displays = screen
      .getAllDisplays()
      .slice()
      .sort((left, right) => left.bounds.x - right.bounds.x || left.bounds.y - right.bounds.y)
    const index = Math.max(0, Math.min(displays.length - 1, Math.round(display) - 1))
    return displays[index] ?? screen.getPrimaryDisplay()
  }
}
