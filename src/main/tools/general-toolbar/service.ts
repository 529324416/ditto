import { BrowserWindow, clipboard, globalShortcut, screen, shell } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC_CHANNELS } from '../../../shared/ipc'
import {
  GENERAL_TOOLBAR_CONFIG_SCHEMA_VERSION,
  GENERAL_TOOLBAR_MAX_TEXT_LENGTH,
  defaultGeneralToolbarConfig,
  generalToolbarActionTitle,
  isGeneralToolbarActionId,
  sanitizeGeneralToolbarConfig,
  type GeneralToolbarActionResult,
  type GeneralToolbarAppSelection,
  type GeneralToolbarConfig,
  type GeneralToolbarExplainPayload,
  type GeneralToolbarPayload,
  type GeneralToolbarResultPayload,
  type GeneralToolbarSearchPayload,
  type GeneralToolbarState
} from '../../../shared/general-toolbar'
import type { TranslateOutcome } from '../../../shared/translate'

/**
 * Structural view of the `selection-hook` binding. The package ships prebuilt
 * N-API binaries; when one is missing the module logs and returns a class whose
 * `start()` fails, so every call here stays defensive.
 */
interface NativeSelection {
  text: string
  programName: string
  startTop: { x: number; y: number }
  startBottom: { x: number; y: number }
  endTop: { x: number; y: number }
  endBottom: { x: number; y: number }
  mousePosStart: { x: number; y: number }
  mousePosEnd: { x: number; y: number }
  method: number
  posLevel: number
}

interface NativePointEvent {
  x: number
  y: number
  button?: number
}

interface NativeKeyEvent {
  uniKey: string
}

