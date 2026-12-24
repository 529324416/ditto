import {
  CONFIG_FORMAT,
  CONFIG_FORMAT_VERSION,
  isConfigModuleId,
  isConfigScope,
  type ConfigAppSnapshot,
  type ConfigBundle,
  type ConfigEnvelope,
  type ConfigModuleId,
  type ConfigModuleSnapshot,
  type ConfigScope,
  type ConfigStudioPalette,
  type ConfigWorkerSnapshot
} from '@shared/config'
import { sanitizeAiConfig, isAiProviderId, type AiConfig } from '@shared/ai'
import {
  sanitizeAiConfigureDocument,
  type AiConfigure
} from '@shared/ai-configure'
import {
  sanitizeWorkerConfigDocument,
  WORKER_DEFINITIONS,
  type WorkerConfigDocument
} from '@shared/workers'
import { sanitizeSettings } from '@shared/settings'
import { AVAILABLE_THEME_IDS, isColorMode, isThemeId } from '@shared/theme'
import { flushNotesStore } from '@renderer/features/notes/store'
import { flushTodoStore } from '@renderer/features/todo/store'
import { hydrateStudioColors, STUDIO_COLORS_KEY } from './studio-colors'

export const TECHWEAR_BACKDROP_KEY = 'ditto:techwear:backdrop'
export const CONFIG_IMPORT_NOTICE_KEY = 'ditto:config:import-notice'

/** Machine-local preference keys included in each module bundle. */
export const CONFIG_MODULE_KEYS: Record<ConfigModuleId, readonly string[]> = {
  notes: [
    'ditto:notes:editor',
    'ditto:notes:canvas-settings',
    'ditto:notes:mode',
    'ditto:notes:last-code-language',
    'ditto:notes:tree-width',
    'ditto:notes:tree-collapsed',
    'ditto:notes:wide-mode',
    'ditto:notes:outline-side',
    'ditto:notes:outline-enabled'
  ],
  tasks: ['ditto:tasks:flow-prefs', 'ditto:tasks:flow-project'],
  files: ['ditto:files:view']
}

/**
 * Keys older profiles may still contain. They are accepted so an existing
 * export keeps importing, but they are never written by a current export.
 * `ditto:tasks:browse-mode` moved into the Workspace Tasks document.
 */
const CONFIG_MODULE_LEGACY_KEYS: Record<ConfigModuleId, readonly string[]> = {
  notes: [],
  tasks: ['ditto:tasks:browse-mode'],
  files: []
}

const JSON_PREFERENCE_KEYS = new Set([
  'ditto:notes:editor',
  'ditto:notes:canvas-settings',
  'ditto:notes:outline-enabled',
  'ditto:tasks:flow-prefs'
])

const MAX_PREFERENCE_LENGTH = 2 * 1024 * 1024
const MAX_WALLPAPER_DATA_URL = 45_000_000
const MAX_WALLPAPER_BYTES = 30 * 1024 * 1024
const MAX_BACKDROP_DATA_URL = 5_500_000
const MAX_BACKDROP_BYTES = 5 * 1024 * 1024

export class ConfigImportError extends Error {}

function invalid(reason: string): never {
  throw new ConfigImportError(`INVALID CONFIG DATA · ${reason}`)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function dataUrlBytes(value: string): number {
  const comma = value.indexOf(',')
  if (comma < 0) return 0
  const base64 = value.slice(comma + 1).replace(/\s/g, '')
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding)
}

function validImageDataUrl(
  value: unknown,
  maxLength: number,
  maxBytes: number
): value is string {
  return (
    typeof value === 'string' &&
    value.length <= maxLength &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value) &&
    dataUrlBytes(value) > 0 &&
    dataUrlBytes(value) <= maxBytes
  )
}

function readTechwearBackdrop(): { dataUrl: string; name: string } | null {
  try {
    const raw = localStorage.getItem(TECHWEAR_BACKDROP_KEY)
    if (!raw) return null
    const parsed = asRecord(JSON.parse(raw))
    if (!validImageDataUrl(parsed.dataUrl, MAX_BACKDROP_DATA_URL, MAX_BACKDROP_BYTES)) return null
    return {
      dataUrl: parsed.dataUrl,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : 'CUSTOM BACKDROP'
    }
  } catch {
    return null
  }
}

const STUDIO_HEX_PATTERN = /^#[0-9a-f]{6}$/i

