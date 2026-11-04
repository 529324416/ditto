import {
  filesExtension,
  filesProtocolUrl,
  filesThumbnailProtocolUrl,
  guessFilesMime,
  parseFilesRefPath
} from '@shared/files'
import type { DOMOutputSpec } from '@tiptap/pm/model'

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
 * Hover action shared by the image / video nodes. The actual opening is handled
 * by the Notes editor click handler, which reads `data-file-ref` from the
 * wrapping `.notes-media` node and asks the tool-layer media viewer to open it.
 */
export function mediaExpandButtonSpec(): DOMOutputSpec {
  return [
    'button',
    {
      type: 'button',
      class: 'notes-media__expand',
      'data-media-viewer': 'expand',
      contenteditable: 'false',
      'aria-label': 'Open in media viewer',
      title: 'Open in media viewer'
    },
    [
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        viewBox: '0 0 24 24',
        width: '14',
        height: '14',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.8',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true'
      },
      ['path', { d: 'M15 3h6v6' }],
      ['path', { d: 'M9 21H3v-6' }],
      ['path', { d: 'M21 3l-7 7' }],
      ['path', { d: 'M3 21l7-7' }]
    ],
    ['span', { class: 'notes-media__expand-label' }, 'EXPAND']
  ]
}

/**
 * Invisible hit target placed over Chromium's native video fullscreen button.
 * The native controls live in a closed shadow root, so the only reliable way to
 * make that icon open the Media Viewer is a transparent sibling above it. The
 * visible custom EXPAND button stays available at the top-right.
 */
export function mediaFullscreenHotspotSpec(): DOMOutputSpec {
  return [
    'button',
    {
      type: 'button',
      class: 'notes-media__fullscreen-hotspot',
      'data-media-viewer': 'expand',
      contenteditable: 'false',
      tabindex: '-1',
      'aria-hidden': 'true',
      title: 'Open in media viewer'
    }
  ]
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