interface SelectionHookLike {
  start(config?: { enableClipboard?: boolean; selectionPassiveMode?: boolean }): boolean
  stop(): boolean
  cleanup(): void
  isRunning(): boolean
  getCurrentSelection(): NativeSelection | null
  enableClipboard(): boolean
  disableClipboard(): boolean
  setGlobalFilterMode(mode: number, list?: string[]): boolean
  setSelectionPassiveMode(passive: boolean): boolean
  on(event: 'text-selection', listener: (data: NativeSelection) => void): unknown
  on(event: 'mouse-down', listener: (data: NativePointEvent) => void): unknown
  on(event: 'mouse-wheel', listener: (data: NativePointEvent) => void): unknown
  on(event: 'key-down', listener: (data: NativeKeyEvent) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
}

type SelectionHookConstructor = new () => SelectionHookLike

/**
 * `selection-hook` FilterMode.EXCLUDE_LIST. Kept as a literal so the toolbar
 * does not need the native module (or its types) at build time.
 */
const FILTER_EXCLUDE_LIST = 2

const WINDOW_GAP = 8
const WINDOW_MIN_WIDTH = 160
const WINDOW_MIN_HEIGHT = 40
const WINDOW_MAX_WIDTH = 720
const WINDOW_MAX_HEIGHT = 720
const DEFAULT_WINDOW_SIZE = { width: 240, height: 48 }
const EXPLAIN_WINDOW_SIZE = { width: 460, height: 560 }
const SEARCH_WINDOW_SIZE = { width: 600, height: 720 }
const DOUBLE_CLICK_WINDOW_MS = 500
const DOUBLE_CLICK_DISTANCE = 6
const IN_APP_SELECTION_TTL_MS = 15000

const NATIVE_METHOD_LABELS: Record<number, string> = {
  1: 'uia',
  3: 'accessibility',
  11: 'axapi',
  21: 'atspi',
  22: 'primary',
  99: 'clipboard'
}

interface Anchor {
  /** Bottom-right of the last selection rect, in DIP. */
  x: number
  y: number
  /** Top of the first selection rect, in DIP; used when the bar opens above. */
  top: number
}

interface AppSelectionSnapshot extends Anchor {
  text: string
  gesture: 'click' | 'double'
  window: BrowserWindow | null
  at: number
}

export interface GeneralToolbarServiceOptions {
  userDataPath: string
  preloadPath: string
  /** electron-vite dev server URL, or null in a packaged build. */
  rendererUrl: string | null
  isQuitting: () => boolean
  /** QA runs must not take over machine-wide accelerators. */
  globalShortcutsDisabled: boolean
  /**
   * Program names that belong to Ditto itself. Dev builds run inside
   * `electron.exe`, so the native path must skip those too or every Ditto
   * selection would be handled twice (DOM + UIA).
   */
  ownProgramNames?: string[]
  /** Translate tool; absent when the tool layer is not wired (tests). */
  translate?: TranslateRunner | null
  /** Search page builder (Web Search engine + locale); absent disables search. */
  searchPage?: ((query: string) => { url: string; engine: string } | null) | null
  /** Applies the Web Search proxy to the shared search session. */
  prepareSearchSession?: (() => Promise<void>) | null
}

/** Narrow view of TranslateService so the toolbar does not import main code. */
export interface TranslateRunner {
  isConfigured(): boolean
  translate(text: string): Promise<TranslateOutcome>
}

function loadSelectionHook(): SelectionHookConstructor | null {
  try {
    // `require` keeps a missing / incompatible prebuilt binary from crashing the
    // main process: the toolbar simply reports itself as unavailable.
    const loaded = require('selection-hook') as
      | SelectionHookConstructor
      | { default?: SelectionHookConstructor }
    const candidate =
      typeof loaded === 'function' ? loaded : (loaded as { default?: SelectionHookConstructor }).default
    return typeof candidate === 'function' ? candidate : null
  } catch (error) {
    console.warn('[ditto] general toolbar: selection hook unavailable', error)
    return null
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Owns the General Toolbar: the native selection hook (system-wide), the
 * in-app selection bridge, the non-activating popup window and the action
 * dispatch. Actions other than COPY are placeholders; the dispatch contract is
 * the extension point for real providers.
 */
export class GeneralToolbarService {
  private readonly filePath: string
  private config: GeneralToolbarConfig
  private hook: SelectionHookLike | null = null
  private hookConstructor: SelectionHookConstructor | null = null
  private hookLoaded = false
  private available = false
  private running = false
  private error: string | null = null
  private window: BrowserWindow | null = null
  private payload: GeneralToolbarPayload | null = null
  private pendingPayload: GeneralToolbarPayload | null = null
  private anchor: Anchor | null = null
  private size = { ...DEFAULT_WINDOW_SIZE }
  private sequence = 0
  private resultWindow: BrowserWindow | null = null
  private resultPayload: GeneralToolbarResultPayload | null = null
  private resultPending: GeneralToolbarResultPayload | null = null
  private resultAnchor: Anchor | null = null
  private resultSize = { width: 380, height: 220 }
  private resultSequence = 0
  /** The window is created hidden and shown once its content is measured. */
  private resultPendingShow = false
  private resultRevealTimer: ReturnType<typeof setTimeout> | null = null
  private explainWindow: BrowserWindow | null = null
  private explainPayload: GeneralToolbarExplainPayload | null = null
  private explainPending: GeneralToolbarExplainPayload | null = null
  private explainAnchor: Anchor | null = null
  private explainSequence = 0
  private explainPendingShow = false
  private searchWindow: BrowserWindow | null = null
  private searchPayload: GeneralToolbarSearchPayload | null = null
  private searchPending: GeneralToolbarSearchPayload | null = null
  private searchAnchor: Anchor | null = null
  private searchSequence = 0
  private searchPendingShow = false
  private hotkeyAccelerator: string | null = null
  private hotkeyActive = false
  private lastDown: { time: number; x: number; y: number } | null = null
  private doubleClickArmed = false
  private lastAppSelection: AppSelectionSnapshot | null = null

  constructor(private readonly options: GeneralToolbarServiceOptions) {
    this.filePath = join(options.userDataPath, 'general-toolbar.json')
    this.config = defaultGeneralToolbarConfig()
  }

  load(): void {
    let migrated = false
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as unknown
      migrated =
        typeof parsed === 'object' &&
        parsed !== null &&
        (parsed as { schemaVersion?: unknown }).schemaVersion !==
          GENERAL_TOOLBAR_CONFIG_SCHEMA_VERSION
      this.config = sanitizeGeneralToolbarConfig(parsed)
    } catch {
      this.config = defaultGeneralToolbarConfig()
    }
    if (migrated) this.persist()
  }

  /** Applies the current configuration: hook lifecycle, shortcut and window. */
  apply(): GeneralToolbarState {
    if (!this.config.enabled) {
      this.stopHook()
      this.syncHotkey()
      this.destroyWindow()
      this.destroyResult()
      this.destroyExplain()
      this.destroySearch()
      this.error = null
      return this.getState()
    }
    this.ensureWindow()
    this.startHook()
    this.syncHotkey()
    return this.getState()
  }

  getState(): GeneralToolbarState {
    return {
      config: {
        ...this.config,
        excludedPrograms: [...this.config.excludedPrograms],
        appearance: { ...this.config.appearance }
      },
      available: this.available,
      running: this.running,
      hotkeyActive: this.hotkeyActive,
      resultVisible: Boolean(
        this.resultWindow && !this.resultWindow.isDestroyed() && this.resultWindow.isVisible()
      ),
      error: this.error
    }
  }

  updateConfig(patch: unknown): GeneralToolbarState {
    const next = sanitizeGeneralToolbarConfig({ ...this.config, ...(patch as object) })
    const triggerChanged = next.trigger !== this.config.trigger
    this.config = next
    this.persist()
    if (triggerChanged && this.running) {
      this.stopHook()
      this.apply()
      return this.getState()
    }
    return this.apply()
  }

  /** Payload for the toolbar renderer booting or reloading. */
  currentPayload(): GeneralToolbarPayload | null {
    return this.payload
  }

  /** Called after the renderer measured itself; keeps the bar anchored. */
  resize(size: { width?: unknown; height?: unknown }): void {
    const width = typeof size?.width === 'number' && Number.isFinite(size.width) ? size.width : 0
    const height = typeof size?.height === 'number' && Number.isFinite(size.height) ? size.height : 0
    if (!width || !height) return
    this.size = {
      width: Math.round(clamp(width, WINDOW_MIN_WIDTH, WINDOW_MAX_WIDTH)),
      height: Math.round(clamp(height, WINDOW_MIN_HEIGHT, WINDOW_MAX_HEIGHT))
    }
    this.applyBounds()
  }

  /** Shows the toolbar for a selection made inside a Ditto window. */
  handleAppSelection(window: BrowserWindow | null, raw: unknown): void {
    if (!this.config.enabled || !this.config.inAppEnabled) return
    if (!raw) {
      if (this.payload?.source === 'app') this.hide()
      return
    }
    const selection = raw as Partial<GeneralToolbarAppSelection>
    const text = typeof selection.text === 'string' ? selection.text.trim() : ''
    const rect = selection.rect
    if (
      !text ||
      !rect ||
      !Number.isFinite(rect.left) ||
      !Number.isFinite(rect.top) ||
      !Number.isFinite(rect.right) ||
      !Number.isFinite(rect.bottom)
    ) {
      if (this.payload?.source === 'app') this.hide()
      return
    }
    const bounds = window && !window.isDestroyed() ? window.getContentBounds() : null
    if (!bounds) return
    const anchor: Anchor = {
      x: bounds.x + rect.right,
      y: bounds.y + rect.bottom,
      top: bounds.y + rect.top
    }
    const gesture = selection.gesture === 'double' ? 'double' : 'click'
    this.lastAppSelection = { ...anchor, text, gesture, window, at: Date.now() }
    if (this.config.trigger === 'hotkey') return
    if (this.config.trigger === 'double-click' && gesture !== 'double') return
    this.show({ text, source: 'app', programName: 'Ditto', method: 'dom' }, anchor)
  }

  /** Shows the toolbar at the cursor with sample text (settings preview). */
  preview(): boolean {
    if (!this.config.enabled) return false
    const point = screen.getCursorScreenPoint()
    this.show(
      {
        text: 'Ditto General Toolbar — 划词工具栏预览 / selection preview',
        source: 'system',
        programName: 'Ditto Preview',
        method: 'preview'
      },
      { x: point.x, y: point.y, top: point.y }
    )
    return true
  }

  hide(): void {
    this.payload = null
    this.pendingPayload = null
    this.anchor = null
    const window = this.window
    if (!window || window.isDestroyed() || !window.isVisible()) return
    // A hidden window can stay the foreground window on Windows; drop focus so
    // the OS activates a visible window and later clicks are not swallowed.
    if (window.isFocused()) window.blur()
    window.hide()
  }

  invoke(actionId: unknown): GeneralToolbarActionResult {
    if (!isGeneralToolbarActionId(actionId)) {
      return { kind: 'error', message: '未知动作。' }
    }
    const payload = this.payload
    if (!payload) {
      return { kind: 'error', message: '当前没有选中的文本。' }
    }
    if (actionId === 'copy') {
      clipboard.writeText(payload.text)
      return { kind: 'copied', message: null }
    }
    if (actionId === 'translate') {
      this.runTranslate(payload.text)
      return { kind: 'result', message: null }
    }
    if (actionId === 'explain') {
      this.openExplain(payload.text)
      return { kind: 'explain', message: null }
    }
    if (actionId === 'search') {
      this.openSearch(payload.text)
      return { kind: 'search', message: null }
    }
    this.openResult(payload.text, actionId)
    return { kind: 'result', message: null }
  }

  /** Payload for the result window after a reload. */
  currentResult(): GeneralToolbarResultPayload | null {
    return this.resultPayload
  }

  /** Re-runs the action behind the current result (translate has a retry). */
  retry(): GeneralToolbarActionResult {
    const current = this.resultPayload
    if (!current) return { kind: 'error', message: '没有可重试的结果。' }
    if (current.actionId === 'translate') {
      this.runTranslate(current.source)
      return { kind: 'result', message: null }
    }
    return { kind: 'error', message: '这个结果不能重试。' }
  }

  private runTranslate(source: string): void {
    const runner = this.options.translate ?? null
    const configured = runner?.isConfigured() ?? false
    this.openResult(source, 'translate', {
      body: configured
        ? '正在翻译…'
        : '尚未配置百度翻译 APPID / 密钥。请到 设置 → 翻译 填写。',
      status: configured ? 'pending' : 'error'
    })
    if (!runner || !configured) return
    const requestId = this.resultPayload?.id ?? -1
    void runner
      .translate(source)
      .then((outcome) => {
        this.completeResult(
          requestId,
          outcome.ok ? outcome.translation : outcome.error,
          outcome.ok ? 'ok' : 'error'
        )
      })
      .catch((error: unknown) => {
        this.completeResult(
          requestId,
          error instanceof Error ? error.message : '翻译失败。',
          'error'
        )
      })
  }

  /** The result window reports its content size; the top-left stays put. */
  resizeResult(size: { width?: unknown; height?: unknown }): void {
    const width = typeof size?.width === 'number' && Number.isFinite(size.width) ? size.width : 0
    const height = typeof size?.height === 'number' && Number.isFinite(size.height) ? size.height : 0
    if (!width || !height) return
    const window = this.resultWindow
    this.resultSize = {
      width: Math.round(clamp(width, 240, WINDOW_MAX_WIDTH)),
      height: Math.round(clamp(height, 80, WINDOW_MAX_HEIGHT))
    }
    if (!window || window.isDestroyed()) return
    // Still hidden: lay it out at the real size and show it, so nothing flashes
    // at the placeholder size.
    if (this.resultPendingShow) {
      this.placeResult()
      this.revealResult(window)
      return
    }
    const bounds = window.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    window.setBounds({
      x: clamp(bounds.x, area.x, Math.max(area.x, area.x + area.width - this.resultSize.width)),
      y: clamp(bounds.y, area.y, Math.max(area.y, area.y + area.height - this.resultSize.height)),
      width: this.resultSize.width,
      height: this.resultSize.height
    })
  }

  /**
   * Hides the pinned result window. Only the close button (or disabling the
   * tool) calls this; toolbar dismissal never does. The window is kept alive so
   * reopening never depends on creating + first-painting a transparent window
   * again — that recreate path is what used to make the second open invisible.
   */
  closeResult(): void {
    this.resultPayload = null
    this.resultPending = null
    this.resultAnchor = null
    this.resultPendingShow = false
    if (this.resultRevealTimer) {
      clearTimeout(this.resultRevealTimer)
      this.resultRevealTimer = null
    }
    const window = this.resultWindow
    if (!window || window.isDestroyed()) return
    // Windows keeps a hidden window as the foreground window. A hidden
    // foreground swallows the mouse-down of the next click on the
    // non-activatable toolbar (only the mouse-up arrives), so drop focus first
    // and let the OS activate the next visible window.
    if (window.isFocused()) window.blur()
    window.hide()
  }

  private destroyResult(): void {
    this.closeResult()
    if (this.resultWindow && !this.resultWindow.isDestroyed()) this.resultWindow.destroy()
    this.resultWindow = null
  }

  /** Payload for the explain chat window after a reload. */
  currentExplain(): GeneralToolbarExplainPayload | null {
    return this.explainPayload
  }

  /** Hides the explain chat window; only its own close button / disable does. */
  closeExplain(): void {
    this.explainPayload = null
    this.explainPending = null
    this.explainAnchor = null
    this.explainPendingShow = false
    const window = this.explainWindow
    if (!window || window.isDestroyed()) return
    if (window.isFocused()) window.blur()
    window.hide()
  }

  private destroyExplain(): void {
    this.closeExplain()
    if (this.explainWindow && !this.explainWindow.isDestroyed()) this.explainWindow.destroy()
    this.explainWindow = null
  }

  private openExplain(text: string): void {
    const source = text.trim()
    if (!source) return
    this.explainSequence += 1
    this.explainPayload = { id: this.explainSequence, text: source }
    const window = this.ensureExplainWindow()
    if (!window) return
    if (!window.isVisible()) {
      this.explainAnchor = this.anchor ? { ...this.anchor } : this.anchorFromCursor()
      this.placeExplain()
      this.explainPendingShow = true
    }
    this.sendExplain(window)
    if (!window.webContents.isLoadingMainFrame() && this.explainPendingShow) {
      this.explainPendingShow = false
      window.showInactive()
      this.raiseResult(window)
    } else if (window.isVisible()) {
      this.raiseResult(window)
    }
  }

  private ensureExplainWindow(): BrowserWindow | null {
    if (this.explainWindow && !this.explainWindow.isDestroyed()) return this.explainWindow
    const window = new BrowserWindow({
      width: EXPLAIN_WINDOW_SIZE.width,
      height: EXPLAIN_WINDOW_SIZE.height,
      minWidth: 360,
      minHeight: 360,
      show: false,
      frame: false,
      transparent: true,
      resizable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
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
    this.explainWindow = window
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true, 'screen-saver')
    window.on('blur', () => {
      if (!window.isDestroyed() && window.isVisible()) this.raiseResult(window)
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (current && url !== current) event.preventDefault()
    })
    window.webContents.on('did-fail-load', (_event, code, description) => {
      console.warn(`[ditto] general toolbar explain failed to load: ${code} ${description}`)
    })
    window.webContents.on('did-finish-load', () => {
      if (this.explainPending) {
        const payload = this.explainPending
        this.explainPending = null
        window.webContents.send(IPC_CHANNELS.generalToolbarExplain, payload)
      }
      if (this.explainPendingShow) {
        this.explainPendingShow = false
        window.showInactive()
        this.raiseResult(window)
      }
    })
    window.on('closed', () => {
      if (this.explainWindow === window) this.explainWindow = null
    })
    const url = this.options.rendererUrl
      ? `${this.options.rendererUrl}/explain.html`
      : 'ditto://app/explain.html'
    void window.loadURL(url).catch((error: unknown) => {
      console.warn('[ditto] general toolbar explain window failed to load', error)
    })
    return window
  }

  private sendExplain(window: BrowserWindow): void {
    if (!this.explainPayload) return
    if (window.webContents.isLoadingMainFrame()) {
      this.explainPending = this.explainPayload
      return
    }
    window.webContents.send(IPC_CHANNELS.generalToolbarExplain, this.explainPayload)
  }

  private placeExplain(): void {
    if (!this.explainWindow || this.explainWindow.isDestroyed()) return
    const anchor = this.explainAnchor ?? this.anchorFromCursor()
    const display = screen.getDisplayNearestPoint({
      x: Math.round(anchor.x),
      y: Math.round(anchor.y)
    })
    const area = display.workArea
    const width = Math.min(EXPLAIN_WINDOW_SIZE.width, area.width)
    const height = Math.min(EXPLAIN_WINDOW_SIZE.height, area.height)
    let x = Math.round(anchor.x - width / 2)
    let y = Math.round(anchor.y + WINDOW_GAP + 4)
    if (y + height > area.y + area.height) {
      y = Math.round(anchor.top - height - WINDOW_GAP)
    }
    this.explainWindow.setBounds({
      x: clamp(x, area.x, Math.max(area.x, area.x + area.width - width)),
      y: clamp(y, area.y, Math.max(area.y, area.y + area.height - height)),
      width,
      height
    })
  }

  /** Payload for the search window after a reload. */
  currentSearch(): GeneralToolbarSearchPayload | null {
    return this.searchPayload
  }

  /** Hides the browser-backed search window. */
  closeSearch(): void {
    this.searchPayload = null
    this.searchPending = null
    this.searchAnchor = null
    this.searchPendingShow = false
    const window = this.searchWindow
    if (!window || window.isDestroyed()) return
    if (window.isFocused()) window.blur()
    window.hide()
  }

  private destroySearch(): void {
    this.closeSearch()
    if (this.searchWindow && !this.searchWindow.isDestroyed()) this.searchWindow.destroy()
    this.searchWindow = null
  }

  private openSearch(text: string): void {
    const query = text.trim()
    if (!query) return
    void this.launchSearch(query)
  }

  private async launchSearch(query: string): Promise<void> {
    // The search window shares `persist:ditto-search` with the Web Search tool;
    // apply its proxy first so a manual proxy actually covers this navigation.
    try {
      await this.options.prepareSearchSession?.()
    } catch (error) {
      console.warn('[ditto] general toolbar search proxy could not be applied', error)
    }
    const page = this.options.searchPage?.(query) ?? null
    if (!page) return
    this.searchSequence += 1
    this.searchPayload = {
      id: this.searchSequence,
      query,
      url: page.url,
      engine: page.engine
    }
    const window = this.ensureSearchWindow()
    if (!window) return
    if (!window.isVisible()) {
      this.searchAnchor = this.anchor ? { ...this.anchor } : this.anchorFromCursor()
      this.placeSearch()
      this.searchPendingShow = true
    }
    this.sendSearch(window)
    if (!window.webContents.isLoadingMainFrame() && this.searchPendingShow) {
      this.searchPendingShow = false
      window.showInactive()
      this.raiseResult(window)
    } else if (window.isVisible()) {
      this.raiseResult(window)
    }
  }

  private ensureSearchWindow(): BrowserWindow | null {
    if (this.searchWindow && !this.searchWindow.isDestroyed()) return this.searchWindow
    const window = new BrowserWindow({
      width: SEARCH_WINDOW_SIZE.width,
      height: SEARCH_WINDOW_SIZE.height,
      minWidth: 420,
      minHeight: 380,
      show: false,
      frame: false,
      transparent: true,
      resizable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false,
        // The result page runs in a <webview> guest; the shell itself stays local.
        webviewTag: true
      }
    })
    this.searchWindow = window
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true, 'screen-saver')
    window.on('blur', () => {
      if (!window.isDestroyed() && window.isVisible()) this.raiseResult(window)
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (current && url !== current) event.preventDefault()
    })
    // The guest is remote content: no preload, no Node, http(s) only, and any
    // `target=_blank` link goes to the OS browser instead of a new window.
    window.webContents.on(
      'will-attach-webview',
      (event, webPreferences, params) => {
        delete webPreferences.preload
        webPreferences.nodeIntegration = false
        webPreferences.contextIsolation = true
        webPreferences.sandbox = true
        if (!/^https?:\/\//i.test(params.src)) event.preventDefault()
      }
    )
    window.webContents.on('did-attach-webview', (_event, contents) => {
      contents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
        return { action: 'deny' }
      })
    })
    window.webContents.on('did-fail-load', (_event, code, description) => {
      console.warn(`[ditto] general toolbar search failed to load: ${code} ${description}`)
    })
    window.webContents.on('did-finish-load', () => {
      if (this.searchPending) {
        const payload = this.searchPending
        this.searchPending = null
        window.webContents.send(IPC_CHANNELS.generalToolbarSearch, payload)
      }
      if (this.searchPendingShow) {
        this.searchPendingShow = false
        window.showInactive()
        this.raiseResult(window)
      }
    })
    window.on('closed', () => {
      if (this.searchWindow === window) this.searchWindow = null
    })
    const url = this.options.rendererUrl
      ? `${this.options.rendererUrl}/search.html`
      : 'ditto://app/search.html'
    void window.loadURL(url).catch((error: unknown) => {
      console.warn('[ditto] general toolbar search window failed to load', error)
    })
    return window
  }

