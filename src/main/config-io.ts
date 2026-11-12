import { stat, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, dialog } from 'electron'
import type { ConfigExportResult, ConfigImportPickResult } from '../shared/config'

/** A config export can embed a 30 MB wallpaper as base64 plus module prefs. */
const MAX_CONFIG_BYTES = 80 * 1024 * 1024

function configFileName(defaultName: string): string {
  const safe = defaultName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim()
  return safe.toLowerCase().endsWith('.json') ? safe : `${safe || 'ditto-config'}.json`
}

export async function exportConfigFile(
  defaultName: unknown,
  contents: unknown
): Promise<ConfigExportResult> {
  if (typeof contents !== 'string' || contents.length === 0) {
    throw new Error('The configuration export is empty.')
  }
  if (Buffer.byteLength(contents, 'utf8') > MAX_CONFIG_BYTES) {
    throw new Error('The configuration export is too large (80 MB limit).')
  }

  const result = await dialog.showSaveDialog({
    title: 'Export Ditto configuration',
    defaultPath: join(app.getPath('documents'), configFileName(String(defaultName ?? ''))),
    filters: [
      { name: 'Ditto configuration', extensions: ['json'] },
      { name: 'All files', extensions: ['*'] }
    ]
  })
  if (result.canceled || !result.filePath) return { canceled: true, filePath: null }

  await writeFile(result.filePath, contents, 'utf8')
  return { canceled: false, filePath: result.filePath }
}

export async function importConfigFile(): Promise<ConfigImportPickResult> {
  const result = await dialog.showOpenDialog({
    title: 'Import Ditto configuration',
    properties: ['openFile'],
    filters: [
      { name: 'Ditto configuration', extensions: ['json'] },
      { name: 'All files', extensions: ['*'] }
    ]
  })
  if (result.canceled || !result.filePaths[0]) {
    return { canceled: true, filePath: null, contents: null }
  }

  const filePath = result.filePaths[0]
  const info = await stat(filePath)
  if (!info.isFile()) throw new Error('The selected path is not a file.')
  if (info.size > MAX_CONFIG_BYTES) {
    throw new Error('The configuration file is too large (80 MB limit).')
  }

  const contents = await readFile(filePath, 'utf8')
  return { canceled: false, filePath, contents }
}
