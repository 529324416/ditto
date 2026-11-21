import { filesProtocolUrl, parseFilesRefPath } from '@shared/files'
import { notify } from '@renderer/stores/notices'

export type NotesClipboardMediaKind = 'image' | 'video'

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The media could not be copied'
}

/**
 * The clipboard only takes raster image data, so every image format Files
 * supports is decoded by Chromium and re-encoded as PNG at its natural size.
 * `ditto-file` answers with CORS headers, which keeps the canvas origin-clean.
 */
async function imageToPng(fileId: string): Promise<Uint8Array | null> {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.decoding = 'sync'
  image.src = filesProtocolUrl(fileId)
  try {
    await image.decode()
  } catch {
    return null
  }
  const width = image.naturalWidth
  const height = image.naturalHeight
  if (!width || !height) return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(image, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png')
  )
  if (!blob) return null
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * Copy a Notes media block to the OS clipboard: images become a PNG bitmap,
 * videos are handed over as a real file (file-drop list) so Explorer and chat
 * clients receive the video itself instead of an unreadable Ditto reference.
 */
export async function copyNotesMedia(
  ref: string,
  kind: NotesClipboardMediaKind
): Promise<boolean> {
  const fileId = parseFilesRefPath(ref)
  const bridge = window.ditto?.clipboard
  if (!fileId || !bridge) {
    notify({
      level: 'error',
      title: 'COPY FAILED',
      message: 'Media is unavailable',
      source: 'NOTES'
    })
    return false
  }
  try {
    let copied = false
    if (kind === 'image') {
      const png = await imageToPng(fileId)
      if (!png) throw new Error('The image could not be decoded')
      copied = await bridge.writeImage(png)
    } else {
      copied = await bridge.writeFiles([fileId])
    }
    if (!copied) throw new Error('The system clipboard rejected the media')
    notify({
      level: 'success',
      title: kind === 'image' ? 'IMAGE COPIED' : 'VIDEO COPIED',
      source: 'NOTES'
    })
    return true
  } catch (error) {
    notify({
      level: 'error',
      title: 'COPY FAILED',
      message: messageOf(error),
      source: 'NOTES'
    })
    return false
  }
}