  private sendSearch(window: BrowserWindow): void {
    if (!this.searchPayload) return
    if (window.webContents.isLoadingMainFrame()) {
      this.searchPending = this.searchPayload
      return
    }
    window.webContents.send(IPC_CHANNELS.generalToolbarSearch, this.searchPayload)
  }

  private placeSearch(): void {
    if (!this.searchWindow || this.searchWindow.isDestroyed()) return
    const anchor = this.searchAnchor ?? this.anchorFromCursor()
    const display = screen.getDisplayNearestPoint({
      x: Math.round(anchor.x),
      y: Math.round(anchor.y)
    })
    const area = display.workArea
    const width = Math.min(SEARCH_WINDOW_SIZE.width, area.width)
    const height = Math.min(SEARCH_WINDOW_SIZE.height, area.height)
    let x = Math.round(anchor.x - width / 2)
    let y = Math.round(anchor.y + WINDOW_GAP + 4)
    if (y + height > area.y + area.height) {
      y = Math.round(anchor.top - height - WINDOW_GAP)
    }
    this.searchWindow.setBounds({
      x: clamp(x, area.x, Math.max(area.x, area.x + area.width - width)),
      y: clamp(y, area.y, Math.max(area.y, area.y + area.height - height)),
      width,
      height
    })
  }

