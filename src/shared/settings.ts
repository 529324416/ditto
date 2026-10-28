import {
  AVAILABLE_THEME_IDS,
  getThemeDefinition,
  isColorMode,
  isThemeId,
  type ColorMode,
  type ThemeId
} from './theme'

export interface AppSettings {
  themeId: ThemeId
  mode: ColorMode
}

export interface AppMeta {
  version: string
  platform: string
  electron: string
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'business',
  mode: 'dark'
}

export function sanitizeSettings(input: Partial<AppSettings> | null | undefined): AppSettings {
  const themeId =
    isThemeId(input?.themeId) && AVAILABLE_THEME_IDS.includes(input.themeId)
      ? input.themeId
      : DEFAULT_SETTINGS.themeId

  const theme = getThemeDefinition(themeId)
  const requestedMode = isColorMode(input?.mode) ? input.mode : DEFAULT_SETTINGS.mode
  const mode = theme.modes.includes(requestedMode) ? requestedMode : theme.modes[0]

  return { themeId, mode }
}