function sanitizeStudioPalette(value: unknown): ConfigStudioPalette | null {
  const raw = asRecord(value)
  const palette: ConfigStudioPalette = {}
  for (const mode of ['dark', 'light'] as const) {
    const colors = asRecord(raw[mode])
    const primary = typeof colors.primary === 'string' ? colors.primary : ''
    const accent = typeof colors.accent === 'string' ? colors.accent : ''
    const secondary = typeof colors.secondary === 'string' ? colors.secondary : ''
    if (
      STUDIO_HEX_PATTERN.test(primary) &&
      STUDIO_HEX_PATTERN.test(accent) &&
      STUDIO_HEX_PATTERN.test(secondary)
    ) {
      palette[mode] = {
        primary: primary.toLowerCase(),
        accent: accent.toLowerCase(),
        secondary: secondary.toLowerCase()
      }
    }
  }
  return Object.keys(palette).length > 0 ? palette : null
}

function readStudioColors(): ConfigStudioPalette | null {
  try {
    const raw = localStorage.getItem(STUDIO_COLORS_KEY)
    if (!raw) return null
    return sanitizeStudioPalette(JSON.parse(raw))
  } catch {
    return null
  }
}

async function collectAppSnapshot(): Promise<ConfigAppSnapshot> {
  const bridge = window.ditto
  if (!bridge) invalid('The app bridge is unavailable.')
  const settings = await bridge.settings.get()
  const wallpaper = await bridge.wallpaper.get()
  return {
    settings,
    wallpaper,
    techwearBackdrop: readTechwearBackdrop(),
    studioColors: readStudioColors()
  }
}

async function collectWorkerSnapshot(): Promise<ConfigWorkerSnapshot> {
  const bridge = window.ditto
  if (!bridge) invalid('The app bridge is unavailable.')
  const [snapshot, ai, configures] = await Promise.all([
    bridge.workers.getSnapshot(),
    bridge.ai.getConfig(),
    bridge.aiConfigures.list()
  ])
  return { workers: snapshot.config, ai, configures }
}

function collectModuleSnapshot(id: ConfigModuleId): ConfigModuleSnapshot {
  const preferences: Record<string, string> = {}
  for (const key of CONFIG_MODULE_KEYS[id]) {
    const value = localStorage.getItem(key)
    if (value !== null) preferences[key] = value
  }
  return { preferences }
}

function moduleBundle(id: ConfigModuleId): ConfigBundle {
  return { modules: { [id]: collectModuleSnapshot(id) } }
}

async function buildBundle(scope: ConfigScope): Promise<ConfigBundle> {
  if (scope === 'all') {
    return {
      app: await collectAppSnapshot(),
      workers: await collectWorkerSnapshot(),
      modules: {
        notes: collectModuleSnapshot('notes'),
        tasks: collectModuleSnapshot('tasks'),
        files: collectModuleSnapshot('files')
      }
    }
  }
  if (scope === 'app') return { app: await collectAppSnapshot() }
  if (scope === 'workers') return { workers: await collectWorkerSnapshot() }
  if (isConfigModuleId(scope)) return moduleBundle(scope)
  return invalid('Unknown configuration scope.')
}

