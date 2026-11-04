/**
 * Tool-layer media viewer contract.
 *
 * The media viewer is a shared tool surface (a sibling of the FilePicker /
 * Icon Pool / AI Console), not part of the Files or Notes modules. It renders
 * workspace assets through the existing `ditto-file://` protocol and never owns
 * workspace data. Callers only pass a stable file id plus optional metadata;
 * anything unknown is resolved from the Files manifest by the renderer store.
 */

import {
  filesExtension,
  filesProtocolUrl,
  filesRefPath,
  guessFilesMime,
  isFilesId
} from './files'

export type MediaViewerKind = 'image' | 'video' | 'audio'

export interface MediaViewerRequest {
  fileId: string
  name?: string
  mime?: string
  ext?: string
  size?: number
}

export interface MediaViewerItem {
  fileId: string
  name: string
  mime: string
  ext: string
  size: number | null
  kind: MediaViewerKind
}

const IMAGE_EXTENSIONS = new Set([
  'avif',
  'bmp',
  'gif',
  'ico',
  'jpeg',
  'jpg',
  'png',
  'svg',
  'webp'
])

const VIDEO_EXTENSIONS = new Set([
  'avi',
  'm4v',
  'mkv',
  'mov',
  'mp4',
  'mpeg',
  'mpg',
  'ogv',
  'webm',
  'wmv'
])

const AUDIO_EXTENSIONS = new Set([
  'aac',
  'flac',
  'm4a',
  'mp3',
  'oga',
  'ogg',
  'opus',
  'wav'
])

/**
 * Decide whether the media viewer can render a file. MIME is authoritative when
 * the Files manifest knows it; the extension is a fallback for imports whose
 * MIME was not recognised and for Notes references that only carry a path.
 */
export function mediaViewerKind(mime: string, ext: string): MediaViewerKind | null {
  const type = String(mime ?? '').trim().toLowerCase()
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('video/')) return 'video'
  if (type.startsWith('audio/')) return 'audio'

  const suffix = String(ext ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '')
  if (IMAGE_EXTENSIONS.has(suffix)) return 'image'
  if (VIDEO_EXTENSIONS.has(suffix)) return 'video'
  if (AUDIO_EXTENSIONS.has(suffix)) return 'audio'
  return null
}

export function mediaViewerKindLabel(kind: MediaViewerKind): string {
  if (kind === 'image') return 'IMAGE'
  if (kind === 'video') return 'VIDEO'
  return 'AUDIO'
}

/** Normalise a caller request into the item shape the viewer renders. */
export function mediaViewerItem(request: MediaViewerRequest): MediaViewerItem | null {
  if (!isFilesId(request.fileId)) return null
  const ext = String(request.ext ?? filesExtension(request.name ?? ''))
    .trim()
    .toLowerCase()
    .replace(/^\./, '')
  const mime = String(request.mime ?? '').trim() || guessFilesMime(ext)
  const kind = mediaViewerKind(mime, ext)
  if (!kind) return null
  return {
    fileId: request.fileId,
    name: String(request.name ?? '').trim(),
    mime,
    ext,
    size:
      typeof request.size === 'number' && Number.isFinite(request.size) && request.size >= 0
        ? Math.floor(request.size)
        : null,
    kind
  }
}

/** Rendering URL for the asset; the main process resolves it against the workspace. */
export function mediaViewerSource(fileId: string): string {
  return filesProtocolUrl(fileId)
}

/** Workspace-relative reference shown in the viewer footer. */
export function mediaViewerRef(item: Pick<MediaViewerItem, 'fileId' | 'ext'>): string {
  return filesRefPath({ id: item.fileId, ext: item.ext })
}

/** Shared byte label used by the viewer footer (`12.4 MB`). */
export function mediaViewerSizeLabel(size: number | null): string {
  if (size === null || !Number.isFinite(size) || size <= 0) return '0 B'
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
