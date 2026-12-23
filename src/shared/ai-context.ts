/** Editor context published by the renderer for AI tools. */

export type AiNoteContextMode = 'wysiwyg' | 'source' | 'canvas' | 'timeline'

export interface AiOpenNote {
  path: string
  name: string
}

export interface AiActiveNoteContext {
  path: string
  name: string
  mode: AiNoteContextMode
  dirty: boolean
  /** Current markdown draft; capped by the main process. */
  draft: string
}

export interface AiContextUpdate {
  workspaceId: string
  active: AiActiveNoteContext | null
  openNotes: readonly AiOpenNote[]
  /** PDF panels the reader currently shows, most relevant first. */
  pdfs?: readonly AiOpenPdf[]
}

export interface AiPdfSelection {
  /** Selected text; capped by the renderer and re-capped by the main process. */
  text: string
  /** 1-based page the selection starts on. */
  page: number
  /** 1-based page the selection ends on; equals `page` inside one page. */
  pageEnd: number
}

export interface AiOpenPdf {
  /** Files content-addressed id; immutable for the same bytes. */
  fileId: string
  title: string
  /** 1-based page currently at the top of the reader. */
  page: number
  pageCount: number
  /** Latest page change / focus time, used to pick "the PDF being read". */
  updatedAt: number
  /** True while a PDF panel is the focused panel. */
  focused: boolean
  /** Text highlighted in the viewer right now, or null. */
  selection: AiPdfSelection | null
}

export const AI_CONTEXT_MAX_OPEN_PDFS = 4
export const AI_CONTEXT_MAX_PDF_SELECTION_CHARS = 4000

/* PDF page text / image requests: main asks the renderer, which owns pdf.js. */

export interface AiPdfReadRequest {
  requestId: string
  kind: 'read'
  fileId: string
  /** 1-based first page. */
  page: number
  /** Number of pages to read (1-4). */
  pages: number
}

export interface AiPdfImageRequest {
  requestId: string
  kind: 'image'
  fileId: string
  /** 1-based page. */
  page: number
  /** Longest edge of the rendered image in px. */
  maxSize: number
}

export type AiPdfRequest = AiPdfReadRequest | AiPdfImageRequest

export interface AiPdfPageText {
  page: number
  text: string
  /** False when the page has no usable text layer (likely a scan). */
  hasText: boolean
}

export interface AiPdfReadResult {
  requestId: string
  kind: 'read'
  ok: boolean
  error?: string
  title?: string
  pageCount?: number
  pages?: AiPdfPageText[]
  /** True when any requested page had no text layer. */
  scanned?: boolean
  /** True when the text hit the per-call cap. */
  truncated?: boolean
}

export interface AiPdfImageResult {
  requestId: string
  kind: 'image'
  ok: boolean
  error?: string
  data?: Uint8Array
  mimeType?: string
  name?: string
}

export type AiPdfResponse = AiPdfReadResult | AiPdfImageResult

export const AI_PDF_MAX_PAGES_PER_READ = 4
export const AI_PDF_MAX_PAGE_CHARS = 6000
export const AI_PDF_MAX_TOTAL_CHARS = 10000
export const AI_PDF_MAX_IMAGE_EDGE = 2000
export const AI_PDF_MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const AI_PDF_MIN_TEXT_CHARS = 24

export interface AiNotesEditRequest {
  requestId: string
  path: string
  /**
   * Defaults to replace. `insert` puts `new` at the current selection.
   * `canvas` replaces the whole JSON Canvas document (old/new are JSON text).
   * `content` replaces the whole Markdown document (old is the expected text).
   */
  kind?: 'replace' | 'insert' | 'canvas' | 'timeline' | 'content'
  old: string
  new: string
}

export interface AiNotesEditResult {
  requestId: string
  ok: boolean
  error?: string
  /** Updated markdown after a successful editor-side replacement. */
  content?: string
}

export const AI_CONTEXT_MAX_DRAFT_BYTES = 5 * 1024 * 1024
export const AI_CONTEXT_MAX_OPEN_NOTES = 20
