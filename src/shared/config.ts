import type { AiConfig } from './ai'
import type { AiConfigure } from './ai-configure'
import type { AppSettings } from './settings'
import type { ColorMode } from './theme'
import type { WallpaperState } from './ipc'
import type { WorkerConfigDocument } from './workers'

/**
 * Application configuration exchange format.
 *
 * This is deliberately separate from the Workspace archive: it exports
 * machine-level preferences (theme, wallpaper, AI keys, Worker bindings and
 * module UI preferences), never Workspace documents or user content.
 */
export const CONFIG_FORMAT = 'ditto-config'
export const CONFIG_FORMAT_VERSION = 1

export const CONFIG_SCOPES = ['app', 'workers', 'notes', 'tasks', 'files', 'all'] as const
export type ConfigScope = (typeof CONFIG_SCOPES)[number]

export const CONFIG_MODULE_IDS = ['notes', 'tasks', 'files'] as const
export type ConfigModuleId = (typeof CONFIG_MODULE_IDS)[number]

export interface ConfigStudioColors {
  primary: string
  accent: string
  secondary: string
}

export type ConfigStudioPalette = Partial<Record<ColorMode, ConfigStudioColors>>

export interface ConfigAppSnapshot {
  settings: AppSettings
  wallpaper: WallpaperState
  /** Techwear's machine-local custom backdrop, kept in localStorage. */
  techwearBackdrop: { dataUrl: string; name: string } | null
  /** Studio's per-mode palette override, kept in localStorage. */
  studioColors: ConfigStudioPalette | null
}

export interface ConfigWorkerSnapshot {
  workers: WorkerConfigDocument
  ai: AiConfig
  /**
   * DittoAIConfigure presets. Optional so older files still import; an absent
   * value leaves the current presets untouched.
   */
  configures?: AiConfigure[]
}

/** Raw localStorage strings, keyed by their `ditto:` key. */
export interface ConfigModuleSnapshot {
  preferences: Record<string, string>
}

export interface ConfigBundle {
  app?: ConfigAppSnapshot
  workers?: ConfigWorkerSnapshot
  modules?: Partial<Record<ConfigModuleId, ConfigModuleSnapshot>>
}

export interface ConfigEnvelope {
  format: typeof CONFIG_FORMAT
  version: number
  scope: ConfigScope
  exportedAt: string
  data: ConfigBundle
}

export interface ConfigExportResult {
  canceled: boolean
  filePath: string | null
}

export interface ConfigImportPickResult {
  canceled: boolean
  filePath: string | null
  contents: string | null
}

export function isConfigScope(value: unknown): value is ConfigScope {
  return typeof value === 'string' && (CONFIG_SCOPES as readonly string[]).includes(value)
}

export function isConfigModuleId(value: unknown): value is ConfigModuleId {
  return typeof value === 'string' && (CONFIG_MODULE_IDS as readonly string[]).includes(value)
}
