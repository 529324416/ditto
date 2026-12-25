import type { PdfExcerptData } from '@shared/notes-pdf-excerpt'

/**
 * A Markdown excerpt asks the containing Notes window to focus its source PDF.
 * The window that owns a matching PDF panel calls `preventDefault()`; the node
 * view can then tell whether a request was handled without knowing panel state.
 */
export const PDF_EXCERPT_LOCATE_EVENT = 'ditto:pdf-excerpt-locate'

export type PdfExcerptLocateEvent = CustomEvent<PdfExcerptData>

export function requestPdfExcerptLocate(data: PdfExcerptData): boolean {
  if (typeof window === 'undefined') return false
  const event = new CustomEvent<PdfExcerptData>(PDF_EXCERPT_LOCATE_EVENT, {
    detail: data,
    cancelable: true
  })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

export function onPdfExcerptLocate(
  handler: (event: PdfExcerptLocateEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined
  const listener = (event: Event): void => {
    handler(event as PdfExcerptLocateEvent)
  }
  window.addEventListener(PDF_EXCERPT_LOCATE_EVENT, listener)
  return () => window.removeEventListener(PDF_EXCERPT_LOCATE_EVENT, listener)
}
