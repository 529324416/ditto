import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, nativeTheme } from 'electron'
import { sanitizeSettings, type AppSettings } from '../shared/settings'

let settingsFilePath = ''
let currentSettings: AppSettings = sanitizeSettings(null)

function persist(): void {
  if (!settingsFilePath) return
  writeFileSync(settingsFilePath, JSON.stringify(currentSettings, null, 2), 'utf8')
}

export function initSettings(): AppSettings {
  const userDataPath = app.getPath('userData')
  mkdirSync(userDataPath, { recursive: true })
  settingsFilePath = join(userDataPath, 'settings.json')

  try {
    const raw = readFileSync(settingsFilePath, 'utf8')
    currentSettings = sanitizeSettings(JSON.parse(raw) as Partial<AppSettings>)
  } catch {
    currentSettings = sanitizeSettings(null)
    persist()
  }

  nativeTheme.themeSource = currentSettings.mode
  return currentSettings
}

export function getSettings(): AppSettings {
  return currentSettings
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  currentSettings = sanitizeSettings({ ...currentSettings, ...patch })
  nativeTheme.themeSource = currentSettings.mode
  persist()
  return currentSettings
}
