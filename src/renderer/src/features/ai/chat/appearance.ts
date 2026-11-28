/**
 * AI chat preferences.
 *
 * Machine-local UI state, like the Notes typography settings: it is shared by
 * the chat panel and the AI chat settings panel through localStorage, and never
 * enters the Workspace, `.ditto` or cloud sync. `panelAlpha` only changes the
 * glass panel background; message text stays opaque. `webSearchEnabled` gates
 * the web tools for the next run.
 */
import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export const AI_CHAT_APPEARANCE_KEY = 'ditto:ai-chat:appearance'

export interface AiChatAppearance {
  userFont: string
  userFallback: string
  assistantFont: string
  assistantFallback: string
  userFontSize: number
  assistantFontSize: number
  metaFontSize: number
  /** Expose the web_search / web_fetch tools to the model. */
  webSearchEnabled: boolean
  /** Master switch for the transparent acrylic panel surface. */
  glassEnabled: boolean
  /** Alpha of the panel background only; message text stays fully opaque. */
  panelAlpha: number
}

export const AI_CHAT_APPEARANCE_DEFAULTS: AiChatAppearance = {
  userFont: '',
  userFallback: '',
  assistantFont: '',
  assistantFallback: '',
  userFontSize: 14,
  assistantFontSize: 14,
  metaFontSize: 11,
  webSearchEnabled: true,
  glassEnabled: true,
  panelAlpha: 1
}

export const AI_CHAT_FONT_SIZE_LIMITS = {
  user: { min: 12, max: 20 },
  assistant: { min: 12, max: 20 },
  meta: { min: 9, max: 16 }
} as const

export const AI_CHAT_PANEL_ALPHA_LIMITS = { min: 0.4, max: 1 } as const

const FONT_NAME_MAX = 80

function cleanFontName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[\u0000-\u001f\u007f"\\;{}]/g, '')
    .trim()
    .slice(0, FONT_NAME_MAX)
}

function clampSize(
  value: unknown,
  fallback: number,
  range: { min: number; max: number }
): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback
  return Math.min(range.max, Math.max(range.min, number))
}

function clampAlpha(value: unknown): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : 1
  const clamped = Math.min(
    AI_CHAT_PANEL_ALPHA_LIMITS.max,
    Math.max(AI_CHAT_PANEL_ALPHA_LIMITS.min, number)
  )
  return Math.round(clamped * 100) / 100
}

export function sanitizeAiChatAppearance(value: unknown): AiChatAppearance {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  return {
    userFont: cleanFontName(raw.userFont),
    userFallback: cleanFontName(raw.userFallback),
    assistantFont: cleanFontName(raw.assistantFont),
    assistantFallback: cleanFontName(raw.assistantFallback),
    userFontSize: clampSize(
      raw.userFontSize,
      AI_CHAT_APPEARANCE_DEFAULTS.userFontSize,
      AI_CHAT_FONT_SIZE_LIMITS.user
    ),
    assistantFontSize: clampSize(
      raw.assistantFontSize,
      AI_CHAT_APPEARANCE_DEFAULTS.assistantFontSize,
      AI_CHAT_FONT_SIZE_LIMITS.assistant
    ),
    metaFontSize: clampSize(
      raw.metaFontSize,
      AI_CHAT_APPEARANCE_DEFAULTS.metaFontSize,
      AI_CHAT_FONT_SIZE_LIMITS.meta
    ),
    webSearchEnabled:
      typeof raw.webSearchEnabled === 'boolean'
        ? raw.webSearchEnabled
        : AI_CHAT_APPEARANCE_DEFAULTS.webSearchEnabled,
    glassEnabled:
      typeof raw.glassEnabled === 'boolean'
        ? raw.glassEnabled
        : AI_CHAT_APPEARANCE_DEFAULTS.glassEnabled,
    panelAlpha: clampAlpha(raw.panelAlpha)
  }
}

export function readAiChatAppearance(): AiChatAppearance {
  try {
    const raw = localStorage.getItem(AI_CHAT_APPEARANCE_KEY)
    if (!raw) return { ...AI_CHAT_APPEARANCE_DEFAULTS }
    return sanitizeAiChatAppearance(JSON.parse(raw))
  } catch {
    return { ...AI_CHAT_APPEARANCE_DEFAULTS }
  }
}

export function writeAiChatAppearance(value: unknown): AiChatAppearance {
  const next = sanitizeAiChatAppearance(value)
  try {
    localStorage.setItem(AI_CHAT_APPEARANCE_KEY, JSON.stringify(next))
  } catch {
    // A browser preview may not persist; the current session still works.
  }
  return next
}

function fontFamily(value: string): string {
  return value ? `"${value}"` : ''
}

/** Primary → fallback → the theme's body font. */
export function aiChatFontStack(primary: string, fallback: string): string {
  const families = [fontFamily(primary), fontFamily(fallback), 'var(--font-body)']
  return families.filter(Boolean).join(', ')
}

export function aiChatAppearanceStyle(value: AiChatAppearance): Record<string, string> {
  return {
    '--ai-chat-user-font': aiChatFontStack(value.userFont, value.userFallback),
    '--ai-chat-assistant-font': aiChatFontStack(value.assistantFont, value.assistantFallback),
    '--ai-chat-user-size': `${value.userFontSize}px`,
    '--ai-chat-assistant-size': `${value.assistantFontSize}px`,
    '--ai-chat-meta-size': `${value.metaFontSize}px`
  }
}

export interface AiChatAppearanceStore {
  appearance: Ref<AiChatAppearance>
  update(patch: Partial<AiChatAppearance>): void
  reset(): void
}

/**
 * Shared reactive appearance. The settings panel writes localStorage; the chat
 * panel receives a `storage` event from that other window and repaints live.
 */
export function useAiChatAppearance(): AiChatAppearanceStore {
  const appearance = ref<AiChatAppearance>(readAiChatAppearance())

  function onStorage(event: StorageEvent): void {
    if (event.key === AI_CHAT_APPEARANCE_KEY) appearance.value = readAiChatAppearance()
  }

  function update(patch: Partial<AiChatAppearance>): void {
    appearance.value = writeAiChatAppearance({ ...appearance.value, ...patch })
  }

  function reset(): void {
    appearance.value = writeAiChatAppearance(AI_CHAT_APPEARANCE_DEFAULTS)
  }

  onMounted(() => window.addEventListener('storage', onStorage))
  onBeforeUnmount(() => window.removeEventListener('storage', onStorage))

  return { appearance, update, reset }
}
