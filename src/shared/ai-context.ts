/** Editor context published by the renderer for AI tools. */

export type AiNoteContextMode = 'wysiwyg' | 'source' | 'canvas'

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
}

export interface AiNotesEditRequest {
  requestId: string
  path: string
  /** Defaults to replace; insert puts `new` at the current selection. */
  kind?: 'replace' | 'insert'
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
