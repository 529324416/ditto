import {
  filesExtension,
  filesProtocolUrl,
  filesThumbnailProtocolUrl,
  guessFilesMime,
  parseFilesRefPath
} from '@shared/files'

export function fileRefId(ref: unknown): string | null {
  return typeof ref === 'string' ? parseFilesRefPath(ref) : null
}

export function fileRefExt(ref: unknown): string {
  return typeof ref === 'string' ? filesExtension(ref) : ''
}

export function fileRefMime(ref: unknown): string {
  return guessFilesMime(fileRefExt(ref))
}

export function fileRefName(ref: unknown): string {
  if (typeof ref !== 'string' || !ref) return 'Attached file'
  const parts = ref.split('/')
  return parts[parts.length - 1] || 'Attached file'
}

export function fileRefThumbnail(ref: unknown): string | null {
  const id = fileRefId(ref)
  if (!id) return null
  const ext = fileRefExt(ref)
  if (ext === 'svg') return filesProtocolUrl(id)
  return filesThumbnailProtocolUrl(id, '')
}

export function fileRefSource(ref: unknown): string | null {
  const id = fileRefId(ref)
  return id ? filesProtocolUrl(id) : null
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'])

export function isVideoRef(ref: unknown): boolean {
  return Boolean(fileRefId(ref)) && VIDEO_EXTENSIONS.has(fileRefExt(ref))
}

/**
 * Remove Ditto's empty video fences left by the old zero-length video bug.
 * Valid `ditto-video` blocks are preserved verbatim.
 */
export function stripEmptyVideoBlocks(markdown: string): string {
  return markdown
    .replace(/```ditto-video[^\n]*\r?\n([\s\S]*?)```/g, (match, body: string) =>
      body.trim() ? match : ''
    )
    .replace(/\n{3,}/g, '\n\n')
}

export function escapeMarkdownAlt(value: unknown): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\]/g, '\\]')
    .replace(/\r?\n/g, ' ')
}

export function escapeMarkdownLabel(value: unknown): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
}

export function escapeHtmlAttribute(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
