import { computed, reactive, watch } from 'vue'
import type { ColorMode } from '@shared/theme'
import { state as appearanceState } from './appearance'

export type StudioColorKey = 'primary' | 'accent' | 'secondary'
export type StudioColors = Record<StudioColorKey, string>

export const STUDIO_COLORS_KEY = 'ditto:studio:colors'

/**
 * Built-in Studio palettes. A custom palette is stored per mode; when a mode
 * has no override, the CSS theme block provides exactly these values.
 */
export const STUDIO_COLOR_DEFAULTS: Record<ColorMode, StudioColors> = {
  dark: {
    primary: '#5b8dff',
    accent: '#ff6b6b',
    secondary: '#35d0b0'
  },
  light: {
    primary: '#2f6bff',
    accent: '#e05252',
    secondary: '#0f9f86'
  }
}

interface StudioPaletteState {
  palettes: Partial<Record<ColorMode, StudioColors>>
}

const state = reactive<StudioPaletteState>({ palettes: {} })

export const activeColors = computed<StudioColors>(
  () => state.palettes[appearanceState.mode] ?? STUDIO_COLOR_DEFAULTS[appearanceState.mode]
)

export const hasCustomColors = computed(() =>
  Boolean(state.palettes[appearanceState.mode])
)

const HEX_PATTERN = /^#?[0-9a-f]{6}$/i

const MANAGED_PROPERTIES = [
  '--st-primary',
  '--st-primary-hover',
  '--st-primary-soft',
  '--st-primary-focus',
  '--st-accent',
  '--st-accent-hover',
  '--st-accent-soft',
  '--st-accent-focus',
  '--st-secondary',
  '--st-secondary-hover',
  '--st-secondary-soft',
  '--st-secondary-focus',
  '--on-primary',
  '--on-accent',
  '--warm-ink',
  '--warm-muted'
] as const

function normalizeHex(value: string): string | null {
  const trimmed = value.trim()
  if (!HEX_PATTERN.test(trimmed)) return null
  return `#${trimmed.replace('#', '').toLowerCase()}`
}

function channels(hex: string): [number, number, number] | null {
  const normalized = normalizeHex(hex)
  if (!normalized) return null
  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16)
  ]
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
}

/** Mix `first` with `second`; `weight` is the share of `first` (0–1). */
function mix(first: string, second: string, weight: number): string {
  const firstRgb = channels(first)
  const secondRgb = channels(second)
  if (!firstRgb || !secondRgb) return first
  const share = Math.max(0, Math.min(1, weight))
  return `#${firstRgb
    .map((channel, index) =>
      toHex(channel * share + (secondRgb[index] ?? 0) * (1 - share))
    )
    .join('')}`
}

function lighten(hex: string, amount: number): string {
  return mix(hex, '#ffffff', 1 - amount)
}

function darken(hex: string, amount: number): string {
  return mix(hex, '#000000', 1 - amount)
}

/** Black or white ink for text placed on a solid colour. */
export function readableInk(hex: string): string {
  const rgb = channels(hex)
  if (!rgb) return '#ffffff'
  const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255
  return luminance > 0.62 ? '#0c1119' : '#ffffff'
}

function clearManagedProperties(root: HTMLElement): void {
  for (const property of MANAGED_PROPERTIES) root.style.removeProperty(property)
}

