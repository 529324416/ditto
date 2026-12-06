import { reactive, ref } from 'vue'
import type { AiPdfSelection } from '@shared/ai-context'

/**
 * Live PDF reader state reported by each panel.
 *
 * The Notes view publishes this to the AI context so the model knows which PDF
 * and which page the user is reading, plus the current text selection. State is
 * keyed by panel id: the same PDF may be open twice with different pages.
 */
export interface NotesPdfViewState {
  panelId: string
  fileId: string
  title: string
  page: number
  pageCount: number
  focused: boolean
  selection: AiPdfSelection | null
  updatedAt: number
}

export const notesPdfViews = reactive<Record<string, NotesPdfViewState>>({})
export const notesPdfViewRevision = ref(0)

type PdfViewPatch = Partial<Omit<NotesPdfViewState, 'panelId' | 'updatedAt'>>

export function updateNotesPdfView(panelId: string, patch: PdfViewPatch): void {
  if (!panelId) return
  const current = notesPdfViews[panelId]
  notesPdfViews[panelId] = {
    panelId,
    fileId: current?.fileId ?? '',
    title: current?.title ?? '',
    page: current?.page ?? 1,
    pageCount: current?.pageCount ?? 0,
    focused: current?.focused ?? false,
    selection: current?.selection ?? null,
    ...patch,
    updatedAt: Date.now()
  }
  notesPdfViewRevision.value += 1
}

export function removeNotesPdfView(panelId: string): void {
  if (!panelId || !notesPdfViews[panelId]) return
  delete notesPdfViews[panelId]
  notesPdfViewRevision.value += 1
}
