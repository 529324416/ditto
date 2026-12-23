/**
 * External panel contract.
 *
 * A panel is an independent frameless BrowserWindow that hosts one compact
 * surface (Notes drafts today; future quick-capture / tool panels later). The
 * generic panel tool owns the window, bounds, always-on-top and theme sync; a
 * module only registers a PanelDefinition and its content component.
 */
export const PANEL_CONFIG_SCHEMA_VERSION = 1

export const PANEL_IDS = {
  notesDraft: 'notes-draft',
  notesPanel: 'notes-panel',
  aiChat: 'ai-chat',
  aiChatSettings: 'ai-chat-settings'
} as const

/** Command ids that the main process must handle without a renderer round-trip. */
export const PANEL_COMMAND_IDS = {
  notesDraftToggle: 'notes.draft.toggle',
  notesDraftNew: 'notes.draft.new',
  notesPanelToggle: 'notes.panel.toggle',
  aiChatToggle: 'ai.chat.toggle'
} as const

/** Preferred size for a new panel; saved bounds still win after first open. */
export const PANEL_PREFERRED_SIZES: Readonly<
  Record<string, { width: number; height: number }>
> = {
  [PANEL_IDS.notesDraft]: { width: 480, height: 460 },
  [PANEL_IDS.notesPanel]: { width: 1040, height: 820 },
  [PANEL_IDS.aiChat]: { width: 620, height: 820 },
  [PANEL_IDS.aiChatSettings]: { width: 720, height: 780 }
}

const PANEL_TOPMOST_LOCKED_IDS = new Set<string>([
  PANEL_IDS.notesDraft,
  PANEL_IDS.notesPanel,
  PANEL_IDS.aiChat
])

/**
 * A locked panel is a floating utility window that must stay above normal
 * application windows. Its topmost state is not user-configurable, so the pin
 * action is hidden and persisted "false" values are ignored.
 */
export function isPanelTopmostLocked(id: string): boolean {
  return PANEL_TOPMOST_LOCKED_IDS.has(id)
}

export function preferredPanelSize(id: string): { width: number; height: number } {
  return PANEL_PREFERRED_SIZES[id] ?? { width: PANEL_DEFAULT_WIDTH, height: PANEL_DEFAULT_HEIGHT }
}

export const PANEL_DEFAULT_WIDTH = 480
export const PANEL_DEFAULT_HEIGHT = 460
export const PANEL_MIN_WIDTH = 360
export const PANEL_MIN_HEIGHT = 280
export const PANEL_MAX_WIDTH = 2400
export const PANEL_MAX_HEIGHT = 2000
export const PANEL_MAX_PANELS = 32

const PANEL_ID_PATTERN = /^[a-z][a-z0-9-]{0,63}$/

export interface PanelBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface PanelPreferences {
  bounds?: PanelBounds
  alwaysOnTop: boolean
}

export interface PanelConfigDocument {
  schemaVersion: number
  panels: Record<string, PanelPreferences>
}

export interface PanelState {
  id: string
  visible: boolean
  alwaysOnTop: boolean
  bounds: PanelBounds
}

export interface PanelActionMessage {
  panelId: string
  action: string
}

export function isPanelId(value: unknown): value is string {
  return typeof value === 'string' && PANEL_ID_PATTERN.test(value)
}

export function isPanelAction(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value)
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Keeps a saved bounds usable even after a monitor / DPI change. */
export function sanitizePanelBounds(value: unknown): PanelBounds | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const x = finite(record.x)
  const y = finite(record.y)
  const width = finite(record.width)
  const height = finite(record.height)
  if (x === null || y === null || width === null || height === null) return null
  return {
    x: clamp(Math.round(x), -32_768, 32_768),
    y: clamp(Math.round(y), -32_768, 32_768),
    width: clamp(Math.round(width), PANEL_MIN_WIDTH, PANEL_MAX_WIDTH),
    height: clamp(Math.round(height), PANEL_MIN_HEIGHT, PANEL_MAX_HEIGHT)
  }
}

export function emptyPanelConfig(): PanelConfigDocument {
  return { schemaVersion: PANEL_CONFIG_SCHEMA_VERSION, panels: {} }
}

/**
 * Never throws. A corrupt / hand-edited file degrades to the entries that can
 * still be understood; missing `alwaysOnTop` defaults to true (the product
 * decision for the draft panel).
 */
export function sanitizePanelConfigDocument(value: unknown): PanelConfigDocument {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const panels: Record<string, PanelPreferences> = {}
  const source =
    raw.panels && typeof raw.panels === 'object' && !Array.isArray(raw.panels)
      ? (raw.panels as Record<string, unknown>)
      : {}

  for (const [id, entry] of Object.entries(source)) {
    if (Object.keys(panels).length >= PANEL_MAX_PANELS) break
    if (!isPanelId(id)) continue
    const record =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {}
    const bounds = sanitizePanelBounds(record.bounds) ?? undefined
    panels[id] = {
      ...(bounds ? { bounds } : {}),
      alwaysOnTop: isPanelTopmostLocked(id)
        ? true
        : typeof record.alwaysOnTop === 'boolean'
          ? record.alwaysOnTop
          : true
    }
  }

  return { schemaVersion: PANEL_CONFIG_SCHEMA_VERSION, panels }
}
