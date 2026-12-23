import type { Editor } from '@tiptap/core'
import type { FilesEntry, FilesFile } from '@shared/files'
import {
  filesExtension,
  filesRefPath,
  guessFilesMime,
  parseFilesRefPath
} from '@shared/files'
import { escapeMarkdownAlt, escapeMarkdownLabel } from '@renderer/views/notes/extensions/fileMarkdown'
import { notify } from '@renderer/stores/notices'

export interface MediaFile {
  id: string
  name: string
  ext: string
  mime: string
}

export type MediaKind = 'image' | 'video' | 'file'

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg'])
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'])

const META_TYPE = 'application/x-ditto-files-meta'
const ID_TYPE = 'application/x-ditto-files'
const CANVAS_CLIPBOARD_MARKER = /^<!--ditto-canvas:[0-9a-z]+-->$/i

function toMediaFile(file: FilesFile | FilesEntry): MediaFile | null {
  if ('kind' in file && file.kind !== 'file') return null
  if (!file.id || !file.name) return null
  const ext = (file.ext ?? filesExtension(file.name)).toLowerCase()
  return {
    id: file.id,
    name: file.name,
    ext,
    mime: file.mime || guessFilesMime(ext)
  }
}

function flattenFiles(entries: readonly FilesEntry[]): FilesEntry[] {
  const result: FilesEntry[] = []
  const walk = (list: readonly FilesEntry[]): void => {
    for (const entry of list) {
      if (entry.kind === 'folder') {
        if (entry.children) walk(entry.children)
        continue
      }
      result.push(entry)
    }
  }
  walk(entries)
  return result
}

async function findFilesByIds(ids: readonly string[]): Promise<Map<string, MediaFile>> {
  const wanted = new Set(ids)
  const found = new Map<string, MediaFile>()
  if (wanted.size === 0) return found
  const tree = await window.ditto?.files?.list()
  if (!tree) return found
  for (const entry of flattenFiles(tree.entries)) {
    if (!wanted.has(entry.id)) continue
    const file = toMediaFile(entry)
    if (file) found.set(file.id, file)
  }
  return found
}

function parseMeta(value: string): MediaFile[] {
  if (!value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    const list = Array.isArray(parsed) ? parsed : [parsed]
    const files: MediaFile[] = []
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue
      const record = entry as Record<string, unknown>
      if (typeof record.id !== 'string' || typeof record.name !== 'string') continue
      const ext =
        typeof record.ext === 'string'
          ? record.ext
          : filesExtension(record.name)
      files.push({
        id: record.id,
        name: record.name,
        ext: ext.toLowerCase(),
        mime:
          typeof record.mime === 'string' && record.mime
            ? record.mime
            : guessFilesMime(ext)
      })
    }
    return files
  } catch {
    return []
  }
}

function refsInText(value: string): string[] {
  const refs: string[] = []
  for (const line of value.split(/\r?\n/)) {
    const id = parseFilesRefPath(line)
    if (id) refs.push(line.trim())
  }
  return refs
}

/**
 * True when the clipboard's plain text is only `files/ref` lines, optionally
 * with the marker written by a Canvas image-card copy. WYSIWYG resolves these
 * through `hasMediaTransfer`; SOURCE uses this stricter check so it can turn
 * the refs into Markdown instead of pasting them as raw text.
 */
