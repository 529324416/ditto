/**
 * General Toolbar: the cross-application selection toolbar.
 *
 * The tool watches text selection system-wide (native `selection-hook`) and
 * inside Ditto's own renderers, then shows a small non-activating window next
 * to the selection. This module owns the wire types shared by the main
 * process, the preload bridge and the toolbar / settings renderers.
 */

export type GeneralToolbarTrigger = 'auto' | 'double-click' | 'hotkey'

export const GENERAL_TOOLBAR_TRIGGERS: readonly GeneralToolbarTrigger[] = [
  'auto',
  'double-click',
  'hotkey'
]

export const GENERAL_TOOLBAR_DEFAULT_HOTKEY = 'CommandOrControl+Shift+D'

/** Machine-level config schema; 2 makes clipboard fallback opt-in. */
export const GENERAL_TOOLBAR_CONFIG_SCHEMA_VERSION = 2

/** Longer selections are clipped; the limit keeps IPC and the card bounded. */
export const GENERAL_TOOLBAR_MAX_TEXT_LENGTH = 20000

export interface GeneralToolbarAppearance {
  /** Follow the app theme. Off = the toolbar's own fixed palette. */
  followTheme: boolean
  /** Fixed palette tone, used only while `followTheme` is false. */
  tone: 'dark' | 'light'
  /** Label / body size in px; the bar and the result window scale with it. */
  fontSize: number
}

export const GENERAL_TOOLBAR_FONT_MIN = 11
export const GENERAL_TOOLBAR_FONT_MAX = 18
export const GENERAL_TOOLBAR_FONT_DEFAULT = 13

/** Baidu tool keys live in the translate tool; the explain prompt lives here. */
export const GENERAL_TOOLBAR_EXPLAIN_PROMPT_MAX = 4_000
export const GENERAL_TOOLBAR_EXPLAIN_PROMPT_DEFAULT =
  '你是 Ditto 的划词解释助手。请用简洁的中文解释用户选中的文字：先给出一句话结论，再补充必要的背景、术语和例子；不要重复原文，不要输出与解释无关的内容。'

export interface GeneralToolbarConfig {
  schemaVersion: number
  enabled: boolean
  trigger: GeneralToolbarTrigger
  hotkey: string
  /** Also react to selections inside Ditto's own windows. */
  inAppEnabled: boolean
  /** Let the native hook fall back to a simulated Ctrl+C when UIA fails. */
  clipboardFallback: boolean
  /** Native program names that never show the toolbar. */
  excludedPrograms: string[]
  appearance: GeneralToolbarAppearance
  /** Instruction prepended to the explain window's system prompt. */
  explainPrompt: string
}

export type GeneralToolbarSource = 'system' | 'app'

export interface GeneralToolbarPayload {
  /** Monotonic id so the renderer can ignore an out-of-order show event. */
  id: number
  text: string
  source: GeneralToolbarSource
  /** Foreground program that produced the selection (`Ditto` for in-app). */
  programName: string
  /** Retrieval method: `uia` / `accessibility` / `clipboard` / `dom`. */
  method: string
  /** True when the text was clipped to GENERAL_TOOLBAR_MAX_TEXT_LENGTH. */
  truncated: boolean
  /** Presentation for this show; the popup does not follow the theme by default. */
  appearance: GeneralToolbarAppearance
}

export interface GeneralToolbarRect {
  left: number
  top: number
  right: number
  bottom: number
}

/** In-app selection sent by a Ditto renderer (CSS pixels of its viewport). */
export interface GeneralToolbarAppSelection {
  text: string
  rect: GeneralToolbarRect
  gesture: 'click' | 'double'
}

export interface GeneralToolbarState {
  config: GeneralToolbarConfig
  /** Native hook module loaded for this platform. */
  available: boolean
  running: boolean
  /** Registration state of the configured global shortcut. */
  hotkeyActive: boolean
  /** True while the pinned result window is on screen. */
  resultVisible: boolean
  error: string | null
}

export type GeneralToolbarResultKind = 'copied' | 'result' | 'explain' | 'search' | 'error'

export interface GeneralToolbarActionResult {
  kind: GeneralToolbarResultKind
  message: string | null
}

/**
 * Content of the pinned result window. It outlives the toolbar: a new action
 * replaces the content but never the window's position, and only the close
 * button hides it.
 */
export interface GeneralToolbarResultPayload {
  id: number
  actionId: string
  title: string
  /** The selection that produced this result. */
  source: string
  /** Result text: the translation when available, a status otherwise. */
  body: string
  /** `pending` while a real provider is working. */
  status: 'pending' | 'ok' | 'error'
  /** Local time of the update, so a re-translation is visible. */
  updatedAt: string
  appearance: GeneralToolbarAppearance
}