function timestamp(): string {
  const date = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}`
}

export interface ConfigExportOutcome {
  canceled: boolean
  filePath: string | null
}

export async function exportConfigScope(scope: ConfigScope): Promise<ConfigExportOutcome> {
  const bridge = window.ditto
  if (!bridge) throw new Error('CONFIG EXPORT IS UNAVAILABLE IN THIS PREVIEW')
  const data = await buildBundle(scope)
  const envelope: ConfigEnvelope = {
    format: CONFIG_FORMAT,
    version: CONFIG_FORMAT_VERSION,
    scope,
    exportedAt: new Date().toISOString(),
    data
  }
  const fileName = `ditto-config-${scope}-${timestamp()}.json`
  return bridge.config.exportFile(fileName, JSON.stringify(envelope))
}

function readAppSnapshot(value: unknown): ConfigAppSnapshot {
  const raw = asRecord(value)
  const settingsRaw = asRecord(raw.settings)
  if (!isThemeId(settingsRaw.themeId) || !AVAILABLE_THEME_IDS.includes(settingsRaw.themeId)) {
    invalid('app.settings.themeId')
  }
  if (!isColorMode(settingsRaw.mode)) invalid('app.settings.mode')
  const settings = sanitizeSettings(settingsRaw)
  if (settings.themeId !== settingsRaw.themeId || settings.mode !== settingsRaw.mode) {
    invalid('app.settings.mode')
  }

  const wallpaperRaw = asRecord(raw.wallpaper)
  const wallpaperDataUrl = wallpaperRaw.dataUrl
  if (
    wallpaperDataUrl !== null &&
    !validImageDataUrl(wallpaperDataUrl, MAX_WALLPAPER_DATA_URL, MAX_WALLPAPER_BYTES)
  ) {
    invalid('app.wallpaper.dataUrl')
  }
  const wallpaperName =
    typeof wallpaperRaw.name === 'string' ? wallpaperRaw.name.slice(0, 260) : null

  const backdropRaw = raw.techwearBackdrop
  let techwearBackdrop: ConfigAppSnapshot['techwearBackdrop'] = null
  if (backdropRaw !== null && backdropRaw !== undefined) {
    const backdrop = asRecord(backdropRaw)
    if (!validImageDataUrl(backdrop.dataUrl, MAX_BACKDROP_DATA_URL, MAX_BACKDROP_BYTES)) {
      invalid('app.techwearBackdrop')
    }
    techwearBackdrop = {
      dataUrl: backdrop.dataUrl,
      name: typeof backdrop.name === 'string' ? backdrop.name.slice(0, 120) : 'CUSTOM BACKDROP'
    }
  }

  const studioRaw = raw.studioColors
  let studioColors: ConfigStudioPalette | null = null
  if (studioRaw !== null && studioRaw !== undefined) {
    const studioRecord = asRecord(studioRaw)
    if ('dark' in studioRecord || 'light' in studioRecord) {
      studioColors = sanitizeStudioPalette(studioRaw)
      if (!studioColors) invalid('app.studioColors')
    }
  }

  return {
    settings,
    wallpaper: { dataUrl: wallpaperDataUrl ?? null, name: wallpaperName },
    techwearBackdrop,
    studioColors
  }
}

function readWorkerSnapshot(value: unknown): ConfigWorkerSnapshot {
  const raw = asRecord(value)
  const workersRaw = asRecord(raw.workers)
  if (typeof workersRaw.schemaVersion !== 'number' || !raw.workers) {
    invalid('workers.workers')
  }
  const workers = sanitizeWorkerConfigDocument(raw.workers) as WorkerConfigDocument

  const aiRaw = asRecord(raw.ai)
  if (
    !isAiProviderId(aiRaw.activeProvider) ||
    !aiRaw.providers ||
    typeof aiRaw.providers !== 'object' ||
    Array.isArray(aiRaw.providers)
  ) {
    invalid('workers.ai')
  }
  const ai = sanitizeAiConfig(raw.ai) as AiConfig

  let configures: AiConfigure[] | undefined
  if (raw.configures !== undefined) {
    if (!Array.isArray(raw.configures) || raw.configures.length === 0) {
      invalid('workers.configures')
    }
    const document = sanitizeAiConfigureDocument({ configures: raw.configures })
    if (document.configures.length !== raw.configures.length) {
      invalid('workers.configures')
    }
    configures = document.configures
  }

  return { workers, ai, ...(configures ? { configures } : {}) }
}

function readModuleSnapshot(id: ConfigModuleId, value: unknown): ConfigModuleSnapshot {
  const raw = asRecord(value)
  const preferencesRaw = asRecord(raw.preferences)
  const allowed = new Set([...CONFIG_MODULE_KEYS[id], ...CONFIG_MODULE_LEGACY_KEYS[id]])
  const preferences: Record<string, string> = {}

  for (const [key, value] of Object.entries(preferencesRaw)) {
    if (!allowed.has(key)) invalid(`modules.${id}.preferences.key`)
    if (typeof value !== 'string') invalid(`modules.${id}.preferences.value`)
    if (value.length > MAX_PREFERENCE_LENGTH) invalid(`modules.${id}.preferences.value`)
    if (JSON_PREFERENCE_KEYS.has(key)) {
      try {
        JSON.parse(value)
      } catch {
        invalid(`modules.${id}.preferences.${key}`)
      }
    }
    preferences[key] = value
  }

  return { preferences }
}

function requireSection<T>(value: T | undefined, label: string): T {
  if (value === undefined || value === null) invalid(label)
  return value
}

function readBundle(scope: ConfigScope, value: unknown): ConfigBundle {
  const raw = asRecord(value)
  const bundle: ConfigBundle = {}

  if (scope === 'all' || scope === 'app') {
    bundle.app = readAppSnapshot(requireSection(raw.app, 'app'))
  }
  if (scope === 'all' || scope === 'workers') {
    bundle.workers = readWorkerSnapshot(requireSection(raw.workers, 'workers'))
  }
  if (scope === 'all') {
    const modules = asRecord(raw.modules)
    bundle.modules = {
      notes: readModuleSnapshot('notes', requireSection(modules.notes, 'modules.notes')),
      tasks: readModuleSnapshot('tasks', requireSection(modules.tasks, 'modules.tasks')),
      files: readModuleSnapshot('files', requireSection(modules.files, 'modules.files'))
    }
  } else if (isConfigModuleId(scope)) {
    const modules = asRecord(raw.modules)
    bundle.modules = {
      [scope]: readModuleSnapshot(scope, requireSection(modules[scope], `modules.${scope}`))
    }
  }

  return bundle
}

function applyModulePreferences(id: ConfigModuleId, snapshot: ConfigModuleSnapshot): void {
  for (const key of CONFIG_MODULE_KEYS[id]) localStorage.removeItem(key)
  const written = new Set(CONFIG_MODULE_KEYS[id])
  for (const [key, value] of Object.entries(snapshot.preferences)) {
    if (written.has(key)) localStorage.setItem(key, value)
  }
}

async function applyBundle(bundle: ConfigBundle): Promise<void> {
  const bridge = window.ditto
  if (!bridge) invalid('The app bridge is unavailable.')

  if (bundle.app) {
    // Wallpaper first: if its data is rejected, no theme / mode is written.
    if (bundle.app.wallpaper.dataUrl) {
      await bridge.wallpaper.apply(
        bundle.app.wallpaper.dataUrl,
        bundle.app.wallpaper.name
      )
    } else {
      await bridge.wallpaper.clear()
    }
    await bridge.settings.update(bundle.app.settings)
    if (bundle.app.techwearBackdrop) {
      localStorage.setItem(
        TECHWEAR_BACKDROP_KEY,
        JSON.stringify(bundle.app.techwearBackdrop)
      )
    } else {
      localStorage.removeItem(TECHWEAR_BACKDROP_KEY)
    }
    if (bundle.app.studioColors) {
      localStorage.setItem(STUDIO_COLORS_KEY, JSON.stringify(bundle.app.studioColors))
    } else {
      localStorage.removeItem(STUDIO_COLORS_KEY)
    }
    hydrateStudioColors()
  }

  if (bundle.workers) {
    await bridge.ai.updateConfig(bundle.workers.ai)
    if (bundle.workers.configures) {
      await bridge.aiConfigures.replace(bundle.workers.configures)
    }
    for (const definition of WORKER_DEFINITIONS) {
      const config = bundle.workers.workers.workers[definition.id]
      if (config) await bridge.workers.updateConfig(definition.id, config)
    }
  }

  if (bundle.modules) {
    for (const id of ['notes', 'tasks', 'files'] as const) {
      const snapshot = bundle.modules[id]
      if (snapshot) applyModulePreferences(id, snapshot)
    }
  }
}

export interface ConfigImportOutcome {
  canceled: boolean
  scope: ConfigScope
  filePath: string | null
}

/**
 * Opens one configuration file, validates the requested section and applies it.
 * Any structural problem throws `ConfigImportError` before anything is written.
 */
export async function importConfigScope(scope: ConfigScope): Promise<ConfigImportOutcome> {
  const bridge = window.ditto
  if (!bridge) throw new ConfigImportError('CONFIG IMPORT IS UNAVAILABLE IN THIS PREVIEW')

  const picked = await bridge.config.importFile()
  if (picked.canceled || !picked.contents) {
    return { canceled: true, scope, filePath: null }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(picked.contents.replace(/^\uFEFF/, ''))
  } catch {
    invalid('The file is not valid JSON.')
  }
  const envelope = asRecord(parsed)
  if (envelope.format !== CONFIG_FORMAT) invalid('Unknown configuration format.')
  if (envelope.version !== CONFIG_FORMAT_VERSION) invalid('Unsupported configuration version.')
  if (!isConfigScope(envelope.scope)) invalid('Unknown configuration scope.')
  const fileScope = envelope.scope
  if (fileScope !== scope && fileScope !== 'all' && scope !== 'all') {
    invalid(`This file contains ${fileScope} configuration.`)
  }
  if (scope === 'all' && fileScope !== 'all') {
    invalid('A single-section file cannot be imported as the full configuration.')
  }

  const bundle = readBundle(scope, envelope.data)
  await applyBundle(bundle)

  // Flush pending workspace writes before the reload, so applying preferences
  // never costs an unsaved Notes / Tasks edit.
  await Promise.allSettled([flushNotesStore(), flushTodoStore()])

  sessionStorage.setItem(
    CONFIG_IMPORT_NOTICE_KEY,
    JSON.stringify({ scope, filePath: picked.filePath ?? '' })
  )
  // Module stores and Worker snapshots are created at boot; reload so every
  // imported preference is read through its normal hydration path.
  window.location.reload()
  return { canceled: false, scope, filePath: picked.filePath }
}

export interface ConfigImportNotice {
  scope: ConfigScope
  filePath: string
}

export function takeConfigImportNotice(): ConfigImportNotice | null {
  try {
    const raw = sessionStorage.getItem(CONFIG_IMPORT_NOTICE_KEY)
    if (!raw) return null
    sessionStorage.removeItem(CONFIG_IMPORT_NOTICE_KEY)
    const parsed = JSON.parse(raw) as Partial<ConfigImportNotice>
    if (!isConfigScope(parsed.scope)) return null
    return {
      scope: parsed.scope,
      filePath: typeof parsed.filePath === 'string' ? parsed.filePath : ''
    }
  } catch {
    return null
  }
}
