import { basename, extname } from 'node:path'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, dialog } from 'electron'
import type { WallpaperState } from '../shared/ipc'

const MAX_WALLPAPER_BYTES = 30 * 1024 * 1024
const MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp'
}

let wallpaperFilePath = ''
let storedPath: string | null = null

function ensureStore(): void {
  if (wallpaperFilePath) return
  const userData = app.getPath('userData')
  mkdirSync(userData, { recursive: true })
  wallpaperFilePath = join(userData, 'wallpaper.json')
  try {
    const parsed = JSON.parse(readFileSync(wallpaperFilePath, 'utf8')) as { path?: unknown }
    storedPath = typeof parsed.path === 'string' ? parsed.path : null
  } catch {
    storedPath = null
  }
}

function persist(): void {
  ensureStore()
  writeFileSync(wallpaperFilePath, JSON.stringify({ path: storedPath }, null, 2), 'utf8')
}

function readStoredWallpaper(): WallpaperState {
  ensureStore()
  if (!storedPath) return { dataUrl: null, name: null }

  try {
    const stat = statSync(storedPath)
    if (!stat.isFile() || stat.size > MAX_WALLPAPER_BYTES) {
      return { dataUrl: null, name: null }
    }
    const extension = extname(storedPath).toLowerCase()
    const mime = MIME_BY_EXTENSION[extension]
    if (!mime) return { dataUrl: null, name: null }

    const buffer = readFileSync(storedPath)
    return {
      dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
      name: basename(storedPath)
    }
  } catch {
    return { dataUrl: null, name: null }
  }
}

export function getWallpaper(): WallpaperState {
  return readStoredWallpaper()
}

export async function chooseWallpaper(): Promise<WallpaperState> {
  const result = await dialog.showOpenDialog({
    title: 'Choose a wallpaper',
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] },
      { name: 'All files', extensions: ['*'] }
    ]
  })

  if (result.canceled || !result.filePaths[0]) return readStoredWallpaper()

  const selected = result.filePaths[0]
  const extension = extname(selected).toLowerCase()
  if (!MIME_BY_EXTENSION[extension]) {
    throw new Error('Unsupported wallpaper format. Use PNG, JPG, JPEG or WEBP.')
  }

  const stat = statSync(selected)
  if (stat.size > MAX_WALLPAPER_BYTES) {
    throw new Error('Wallpaper is too large. The limit is 30 MB.')
  }

  storedPath = selected
  persist()
  return readStoredWallpaper()
}

export function clearWallpaper(): WallpaperState {
  storedPath = null
  persist()
  return { dataUrl: null, name: null }
}