/** Payload for the standalone explain chat window. */
export interface GeneralToolbarExplainPayload {
  id: number
  text: string
}

/** Payload for the browser-backed search window. */
export interface GeneralToolbarSearchPayload {
  id: number
  query: string
  url: string
  engine: string
}

export interface GeneralToolbarActionDefinition {
  id: string
  label: string
  zh: string
  /** `true` while the action only renders a placeholder result card. */
  fake: boolean
}

/**
 * The first action set. Everything except COPY is deliberately fake: the
 * selection pipeline and the popup flow are the contract this round, and the
 * real providers (translation / AI / web search / notes) attach later.
 */
export const GENERAL_TOOLBAR_ACTIONS: readonly GeneralToolbarActionDefinition[] = [
  { id: 'copy', label: 'COPY', zh: '复制', fake: false },
  { id: 'translate', label: 'TRANSLATE', zh: '翻译', fake: true },
  { id: 'explain', label: 'EXPLAIN', zh: '解释', fake: true },
  { id: 'search', label: 'SEARCH', zh: '搜索', fake: true },
  { id: 'save', label: 'SAVE', zh: '保存', fake: true }
]

export function generalToolbarActionTitle(actionId: string): string {
  return GENERAL_TOOLBAR_ACTIONS.find((action) => action.id === actionId)?.zh ?? actionId
}

export function isGeneralToolbarActionId(value: unknown): value is string {
  return (
    typeof value === 'string' && GENERAL_TOOLBAR_ACTIONS.some((action) => action.id === value)
  )
}

export function defaultGeneralToolbarConfig(): GeneralToolbarConfig {
  return {
    schemaVersion: GENERAL_TOOLBAR_CONFIG_SCHEMA_VERSION,
    enabled: false,
    trigger: 'auto',
    hotkey: GENERAL_TOOLBAR_DEFAULT_HOTKEY,
    inAppEnabled: true,
    // Disabled by default: the native fallback temporarily saves, clears and
    // restores the clipboard, which can wipe a screenshot another app wrote
    // while a selection gesture was being resolved.
    clipboardFallback: false,
    excludedPrograms: [],
    // The toolbar floats over other applications, so it ships with its own
    // neutral palette like the Message Box; following the app theme is opt-in.
    appearance: { followTheme: false, tone: 'dark', fontSize: GENERAL_TOOLBAR_FONT_DEFAULT },
    explainPrompt: GENERAL_TOOLBAR_EXPLAIN_PROMPT_DEFAULT
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sanitizeProgramList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const list: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const name = item.trim().slice(0, 120)
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    list.push(name)
    if (list.length >= 100) break
  }
  return list
}

export function sanitizeGeneralToolbarConfig(input: unknown): GeneralToolbarConfig {
  const defaults = defaultGeneralToolbarConfig()
  if (!isRecord(input)) return defaults
  const legacy = input.schemaVersion !== GENERAL_TOOLBAR_CONFIG_SCHEMA_VERSION
  const trigger =
    typeof input.trigger === 'string' &&
    (GENERAL_TOOLBAR_TRIGGERS as readonly string[]).includes(input.trigger)
      ? (input.trigger as GeneralToolbarTrigger)
      : defaults.trigger
  const hotkey =
    typeof input.hotkey === 'string' && input.hotkey.trim()
      ? input.hotkey.trim().slice(0, 64)
      : defaults.hotkey
  return {
    schemaVersion: GENERAL_TOOLBAR_CONFIG_SCHEMA_VERSION,
    enabled: input.enabled === true,
    trigger,
    hotkey,
    inAppEnabled: input.inAppEnabled !== false,
    clipboardFallback: legacy ? false : input.clipboardFallback === true,
    excludedPrograms: sanitizeProgramList(input.excludedPrograms),
    appearance: sanitizeGeneralToolbarAppearance(input.appearance),
    explainPrompt:
      typeof input.explainPrompt === 'string'
        ? input.explainPrompt.trim().slice(0, GENERAL_TOOLBAR_EXPLAIN_PROMPT_MAX)
        : defaults.explainPrompt
  }
}

function sanitizeGeneralToolbarAppearance(input: unknown): GeneralToolbarAppearance {
  const defaults: GeneralToolbarAppearance = {
    followTheme: false,
    tone: 'dark',
    fontSize: GENERAL_TOOLBAR_FONT_DEFAULT
  }
  if (!isRecord(input)) return defaults
  const rawSize = typeof input.fontSize === 'number' && Number.isFinite(input.fontSize)
    ? Math.round(input.fontSize)
    : defaults.fontSize
  return {
    followTheme: input.followTheme === true,
    tone: input.tone === 'light' ? 'light' : 'dark',
    fontSize: Math.min(GENERAL_TOOLBAR_FONT_MAX, Math.max(GENERAL_TOOLBAR_FONT_MIN, rawSize))
  }
}
