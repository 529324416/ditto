import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { dialog } from 'electron'
import type { OpenDialogOptions } from 'electron'
import builtinCatalog from '../../../icons.json'
import {
  ICON_ID_PATTERN,
  MAX_ICON_SVG_BYTES,
  iconKeywords,
  iconNameFromId,
  normalizeIconName,
  normalizeIconTint,
  sanitizeIconSvg,
  type IconImportResult,
  type IconMeta
} from '../../shared/icons'

interface UserIconEntry {
  id: string
  name: string
  keywords: string[]
  createdAt: string
  updatedAt: string
  bytes: number
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function byteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8')
}

function sanitizeUserEntry(raw: unknown): UserIconEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (typeof value.id !== 'string' || !ICON_ID_PATTERN.test(value.id)) return null
  if (!value.id.startsWith('user-')) return null
  const name = normalizeIconName(value.name, iconNameFromId(value.id))
  const keywords = Array.isArray(value.keywords)
    ? value.keywords.filter((word): word is string => typeof word === 'string').slice(0, 24)
    : iconKeywords(name)
  return {
    id: value.id,
    name,
    keywords,
    createdAt: isTimestamp(value.createdAt) ? value.createdAt : new Date().toISOString(),
    updatedAt: isTimestamp(value.updatedAt) ? value.updatedAt : new Date().toISOString(),
    bytes: typeof value.bytes === 'number' && value.bytes >= 0 ? value.bytes : 0
  }
}

function sanitizeAndTint(raw: string): string | null {
  const sanitized = sanitizeIconSvg(raw)
  return sanitized.ok ? normalizeIconTint(sanitized.svg) : null
}

/**
 * Icon library tool.
 *
 * - built-in catalog: the bundled `icons.json` (Lucide), read-only
 * - user library: `<userData>/icons/<id>.svg` plus `index.json`, app-global
 *
 * Every SVG is sanitized before it is stored and again when it is read, so a
 * hand-edited file on disk cannot smuggle scripts into the renderer.
 */
export class IconLibrary {
  private readonly root: string
  private readonly indexFile: string
  private readonly builtin = new Map<string, string>()
  private readonly builtinMeta: IconMeta[] = []
  private readonly builtinSanitized = new Map<string, string>()
  private userIndex: UserIconEntry[] = []
  private initialized = false

  constructor(options: { userDataPath: string }) {
    this.root = join(options.userDataPath, 'icons')
    this.indexFile = join(this.root, 'index.json')
    const catalog = builtinCatalog as Record<string, string>
    for (const id of Object.keys(catalog)) {
      if (!ICON_ID_PATTERN.test(id)) continue
      const svg = catalog[id]
      if (typeof svg !== 'string') continue
      this.builtin.set(id, svg)
      const name = iconNameFromId(id)
      this.builtinMeta.push({
        id,
        name,
        keywords: iconKeywords(name, id),
        source: 'builtin',
        createdAt: null,
        bytes: byteLength(svg)
      })
    }
  }

  async list(): Promise<IconMeta[]> {
    await this.initialize()
    return [...this.builtinMeta, ...this.userIndex.map((entry) => this.toMeta(entry))]
  }

  async read(id: string): Promise<string | null> {
    if (typeof id !== 'string' || !ICON_ID_PATTERN.test(id)) return null
    const builtin = this.builtin.get(id)
    if (builtin !== undefined) {
      const cached = this.builtinSanitized.get(id)
      if (cached) return cached
      const svg = sanitizeAndTint(builtin)
      if (!svg) return null
      this.builtinSanitized.set(id, svg)
      return svg
    }

    await this.initialize()
    const entry = this.userIndex.find((candidate) => candidate.id === id)
    if (!entry) return null
    return this.readUserSvg(entry)
  }

  async readMany(ids: string[]): Promise<Record<string, string>> {
    const result: Record<string, string> = {}
    const unique = [...new Set(ids.filter((id) => typeof id === 'string'))]
    for (const id of unique) {
      const svg = await this.read(id)
      if (svg) result[id] = svg
    }
    return result
  }

  async importFile(): Promise<IconImportResult> {
    const options: OpenDialogOptions = {
      title: 'Add icon',
      properties: ['openFile'],
      filters: [{ name: 'SVG icon', extensions: ['svg'] }]
    }
    const picked = await dialog.showOpenDialog(options)
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }

    const filePath = picked.filePaths[0]
    try {
      const info = await stat(filePath)
      if (!info.isFile()) return { error: 'Selected path is not a file' }
      if (info.size > MAX_ICON_SVG_BYTES) {
        return { error: `Icon is larger than ${Math.round(MAX_ICON_SVG_BYTES / 1024)} KB` }
      }
      const svg = await readFile(filePath, 'utf8')
      const name = basename(filePath, extname(filePath))
      return await this.importSvg(svg, name)
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not read the icon file' }
    }
  }

  async importSvg(svg: string, name?: string): Promise<IconImportResult> {
    await this.initialize()
    const prepared = sanitizeAndTint(svg)
    if (!prepared) {
      const sanitized = sanitizeIconSvg(svg)
      return { error: sanitized.ok ? 'Could not prepare the icon' : sanitized.error }
    }

    const id = `user-${randomUUID()}`
    const displayName = normalizeIconName(name, 'Custom icon')
    const now = new Date().toISOString()
    const entry: UserIconEntry = {
      id,
      name: displayName,
      keywords: iconKeywords(displayName),
      createdAt: now,
      updatedAt: now,
      bytes: byteLength(prepared)
    }

    try {
      await mkdir(this.root, { recursive: true })
      await this.writeIconFile(id, prepared)
      this.userIndex.push(entry)
      await this.writeIndex()
      return { meta: this.toMeta(entry) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not save the icon' }
    }
  }

  async rename(id: string, name: string): Promise<IconImportResult> {
    await this.initialize()
    const entry = this.userIndex.find((candidate) => candidate.id === id)
    if (!entry) return { error: 'Only user icons can be renamed' }
    entry.name = normalizeIconName(name, entry.name)
    entry.keywords = iconKeywords(entry.name)
    entry.updatedAt = new Date().toISOString()
    await this.writeIndex()
    return { meta: this.toMeta(entry) }
  }

  async remove(id: string): Promise<boolean> {
    await this.initialize()
    const index = this.userIndex.findIndex((candidate) => candidate.id === id)
    if (index < 0) return false
    this.userIndex.splice(index, 1)
    await rm(this.iconFile(id), { force: true })
    await this.writeIndex()
    this.builtinSanitized.delete(id)
    return true
  }

  private toMeta(entry: UserIconEntry): IconMeta {
    return {
      id: entry.id,
      name: entry.name,
      keywords: entry.keywords,
      source: 'user',
      createdAt: entry.createdAt,
      bytes: entry.bytes
    }
  }

  private iconFile(id: string): string {
    return join(this.root, `${id}.svg`)
  }

  private async initialize(): Promise<void> {
    if (this.initialized) return
    await mkdir(this.root, { recursive: true })
    this.userIndex = await this.readIndex()
    this.initialized = true
  }

  private async readIndex(): Promise<UserIconEntry[]> {
    try {
      const raw = await readFile(this.indexFile, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return await this.rebuildIndex()
      const entries: UserIconEntry[] = []
      const seen = new Set<string>()
      for (const value of parsed) {
        const entry = sanitizeUserEntry(value)
        if (!entry || seen.has(entry.id)) continue
        seen.add(entry.id)
        entries.push(entry)
      }
      return entries
    } catch {
      return await this.rebuildIndex()
    }
  }

  private async rebuildIndex(): Promise<UserIconEntry[]> {
    const names = await readdir(this.root).catch(() => [] as string[])
    const entries: UserIconEntry[] = []
    for (const fileName of names) {
      if (!fileName.endsWith('.svg')) continue
      const id = fileName.slice(0, -'.svg'.length)
      if (!id.startsWith('user-') || !ICON_ID_PATTERN.test(id)) continue
      const filePath = this.iconFile(id)
      try {
        const info = await stat(filePath)
        if (!info.isFile()) continue
        const svg = await readFile(filePath, 'utf8')
        const sanitized = sanitizeIconSvg(svg)
        if (!sanitized.ok) continue
        const name = iconNameFromId(id)
        entries.push({
          id,
          name,
          keywords: iconKeywords(name),
          createdAt: info.mtime.toISOString(),
          updatedAt: info.mtime.toISOString(),
          bytes: byteLength(sanitized.svg)
        })
      } catch {
        // Unreadable files are ignored; the index is rebuilt from what is valid.
      }
    }
    this.userIndex = entries
    await this.writeIndex()
    return entries
  }

  private async readUserSvg(entry: UserIconEntry): Promise<string | null> {
    try {
      const info = await stat(this.iconFile(entry.id))
      if (!info.isFile() || info.size > MAX_ICON_SVG_BYTES) return null
      const raw = await readFile(this.iconFile(entry.id), 'utf8')
      return sanitizeAndTint(raw)
    } catch {
      return null
    }
  }

  private async writeIconFile(id: string, svg: string): Promise<void> {
    const target = this.iconFile(id)
    const temp = `${target}.${randomUUID()}.tmp`
    await writeFile(temp, svg, 'utf8')
    await rename(temp, target)
  }

  private async writeIndex(): Promise<void> {
    await mkdir(this.root, { recursive: true })
    const payload = JSON.stringify(this.userIndex, null, 2)
    const temp = `${this.indexFile}.${randomUUID()}.tmp`
    await writeFile(temp, payload, 'utf8')
    try {
      await copyFile(this.indexFile, `${this.indexFile}.bak`)
    } catch {
      // A missing previous index is expected on first write.
    }
    await rename(temp, this.indexFile)
  }
}