  dispose(): void {
    this.persist()
    this.stopHook()
    this.syncHotkey()
    this.destroyWindow()
    this.destroyResult()
    this.destroyExplain()
    this.destroySearch()
  }

  private persist(): void {
    try {
      mkdirSync(this.options.userDataPath, { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf8')
    } catch (error) {
      console.warn('[ditto] general toolbar configuration could not be written', error)
    }
  }

  private startHook(): void {
    if (this.running) return
    if (!this.hookLoaded) {
      this.hookLoaded = true
      this.hookConstructor = loadSelectionHook()
    }
    if (!this.hookConstructor) {
      this.available = false
      this.running = false
      this.error = 'selection-hook is not available on this platform.'
      return
    }
    this.available = true
    try {
      if (!this.hook) {
        this.hook = new this.hookConstructor()
        this.attachHookEvents(this.hook)
      }
      this.hook.setSelectionPassiveMode(this.config.trigger === 'hotkey')
      this.applyFilters()
      this.applyClipboardSetting()
      const started = this.hook.start({
        enableClipboard: this.config.clipboardFallback,
        selectionPassiveMode: this.config.trigger === 'hotkey'
      })
      if (!started) {
        this.running = false
        this.error = 'selection-hook could not start monitoring.'
        return
      }
      this.running = true
      this.error = null
    } catch (error) {
      this.running = false
      this.error = error instanceof Error ? error.message : 'selection-hook failed to start.'
    }
  }

  private stopHook(): void {
    if (!this.hook) return
    try {
      this.hook.stop()
    } catch {
      /* stopping an already stopped hook is not an error */
    }
    this.running = false
  }

  private attachHookEvents(hook: SelectionHookLike): void {
    hook.on('text-selection', (data) => this.handleNativeSelection(data))
    hook.on('mouse-down', (data) => this.handleMouseDown(data))
    hook.on('mouse-wheel', () => {
      if (this.isVisible()) this.hide()
    })
    hook.on('key-down', (data) => {
      if (data?.uniKey === 'Escape' && this.isVisible()) this.hide()
    })
    hook.on('error', (error) => {
      this.error = error?.message ?? 'selection-hook error'
      console.warn('[ditto] general toolbar hook error', error)
    })
  }

  private handleNativeSelection(data: NativeSelection): void {
    if (!this.config.enabled || !this.running) return
    const text = typeof data?.text === 'string' ? data.text.trim() : ''
    if (!text) return
    if (this.isOwnProgram(data.programName)) {
      // Ditto's renderers report their own DOM selection; the UIA path would
      // show the same popup twice.
      this.doubleClickArmed = false
      return
    }
    if (this.config.excludedPrograms.some((name) => name.toLowerCase() === data.programName?.toLowerCase())) {
      this.doubleClickArmed = false
      return
    }
    const armed = this.doubleClickArmed
    this.doubleClickArmed = false
    if (this.config.trigger === 'double-click' && !armed) return
    if (this.config.trigger === 'hotkey') return
    this.show(
      { text, source: 'system', programName: data.programName ?? '', method: nativeMethodLabel(data.method) },
      this.anchorFromNative(data)
    )
  }

  private isOwnProgram(programName: string): boolean {
    const name = (programName ?? '').trim().toLowerCase()
    if (!name) return false
    const own = this.options.ownProgramNames ?? ['ditto']
    return own.some((entry) => {
      const key = entry.toLowerCase()
      return name === key || name.startsWith(`${key}.`)
    })
  }

  private handleMouseDown(data: NativePointEvent): void {
    if (this.isVisible() && !this.isPointInsideToolbar(data.x, data.y)) this.hide()
    const now = Date.now()
    const previous = this.lastDown
    this.doubleClickArmed = Boolean(
      previous &&
        now - previous.time <= DOUBLE_CLICK_WINDOW_MS &&
        Math.abs(previous.x - data.x) <= DOUBLE_CLICK_DISTANCE &&
        Math.abs(previous.y - data.y) <= DOUBLE_CLICK_DISTANCE
    )
    this.lastDown = { time: now, x: data.x, y: data.y }
  }

  private handleHotkey(): void {
    if (!this.config.enabled) return
    const recent = this.lastAppSelection
    if (
      recent &&
      Date.now() - recent.at <= IN_APP_SELECTION_TTL_MS &&
      recent.window &&
      !recent.window.isDestroyed() &&
      recent.window.isFocused()
    ) {
      this.show(
        { text: recent.text, source: 'app', programName: 'Ditto', method: 'dom' },
        { x: recent.x, y: recent.y, top: recent.top }
      )
      return
    }
    try {
      const current = this.hook?.getCurrentSelection()
      if (current?.text?.trim()) {
        this.show(
          {
            text: current.text,
            source: 'system',
            programName: current.programName ?? '',
            method: nativeMethodLabel(current.method)
          },
          this.anchorFromNative(current)
        )
      }
    } catch {
      /* the hook is not running or the target app is gone */
    }
  }

  private anchorFromNative(data: NativeSelection): Anchor {
    const point = data.endBottom ?? data.mousePosEnd ?? data.endTop
    const topPoint = data.startTop ?? data.mousePosStart ?? point
    const bottom = this.toDip(point)
    const top = this.toDip(topPoint)
    return { x: bottom.x, y: bottom.y, top: top.y }
  }

  private toDip(point: { x: number; y: number } | undefined): { x: number; y: number } {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      return screen.getCursorScreenPoint()
    }
    try {
      return screen.screenToDipPoint(point)
    } catch {
      return point
    }
  }

  private show(
    selection: { text: string; source: GeneralToolbarPayload['source']; programName: string; method: string },
    anchor: Anchor
  ): void {
    const text = selection.text.trim()
    if (!text) return
    const truncated = text.length > GENERAL_TOOLBAR_MAX_TEXT_LENGTH
    this.sequence += 1
    this.payload = {
      id: this.sequence,
      text: truncated ? text.slice(0, GENERAL_TOOLBAR_MAX_TEXT_LENGTH) : text,
      source: selection.source,
      programName: selection.programName,
      method: selection.method,
      truncated,
      appearance: { ...this.config.appearance }
    }
    this.anchor = anchor
    const window = this.ensureWindow()
    if (!window) return
    this.applyBounds()
    if (window.isVisible()) {
      this.window?.setBounds(this.currentBounds())
    }
    this.sendPayload(window)
    window.showInactive()
    this.raiseResult(window)
  }

  private sendPayload(window: BrowserWindow): void {
    if (!this.payload) return
    if (window.webContents.isLoadingMainFrame()) {
      this.pendingPayload = this.payload
      return
    }
    window.webContents.send(IPC_CHANNELS.generalToolbarShow, this.payload)
  }

  private applyBounds(): void {
    if (!this.window || this.window.isDestroyed() || !this.anchor) return
    this.window.setBounds(this.currentBounds())
  }

  private currentBounds(): { x: number; y: number; width: number; height: number } {
    const anchor = this.anchor ?? { x: 0, y: 0, top: 0 }
    const display = screen.getDisplayNearestPoint({
      x: Math.round(anchor.x),
      y: Math.round(anchor.y)
    })
    const area = display.workArea
    const width = Math.min(this.size.width, area.width)
    const height = Math.min(this.size.height, area.height)
    let x = Math.round(anchor.x - width / 2)
    let y = Math.round(anchor.y + WINDOW_GAP)
    if (y + height > area.y + area.height) {
      y = Math.round(anchor.top - height - WINDOW_GAP)
    }
    x = clamp(x, area.x, Math.max(area.x, area.x + area.width - width))
    y = clamp(y, area.y, Math.max(area.y, area.y + area.height - height))
    return { x, y, width, height }
  }

  private isVisible(): boolean {
    return Boolean(this.window && !this.window.isDestroyed() && this.window.isVisible())
  }

  private isPointInsideToolbar(x: number, y: number): boolean {
    if (!this.window || this.window.isDestroyed()) return false
    const bounds = this.window.getBounds()
    let physical = bounds
    try {
      physical = screen.dipToScreenRect(null, bounds)
    } catch {
      /* non-Windows platforms keep DIP coordinates */
    }
    return (
      x >= physical.x &&
      x <= physical.x + physical.width &&
      y >= physical.y &&
      y <= physical.y + physical.height
    )
  }

  private ensureWindow(): BrowserWindow | null {
    if (this.window && !this.window.isDestroyed()) return this.window
    const bounds = this.currentBounds()
    const window = new BrowserWindow({
      ...bounds,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      // Must be activatable: Windows swallows the mouse-down (not the mouse-up)
      // of clicks on a non-activatable, non-foreground window, which made the
      // bar unresponsive after the first use. The bar is still shown with
      // `showInactive()` so it never steals focus on appearance.
      focusable: true,
      alwaysOnTop: true,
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
    this.window = window
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true, 'screen-saver')
    window.on('blur', () => {
      if (!window.isDestroyed() && window.isVisible()) this.raiseResult(window)
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (current && url !== current) event.preventDefault()
    })
    window.webContents.on('did-fail-load', (_event, code, description) => {
      console.warn(`[ditto] general toolbar failed to load: ${code} ${description}`)
    })
    window.webContents.on('did-finish-load', () => {
      if (!this.pendingPayload) return
      const payload = this.pendingPayload
      this.pendingPayload = null
      window.webContents.send(IPC_CHANNELS.generalToolbarShow, payload)
    })
    window.on('closed', () => {
      this.window = null
    })
    const url = this.options.rendererUrl
      ? `${this.options.rendererUrl}/toolbar.html`
      : 'ditto://app/toolbar.html'
    void window.loadURL(url).catch((error: unknown) => {
      console.warn('[ditto] general toolbar window failed to load', error)
    })
    return window
  }

  private destroyWindow(): void {
    if (!this.window || this.window.isDestroyed()) {
      this.window = null
      return
    }
    this.window.destroy()
    this.window = null
    this.payload = null
    this.pendingPayload = null
    this.anchor = null
  }

  /**
   * Opens or refreshes the pinned result window. A refresh (new selection →
   * same action) replaces the content but never moves the window, so a card the
   * user dragged stays where they put it.
   */
  private openResult(
    source: string,
    actionId: string,
    seed?: { body: string; status: 'pending' | 'ok' | 'error' }
  ): void {
    this.resultPayload = {
      id: ++this.resultSequence,
      actionId,
      title: generalToolbarActionTitle(actionId),
      source,
      body: seed?.body ?? fakeResultBody(actionId),
      status: seed?.status ?? 'ok',
      updatedAt: localTime(),
      appearance: { ...this.config.appearance }
    }
    const window = this.ensureResultWindow()
    if (!window) return
    // A hidden window was closed by the user: re-anchor under the new selection
    // and reset the size. A visible one keeps its (possibly dragged) position.
    const reanchor = !window.isVisible()
    if (reanchor) {
      this.resultAnchor = this.anchor ? { ...this.anchor } : this.anchorFromCursor()
      this.resultSize = { width: 380, height: 220 }
      this.placeResult()
    }
    this.sendResult(window)
    if (reanchor) {
      // The window stays hidden until its content has been measured, otherwise
      // it would flash at the default 380x220 and then grow.
      this.resultPendingShow = true
      this.scheduleResultReveal(window)
    } else {
      // Visible already: keep the (possibly dragged) position, only resize.
      this.resultPendingShow = false
      this.raiseResult(window)
    }
    this.scheduleResultSizeSync(window)
  }

  private revealResult(window: BrowserWindow): void {
    if (window.isDestroyed()) return
    this.resultPendingShow = false
    if (this.resultRevealTimer) {
      clearTimeout(this.resultRevealTimer)
      this.resultRevealTimer = null
    }
    window.showInactive()
    this.raiseResult(window)
  }

  /** Never keep the window hidden forever if no measurement arrives. */
  private scheduleResultReveal(window: BrowserWindow, delay = 800): void {
    if (this.resultRevealTimer) clearTimeout(this.resultRevealTimer)
    this.resultRevealTimer = setTimeout(() => {
      this.resultRevealTimer = null
      if (this.resultPendingShow) this.revealResult(window)
    }, delay)
  }

  /** Main-side fallback for the renderer's resize reports. */
  private scheduleResultSizeSync(window: BrowserWindow, attempt = 0): void {
    const delays = [120, 300, 600]
    setTimeout(() => {
      if (window.isDestroyed()) return
      void this.measureResult(window).then((size) => {
        if (size) this.resizeResult(size)
        if (attempt < delays.length - 1) this.scheduleResultSizeSync(window, attempt + 1)
      })
    }, delays[attempt] ?? 600)
  }

  private async measureResult(
    window: BrowserWindow
  ): Promise<{ width: number; height: number } | null> {
    try {
      const size = (await window.webContents.executeJavaScript(
        '(() => { const el = document.querySelector(".gtr-root"); if (!el) return null; const rect = el.getBoundingClientRect(); return { width: Math.ceil(rect.width), height: Math.ceil(rect.height) }; })()'
      )) as { width?: unknown; height?: unknown } | null
      if (!size || typeof size.width !== 'number' || typeof size.height !== 'number') return null
      if (!size.width || !size.height) return null
      return { width: size.width, height: size.height }
    } catch {
      return null
    }
  }

  /**
   * Applies an async provider result only if the window still shows that
   * request; a newer action (or a closed window) wins.
   */
  private completeResult(requestId: number, body: string, status: 'ok' | 'error'): void {
    const current = this.resultPayload
    if (!current || current.id !== requestId) return
    const window = this.resultWindow
    if (!window || window.isDestroyed() || !window.isVisible()) return
    this.resultPayload = {
      ...current,
      id: ++this.resultSequence,
      body,
      status,
      updatedAt: localTime()
    }
    this.sendResult(window)
    this.raiseResult(window)
    this.scheduleResultSizeSync(window)
  }

  private anchorFromCursor(): Anchor {
    const point = screen.getCursorScreenPoint()
    return { x: point.x, y: point.y, top: point.y }
  }

  /**
   * A hide/show cycle or another top-level window can leave a popup underneath.
   * Re-assert the topmost level and move it to the top of the topmost band.
   */
  private raiseResult(window: BrowserWindow): void {
    if (window.isDestroyed()) return
    try {
      window.setAlwaysOnTop(true, 'screen-saver')
      window.moveTop()
    } catch {
      /* the window may be closing or the platform may lack moveTop */
    }
  }

  private placeResult(): void {
    if (!this.resultWindow || this.resultWindow.isDestroyed()) return
    const anchor = this.resultAnchor ?? this.anchorFromCursor()
    const display = screen.getDisplayNearestPoint({
      x: Math.round(anchor.x),
      y: Math.round(anchor.y)
    })
    const area = display.workArea
    const width = Math.min(this.resultSize.width, area.width)
    const height = Math.min(this.resultSize.height, area.height)
    let x = Math.round(anchor.x - width / 2)
    let y = Math.round(anchor.y + WINDOW_GAP + 4)
    if (y + height > area.y + area.height) {
      y = Math.round(anchor.top - height - WINDOW_GAP)
    }
    this.resultWindow.setBounds({
      x: clamp(x, area.x, Math.max(area.x, area.x + area.width - width)),
      y: clamp(y, area.y, Math.max(area.y, area.y + area.height - height)),
      width,
      height
    })
  }

  private sendResult(window: BrowserWindow): void {
    if (!this.resultPayload) return
    if (window.webContents.isLoadingMainFrame()) {
      this.resultPending = this.resultPayload
      return
    }
    window.webContents.send(IPC_CHANNELS.generalToolbarResult, this.resultPayload)
  }

  private ensureResultWindow(): BrowserWindow | null {
    if (this.resultWindow && !this.resultWindow.isDestroyed()) return this.resultWindow
    const window = new BrowserWindow({
      x: 0,
      y: 0,
      width: this.resultSize.width,
      height: this.resultSize.height,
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
    this.resultWindow = window
    window.setMenuBarVisibility(false)
    window.setAlwaysOnTop(true, 'screen-saver')
    window.on('blur', () => {
      if (!window.isDestroyed() && window.isVisible()) this.raiseResult(window)
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      const current = window.webContents.getURL()
      if (current && url !== current) event.preventDefault()
    })
    window.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
      if (!isMainFrame || code === -3) return
      console.warn(`[ditto] general toolbar result failed to load: ${code} ${description}`)
      // Never leave a transparent, contentless window on screen: show the error
      // instead so a stale build or a missing entry is visible.
      void window.loadURL(resultFallbackUrl(code, description)).catch(() => undefined)
    })
    window.webContents.on('did-finish-load', () => {
      if (this.resultPending) {
        const payload = this.resultPending
        this.resultPending = null
        window.webContents.send(IPC_CHANNELS.generalToolbarResult, payload)
      }
      // Show only after the content is measured; the reveal fallback covers a
      // page that never reports.
      if (this.resultPendingShow) this.scheduleResultSizeSync(window)
    })
    window.on('closed', () => {
      // Ignore a late close event from a window that was already replaced.
      if (this.resultWindow === window) this.resultWindow = null
    })
    const url = this.options.rendererUrl
      ? `${this.options.rendererUrl}/result.html`
      : 'ditto://app/result.html'
    void window.loadURL(url).catch((error: unknown) => {
      console.warn('[ditto] general toolbar result window failed to load', error)
    })
    return window
  }

  private applyClipboardSetting(): void {
    if (!this.hook) return
    try {
      if (this.config.clipboardFallback) this.hook.enableClipboard()
      else this.hook.disableClipboard()
    } catch {
      /* settings apply on the next start */
    }
  }

  private applyFilters(): void {
    if (!this.hook) return
    try {
      const list = this.config.excludedPrograms
      if (list.length) this.hook.setGlobalFilterMode(FILTER_EXCLUDE_LIST, list)
      else this.hook.setGlobalFilterMode(0)
    } catch {
      /* filters apply on the next start */
    }
  }

  private syncHotkey(): void {
    const wanted =
      this.config.enabled && this.config.trigger === 'hotkey' && !this.options.globalShortcutsDisabled
    if (this.hotkeyAccelerator && (!wanted || this.hotkeyAccelerator !== this.config.hotkey)) {
      try {
        globalShortcut.unregister(this.hotkeyAccelerator)
      } catch {
        /* already unregistered */
      }
      this.hotkeyAccelerator = null
      this.hotkeyActive = false
    }
    if (!wanted || this.hotkeyAccelerator) return
    if (!this.config.hotkey) return
    try {
      const registered = globalShortcut.register(this.config.hotkey, () => this.handleHotkey())
      this.hotkeyActive = registered
      if (registered) this.hotkeyAccelerator = this.config.hotkey
      else this.error = `Global shortcut ${this.config.hotkey} is already in use.`
    } catch (error) {
      this.hotkeyActive = false
      this.error = error instanceof Error ? error.message : 'Global shortcut registration failed.'
    }
  }
}

function nativeMethodLabel(method: unknown): string {
  if (typeof method === 'number' && NATIVE_METHOD_LABELS[method]) return NATIVE_METHOD_LABELS[method]
  return 'native'
}

function localTime(): string {
  const now = new Date()
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Visible error page for a result window whose renderer entry failed to load.
 * Without it the window is transparent and looks like "nothing happened".
 */
function resultFallbackUrl(code: number, description: string): string {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;background:transparent;font-family:"Segoe UI",sans-serif;color:#c6ccd4}
    .card{box-sizing:border-box;width:360px;margin:10px;padding:14px 16px;border:1px solid rgba(255,255,255,.12);border-radius:7px;background:#23272d;box-shadow:0 2px 6px rgba(0,0,0,.45)}
    strong{display:block;margin-bottom:6px;font-size:12px;color:#fff}
    p{margin:0;font-size:12px;line-height:1.6}
    small{display:block;margin-top:8px;font-size:10px;color:#8b939d;font-family:Consolas,monospace}
  </style></head><body><div class="card"><strong>结果窗口加载失败</strong>
  <p>请完全退出 Ditto 后重新启动（新增了 result.html 入口，旧的运行实例不会加载它）。</p>
  <small>${escapeHtml(String(code))} ${escapeHtml(description)}</small></div></body></html>`
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
}

/**
 * Placeholder result for the not-yet-wired actions. The window labels the text
 * as a placeholder, so a fake result can never be mistaken for real output.
 */
function fakeResultBody(actionId: string): string {
  if (actionId === 'translate') {
    return '占位译文：接入真实翻译 provider 后，这里会显示上方原文的译文。'
  }
  if (actionId === 'explain') {
    return '占位解释：接入 AI provider 后，这里会显示这段文字的含义、背景与用法。'
  }
  if (actionId === 'search') {
    return '占位搜索结果：接入 Web Search 后，这里会列出与原文相关的条目。'
  }
  return '占位保存：接入 Notes 后，这段文字会写入快速草稿。'
}