function apply(): void {
  const root = document.documentElement
  if (appearanceState.themeId !== 'studio') {
    clearManagedProperties(root)
    return
  }

  const custom = state.palettes[appearanceState.mode]
  if (!custom) {
    clearManagedProperties(root)
    return
  }

  const isDark = appearanceState.mode === 'dark'
  const surface = isDark ? '#11141a' : '#f6f8fb'
  const set = (name: string, value: string): void => root.style.setProperty(name, value)

  const primaryHover = isDark ? lighten(custom.primary, 0.12) : darken(custom.primary, 0.08)
  const accentHover = isDark ? lighten(custom.accent, 0.12) : darken(custom.accent, 0.08)
  const secondaryHover = isDark
    ? lighten(custom.secondary, 0.12)
    : darken(custom.secondary, 0.08)

  set('--st-primary', custom.primary)
  set('--st-primary-hover', primaryHover)
  set('--st-primary-soft', mix(custom.primary, surface, isDark ? 0.18 : 0.1))
  set('--st-primary-focus', isDark ? lighten(custom.primary, 0.3) : darken(custom.primary, 0.22))

  set('--st-accent', custom.accent)
  set('--st-accent-hover', accentHover)
  set('--st-accent-soft', mix(custom.accent, surface, isDark ? 0.18 : 0.1))
  set('--st-accent-focus', isDark ? lighten(custom.accent, 0.3) : darken(custom.accent, 0.22))

  set('--st-secondary', custom.secondary)
  set('--st-secondary-hover', secondaryHover)
  set('--st-secondary-soft', mix(custom.secondary, surface, isDark ? 0.18 : 0.1))
  set(
    '--st-secondary-focus',
    isDark ? lighten(custom.secondary, 0.3) : darken(custom.secondary, 0.22)
  )

  set('--on-primary', readableInk(custom.primary))
  set('--on-accent', readableInk(custom.accent))
  set('--warm-ink', readableInk(custom.secondary))
  set('--warm-muted', mix(custom.secondary, isDark ? '#000000' : '#ffffff', 0.55))
}

function persist(): void {
  try {
    if (Object.keys(state.palettes).length === 0) {
      localStorage.removeItem(STUDIO_COLORS_KEY)
    } else {
      localStorage.setItem(STUDIO_COLORS_KEY, JSON.stringify(state.palettes))
    }
  } catch {
    // Persistence is best-effort; the current session still keeps the palette.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function hydrateStudioColors(): void {
  try {
    const raw = localStorage.getItem(STUDIO_COLORS_KEY)
    if (!raw) {
      state.palettes = {}
      apply()
      return
    }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return

    const palettes: Partial<Record<ColorMode, StudioColors>> = {}
    for (const mode of ['dark', 'light'] as const) {
      const value = parsed[mode]
      if (!isRecord(value)) continue
      const primary = typeof value.primary === 'string' ? normalizeHex(value.primary) : null
      const accent = typeof value.accent === 'string' ? normalizeHex(value.accent) : null
      const secondary =
        typeof value.secondary === 'string' ? normalizeHex(value.secondary) : null
      if (primary && accent && secondary) {
        palettes[mode] = { primary, accent, secondary }
      }
    }
    state.palettes = palettes
    apply()
  } catch {
    state.palettes = {}
    apply()
  }
}

export function setStudioColor(key: StudioColorKey, value: string): boolean {
  const normalized = normalizeHex(value)
  if (!normalized) return false
  const mode = appearanceState.mode
  const base = state.palettes[mode] ?? STUDIO_COLOR_DEFAULTS[mode]
  state.palettes = {
    ...state.palettes,
    [mode]: { ...base, [key]: normalized }
  }
  persist()
  apply()
  return true
}

/** Clears the override for the current mode; the built-in palette returns. */
export function resetStudioPalette(): void {
  const next = { ...state.palettes }
  delete next[appearanceState.mode]
  state.palettes = next
  persist()
  apply()
}

watch(
  () => [appearanceState.themeId, appearanceState.mode] as const,
  () => apply()
)

export function useStudioColors(): {
  state: StudioPaletteState
  colors: typeof activeColors
  hasCustom: typeof hasCustomColors
  setColor: typeof setStudioColor
  reset: typeof resetStudioPalette
  readableInk: typeof readableInk
} {
  return {
    state,
    colors: activeColors,
    hasCustom: hasCustomColors,
    setColor: setStudioColor,
    reset: resetStudioPalette,
    readableInk
  }
}
