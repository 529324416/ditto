import {
  FILES_REF_PREFIX,
  filesProtocolUrl,
  filesRefPath,
  filesThumbnailKind,
  filesThumbnailProtocolUrl,
  flattenFilesEntries,
  type FilesEntry,
  type FilesFile,
  type FilesTree,
  type FilesTrashEntry
} from '@shared/files'

export type FilesIconKind =
  | 'folder'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'sheet'
  | 'doc'
  | 'archive'
  | 'code'
  | 'file'

export interface FilesBreadcrumb {
  id: string | null
  name: string
}

export interface FilesFolderOption {
  id: string
  name: string
  path: string
  depth: number
}

export interface FilesSelectionStat {
  folders: number
  files: number
  bytes: number
}

export function filesSizeLabel(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = size
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const digits = index === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[index]}`
}

export function filesDateLabel(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hour}:${minute}`
}

export function filesIconKind(entry: FilesEntry): FilesIconKind {  if (entry.kind === 'folder') return 'folder'
  const mime = entry.mime.toLowerCase()
  const ext = entry.ext.toLowerCase()
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (mime.includes('spreadsheet') || mime.includes('ms-excel') || ['xls', 'xlsx', 'csv'].includes(ext)) {
    return 'sheet'
  }
  if (mime.includes('word') || mime.includes('opendocument.text') || ['doc', 'docx', 'odt', 'rtf'].includes(ext)) {
    return 'doc'
  }
  if (
    mime.includes('zip') ||
    mime.includes('compressed') ||
    mime.includes('rar') ||
    mime.includes('tar') ||
    mime.includes('7z') ||
    ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(ext)
  ) {
    return 'archive'
  }
  if (
    ['js', 'ts', 'tsx', 'jsx', 'vue', 'css', 'scss', 'html', 'json', 'xml', 'yaml', 'yml', 'py', 'go', 'rs', 'java', 'sh', 'sql', 'md', 'markdown'].includes(ext)
  ) {
    return 'code'
  }
  return 'file'
}

export function filesKindLabel(entry: FilesEntry): string {
  const kind = filesIconKind(entry)
  if (kind === 'folder') return 'FOLDER'
  if (kind === 'image') return 'IMAGE'
  if (kind === 'video') return 'VIDEO'
  if (kind === 'audio') return 'AUDIO'
  if (kind === 'pdf') return 'PDF'
  if (kind === 'sheet') return 'SHEET'
  if (kind === 'doc') return 'DOCUMENT'
  if (kind === 'archive') return 'ARCHIVE'
  if (kind === 'code') return entry.ext ? entry.ext.toUpperCase() : 'CODE'
  return entry.ext ? entry.ext.toUpperCase() : 'FILE'
}

/**
 * Preview URL for the grid card / details panel. SVG stays direct (vector);
 * images, videos and PDFs go through the generated thumbnail cache.
 */
export function filesPreviewUrl(entry: FilesEntry): string | null {
  if (entry.kind !== 'file') return null
  const ext = entry.ext.toLowerCase()
  if (ext === 'svg') return filesProtocolUrl(entry.id)
  if (!filesThumbnailKind(entry.mime, ext)) return null
  if (entry.thumbnail !== true) return null
  return filesThumbnailProtocolUrl(entry.id, entry.hash ?? '')
}

export function filesChildrenAt(
  entries: readonly FilesEntry[],
  folderId: string | null
): FilesEntry[] {
  if (!folderId) return entries.slice()
  const folder = findFilesEntry(entries, folderId)
  return folder?.children?.slice() ?? []
}

export function findFilesEntry(
  entries: readonly FilesEntry[],
  id: string
): FilesEntry | null {
  for (const entry of entries) {
    if (entry.id === id) return entry
    if (entry.children) {
      const found = findFilesEntry(entry.children, id)
      if (found) return found
    }
  }
  return null
}

export function filesBreadcrumbs(
  entries: readonly FilesEntry[],
  folderId: string | null
): FilesBreadcrumb[] {
  const crumbs: FilesBreadcrumb[] = [{ id: null, name: 'Library' }]
  if (!folderId) return crumbs
  const path: FilesEntry[] = []
  const walk = (list: readonly FilesEntry[], trail: FilesEntry[]): boolean => {
    for (const entry of list) {
      if (entry.kind !== 'folder') continue
      const next = [...trail, entry]
      if (entry.id === folderId) {
        path.push(...next)
        return true
      }
      if (entry.children && walk(entry.children, next)) return true
    }
    return false
  }
  walk(entries, [])
  for (const folder of path) crumbs.push({ id: folder.id, name: folder.name })
  return crumbs
}

export function filesFolderOptions(entries: readonly FilesEntry[]): FilesFolderOption[] {
  const result: FilesFolderOption[] = []
  const walk = (list: readonly FilesEntry[], depth: number, prefix: string): void => {
    for (const entry of list) {
      if (entry.kind !== 'folder') continue
      const path = prefix ? `${prefix}/${entry.name}` : entry.name
      result.push({ id: entry.id, name: entry.name, path, depth })
      if (entry.children) walk(entry.children, depth + 1, path)
    }
  }
  walk(entries, 0, '')
  return result
}

export function filesSelectionStat(entries: readonly FilesEntry[]): FilesSelectionStat {
  let folders = 0
  let files = 0
  let bytes = 0
  for (const entry of flattenFilesEntries(entries)) {
    if (entry.kind === 'folder') folders += 1
    else {
      files += 1
      bytes += entry.size
    }
  }
  return { folders, files, bytes }
}

/** Project a stored manifest file into the tree-entry shape used by UI helpers. */
export function filesFileEntry(file: FilesFile, thumbnail = false): FilesEntry {
  return {
    id: file.id,
    kind: 'file',
    name: file.name,
    parentId: file.folderId,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
    size: file.size,
    ext: file.ext,
    mime: file.mime,
    hash: file.hash,
    tier: file.tier,
    uploadedAt: file.uploadedAt,
    thumbnail
  }
}

export function filesRefLabel(file: FilesEntry | FilesFile): string {
  if ('kind' in file && file.kind === 'folder') return ''
  return filesRefPath({ id: file.id, ext: file.ext })
}

export function filesSearchHint(query: string): string {
  const value = query.trim()
  return value ? `SEARCH / ${value.toUpperCase()}` : 'LIBRARY'
}

export function filesTrashTitle(entry: FilesTrashEntry): string {
  if (entry.kind === 'folder') {
    return entry.folders[0]?.name ?? entry.files[0]?.name ?? 'Folder'
  }
  return entry.files[0]?.name ?? entry.folders[0]?.name ?? 'Empty entry'
}

export function filesTrashDetail(entry: FilesTrashEntry): string {
  const files = entry.files.length
  const folders = entry.folders.length
  if (entry.kind === 'file') return filesizeLine(entry.files[0]?.size ?? 0)
  return `${folders} folder${folders === 1 ? '' : 's'} / ${files} file${files === 1 ? '' : 's'}`
}

function filesizeLine(size: number): string {
  return filesSizeLabel(size)
}

export function filesTrashCount(entries: readonly FilesTrashEntry[]): number {
  let count = 0
  for (const entry of entries) count += entry.files.length + entry.folders.length
  return count
}

export function filesItemLabel(count: number): string {
  return `${count} ${count === 1 ? 'ITEM' : 'ITEMS'}`
}

export function filesRefPrefix(): string {
  return FILES_REF_PREFIX
}

export function filesEmptyTree(): FilesTree {
  return { entries: [], totalFiles: 0, totalBytes: 0 }
}
