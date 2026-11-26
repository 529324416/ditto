import {
  AVAILABLE_THEME_IDS,
  getThemeDefinition,
  isColorMode,
  isThemeId,
  type ColorMode,
  type ThemeId
} from './theme'
import {
  EMPTY_UI_FONTS,
  sanitizeUiFontFamily,
  type UiFontFamily,
  type UiFontSettings
} from './fonts'

export interface AppSettings {
  themeId: ThemeId
  mode: ColorMode
  /**
   * Machine-level interface font overrides. Independent of the active theme:
   * an empty `font` means "use the theme's own token".
   */
  uiFonts: UiFontSettings
}

export interface AppMeta {
  version: string
  platform: string
  electron: string
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'business',
  mode: 'dark',
  uiFonts: EMPTY_UI_FONTS
}

function sanitizeUiFontFamilyEntry(value: unknown): UiFontFamily {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  return {
    font: sanitizeUiFontFamily(raw.font),
    fallback: sanitizeUiFontFamily(raw.fallback)
  }
}

export function sanitizeUiFonts(value: unknown): UiFontSettings {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  return {
    body: sanitizeUiFontFamilyEntry(raw.body),
    mono: sanitizeUiFontFamilyEntry(raw.mono)
  }
}

export function sanitizeSettings(input: Partial<AppSettings> | null | undefined): AppSettings {
  const themeId =
    isThemeId(input?.themeId) && AVAILABLE_THEME_IDS.includes(input.themeId)
      ? input.themeId
      : DEFAULT_SETTINGS.themeId

  const theme = getThemeDefinition(themeId)
  const requestedMode = isColorMode(input?.mode) ? input.mode : DEFAULT_SETTINGS.mode
  const mode = theme.modes.includes(requestedMode) ? requestedMode : theme.modes[0]

  return { themeId, mode, uiFonts: sanitizeUiFonts(input?.uiFonts) }
}
