import { reactive } from 'vue'
import { findFilesEntry } from '@shared/files'
import {
  mediaViewerItem,
  type MediaViewerItem,
  type MediaViewerRequest
} from '@shared/media'

/**
 * Tool-layer media viewer state.
 *
 * The viewer is app-global, like the Notice queue and the FilePicker: any module
 * can call `openMediaViewer` with a stable file id. Missing metadata (a Notes
 * reference only stores `files/ref/<id>.<ext>`) is resolved from the Files
 * manifest here so the viewer never reaches into a module store.
 */
export interface MediaViewerState {
  open: boolean
  loading: boolean
  item: MediaViewerItem | null
  error: string | null
}

export const state = reactive<MediaViewerState>({
  open: false,
  loading: false,
  item: null,
  error: null
})

let sequence = 0

function applyItem(item: MediaViewerItem): void {
  state.item = item
  state.error = null
  state.loading = false
}

/**
 * Open the viewer for one file. Callers from the Files page already have the
 * full entry; Notes passes an id + extension and the name / size arrive from the
 * manifest a moment later.
 */
export function openMediaViewer(request: MediaViewerRequest): void {
  const id = ++sequence
  const item = mediaViewerItem(request)
  state.open = true
  state.error = null
  state.item = item
  state.loading = Boolean(item && !item.name)

  if (!item) {
    state.loading = false
    state.error = 'This file type cannot be previewed in the media viewer.'
    return
  }
  if (item.name) return

  void hydrateItem(id, request.fileId)
}

async function hydrateItem(id: number, fileId: string): Promise<void> {
  try {
    const bridge = window.ditto?.files
    if (!bridge) {
      if (id === sequence) state.loading = false
      return
    }
    const tree = await bridge.list()
    if (id !== sequence) return
    const entry = findFilesEntry(tree.entries, fileId)
    if (!entry || entry.kind !== 'file') {
      state.loading = false
      return
    }
    const next = mediaViewerItem({
      fileId: entry.id,
      name: entry.name,
      mime: entry.mime,
      ext: entry.ext,
      size: entry.size
    })
    if (next) applyItem(next)
    else state.loading = false
  } catch (error) {
    if (id === sequence) {
      state.loading = false
      console.warn('[ditto] media viewer metadata unavailable', error)
    }
  }
}

export function closeMediaViewer(): void {
  sequence += 1
  state.open = false
  state.loading = false
  state.item = null
  state.error = null
}
