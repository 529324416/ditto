import type { CanvasEdge, CanvasNode } from './canvas'

/**
 * One in-session card clipboard shared by every mounted canvas. NotesView keys
 * the canvas view by active path, so a per-component copy would be lost when
 * the user switches files; this module keeps copy / paste working across
 * canvases in the same app session.
 *
 * The payload stays in memory. Only `token` is written to the OS clipboard, so
 * a paste can tell "this came from a Ditto card copy" apart from unrelated
 * external text / media.
 */
export interface CanvasNodeClipboard {
  token: string
  path: string
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  /**
   * The payload was created without a `clipboardData` event (menu copy /
   * duplicate), so the OS clipboard has no matching token and keyboard paste
   * has to fall back to the in-memory snapshot.
   */
  tokenless: boolean
}

let current: CanvasNodeClipboard | null = null

export function readCanvasClipboard(): CanvasNodeClipboard | null {
  return current
}

export function writeCanvasClipboard(value: CanvasNodeClipboard): void {
  current = value
}