export function isMediaRefClipboardText(data: DataTransfer | null): boolean {
  if (!data) return false
  const lines = (data.getData('text/plain') ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return false
  let refs = 0
  for (const line of lines) {
    if (CANVAS_CLIPBOARD_MARKER.test(line)) continue
    if (!parseFilesRefPath(line)) return false
    refs += 1
  }
  return refs > 0
}

async function resolveTextRefs(value: string): Promise<MediaFile[]> {
  const refs = refsInText(value)
  if (refs.length === 0) return []
  const ids = refs
    .map((ref) => parseFilesRefPath(ref))
    .filter((id): id is string => Boolean(id))
  const known = await findFilesByIds(ids)
  return refs
    .map((ref) => {
      const id = parseFilesRefPath(ref)
      if (!id) return null
      const existing = known.get(id)
      if (existing) return existing
      const ext = filesExtension(ref).toLowerCase()
      return {
        id,
        name: ref.slice(ref.lastIndexOf('/') + 1),
        ext,
        mime: guessFilesMime(ext)
      } satisfies MediaFile
    })
    .filter((file): file is MediaFile => Boolean(file))
}

async function importDroppedFiles(data: DataTransfer): Promise<MediaFile[]> {
  const dropped = Array.from(data.files ?? [])
  if (dropped.length === 0) return []
  const paths: string[] = []
  for (const file of dropped) {
    try {
      const path = window.ditto?.files?.pathForFile(file) ?? ''
      if (path) paths.push(path)
    } catch {
      // Clipboard-only images have no host path; they are not imported here.
    }
  }
  if (paths.length === 0) return []
  const result = await window.ditto!.files.importPaths(paths, null, 'hidden')
  return result.files.map((file) => toMediaFile(file)).filter((file): file is MediaFile => Boolean(file))
}

function dedupe(files: readonly MediaFile[]): MediaFile[] {
  const seen = new Set<string>()
  return files.filter((file) => {
    if (seen.has(file.id)) return false
    seen.add(file.id)
    return true
  })
}

/** True for Files drags, OS file drags and a copied `files/ref` line. */
export function hasMediaTransfer(data: DataTransfer | null): boolean {
  if (!data) return false
  const types = Array.from(data.types ?? [])
  if (types.some((type) => type.toLowerCase() === 'files')) {
    // Clipboard bitmaps (screenshots) have a File entry but no host path; they
    // use the dedicated clipboard-image import instead of this path-based path.
    const files = Array.from(data.files ?? [])
    return files.some((file) => {
      try {
        return Boolean(window.ditto?.files?.pathForFile(file))
      } catch {
        return false
      }
    })
  }
  if (types.includes(META_TYPE) || types.includes(ID_TYPE)) return true
  if (types.includes('text/plain') && refsInText(data.getData('text/plain')).length > 0) {
    return true
  }
  return false
}

/** Clipboard bitmaps / copied web images have an image File but no host path. */
export function hasClipboardImage(data: DataTransfer | null): boolean {
  if (!data) return false
  return Array.from(data.files ?? []).some((file) => {
    if (!file.type.toLowerCase().startsWith('image/')) return false
    try {
      return !window.ditto?.files?.pathForFile(file)
    } catch {
      return true
    }
  })
}

/**
 * The system clipboard bitmap is imported into Files first, then inserted as a
 * normal `files/ref` image. This keeps Notes content-addressable and avoids
 * embedding base64 data URLs in Markdown.
 */
export async function importClipboardImageFiles(): Promise<MediaFile[]> {
  let result
  try {
    result = await window.ditto?.files?.importClipboardImage?.('hidden')
  } catch (error) {
    notify({
      level: 'error',
      title: 'CLIPBOARD IMAGE IMPORT FAILED',
      message:
        error instanceof Error ? error.message : 'Could not import the clipboard image.',
      source: 'NOTES'
    })
    return []
  }
  if (!result) {
    notify({
      level: 'error',
      title: 'CLIPBOARD IMAGE IMPORT FAILED',
      message: 'Clipboard image import is unavailable.',
      source: 'NOTES'
    })
    return []
  }
  const files = result.files
    .map((file) => ({
      id: file.id,
      name: file.name,
      ext: file.ext,
      mime: file.mime
    }))
    .filter((file): file is MediaFile => Boolean(file.id && file.name))
  if (files.length === 0) {
    notify({
      level: 'error',
      title: 'CLIPBOARD IMAGE IMPORT FAILED',
      message: result.skipped.join('; ') || 'Clipboard does not contain an image.',
      source: 'NOTES'
    })
  }
  return files
}

export async function insertClipboardImage(editor: Editor): Promise<boolean> {
  const files = await importClipboardImageFiles()
  if (files.length === 0) return false
  for (const file of files) {
    editor.chain().focus().insertContent(mediaNodeContent(file)).run()
  }
  return true
}

export async function resolveMediaFiles(data: DataTransfer | null): Promise<MediaFile[]> {
  if (!data) return []
  const fromMeta = dedupe(parseMeta(data.getData(META_TYPE)))
  if (fromMeta.length > 0) return fromMeta

  const id = data.getData(ID_TYPE)
  if (id) {
    const found = await findFilesByIds([id])
    const file = found.get(id)
    if (file) return [file]
  }

  const fromText = dedupe(await resolveTextRefs(data.getData('text/plain')))
  if (fromText.length > 0) return fromText

  return dedupe(await importDroppedFiles(data))
}

export function mediaKind(file: MediaFile): MediaKind {
  if (file.mime.startsWith('image/') || IMAGE_EXTENSIONS.has(file.ext)) return 'image'
  if (file.mime.startsWith('video/') || VIDEO_EXTENSIONS.has(file.ext)) return 'video'
  return 'file'
}

export function mediaRef(file: MediaFile): string {
  return filesRefPath(file)
}

export function mediaMarkdown(files: readonly MediaFile[]): string {
  return files
    .map((file) => {
      const ref = mediaRef(file)
      switch (mediaKind(file)) {
        case 'image':
          return `![${escapeMarkdownAlt(file.name)}](${ref})`
        case 'video':
          return `\`\`\`ditto-video\n${ref}\n\`\`\``
        default:
          return `[${escapeMarkdownLabel(file.name)}](${ref})`
      }
    })
    .join('\n\n')
}

export function mediaNodeContent(file: MediaFile): Record<string, unknown> {
  const ref = mediaRef(file)
  switch (mediaKind(file)) {
    case 'image':
      return { type: 'fileImage', attrs: { src: ref, alt: file.name, title: null } }
    case 'video':
      return { type: 'fileVideo', attrs: { src: ref, title: null } }
    default:
      return {
        type: 'text',
        text: file.name,
        marks: [{ type: 'link', attrs: { href: ref } }]
      }
  }
}

/**
 * Shared Tiptap insertion path for the Notes editor and the Canvas card editor.
 * `position` is an optional ProseMirror drop position.
 */
export async function insertTransferredMedia(
  editor: Editor,
  data: DataTransfer | null,
  position?: number
): Promise<boolean> {
  let files: MediaFile[] = []
  try {
    files = await resolveMediaFiles(data)
  } catch (error) {
    notify({
      level: 'error',
      title: 'MEDIA IMPORT FAILED',
      message: error instanceof Error ? error.message : 'Could not import the dropped media.',
      source: 'NOTES'
    })
    return false
  }
  if (files.length === 0) return false

  if (typeof position === 'number' && Number.isFinite(position)) {
    try {
      editor.chain().focus().setTextSelection(position).run()
    } catch {
      editor.commands.focus()
    }
  }
  for (const file of files) {
    editor.chain().focus().insertContent(mediaNodeContent(file)).run()
  }
  return true
}
