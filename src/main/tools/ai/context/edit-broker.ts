import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type {
  AiNotesEditRequest,
  AiNotesEditResult
} from '../../../../shared/ai-context'
import { IPC_CHANNELS } from '../../../../shared/ipc'
import type { AiContextBroker } from './broker'

const EDIT_TIMEOUT_MS = 30_000

interface PendingEdit {
  resolve: (result: AiNotesEditResult) => void
  timer: ReturnType<typeof setTimeout>
  webContentsId: number
  path: string
}

/**
 * Main → renderer editor replacement.
 *
 * A replacement must run inside the active Tiptap / CodeMirror instance so it
 * lands in the editor's undo stack. If the note is not open in an editor, the
 * caller falls back to a disk write.
 */
export class AiNotesEditBroker {
  private readonly context: AiContextBroker
  private readonly pending = new Map<string, PendingEdit>()

  constructor(context: AiContextBroker) {
    this.context = context
  }

  async apply(
    path: string,
    oldText: string,
    newText: string
  ): Promise<AiNotesEditResult> {
    const requestId = randomUUID()
    if (!oldText) {
      return { requestId, ok: false, error: 'The old text is empty.' }
    }
    const target = this.context.findActive(path)
    if (!target) {
      return { requestId, ok: false, error: 'The note is not open in an editor.' }
    }
    return await this.request(target, requestId, path, oldText, newText, 'replace')
  }

  /**
   * Replaces the whole JSON Canvas document inside the active canvas view. The
   * renderer verifies `oldText` against its current serialized document and
   * records the change in the canvas undo history.
   */
  async applyCanvas(
    path: string,
    oldText: string,
    newText: string
  ): Promise<AiNotesEditResult> {
    const requestId = randomUUID()
    if (!oldText) {
      return { requestId, ok: false, error: 'The old canvas text is empty.' }
    }
    if (!newText) {
      return { requestId, ok: false, error: 'The new canvas text is empty.' }
    }
    const target = this.context.findActive(path)
    if (!target) {
      return { requestId, ok: false, error: 'The canvas is not open in an editor.' }
    }
    return await this.request(target, requestId, path, oldText, newText, 'canvas')
  }

  /**
   * Replaces the whole Timeline document inside the active Timeline view. The
   * renderer verifies `oldText` against its current serialized document before
   * applying; Timeline AI tools only append records.
   */
  async applyTimeline(
    path: string,
    oldText: string,
    newText: string
  ): Promise<AiNotesEditResult> {
    const requestId = randomUUID()
    if (!oldText) {
      return { requestId, ok: false, error: 'The old timeline text is empty.' }
    }
    if (!newText) {
      return { requestId, ok: false, error: 'The new timeline text is empty.' }
    }
    const target = this.context.findActive(path)
    if (!target) {
      return { requestId, ok: false, error: 'The timeline is not open in an editor.' }
    }
    return await this.request(target, requestId, path, oldText, newText, 'timeline')
  }

  /**
   * Replaces the whole Markdown document inside the active editor. The
   * renderer compares `oldText` with its current markdown before applying, so a
   * concurrent user edit becomes a conflict instead of being overwritten.
   */
  async applyContent(
    path: string,
    oldText: string,
    newText: string
  ): Promise<AiNotesEditResult> {
    const requestId = randomUUID()
    const target = this.context.findActive(path)
    if (!target) {
      return { requestId, ok: false, error: 'The note is not open in an editor.' }
    }
    return await this.request(target, requestId, path, oldText, newText, 'content')
  }

  /** Inserts Markdown at the current cursor of the most recently active note. */
  async insert(text: string): Promise<AiNotesEditResult> {
    const requestId = randomUUID()
    if (!text) {
      return { requestId, ok: false, error: 'The inserted text is empty.' }
    }
    const target = this.context.findLatestActive()
    if (!target) {
      return { requestId, ok: false, error: 'No Markdown note is open in an editor.' }
    }
    return await this.request(
      target,
      requestId,
      target.context.path,
      '',
      text,
      'insert'
    )
  }

  private async request(
    target: ReturnType<AiContextBroker['findActive']>,
    requestId: string,
    path: string,
    oldText: string,
    newText: string,
    kind: 'replace' | 'insert' | 'canvas' | 'timeline' | 'content'
  ): Promise<AiNotesEditResult> {
    if (!target) {
      return { requestId, ok: false, error: 'The note is not open in an editor.' }
    }
    if (target.webContents.isDestroyed()) {
      return { requestId, ok: false, error: 'The editor window is no longer available.' }
    }

    const request: AiNotesEditRequest = { requestId, path, kind, old: oldText, new: newText }
    return await new Promise<AiNotesEditResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        resolve({ requestId, ok: false, error: 'The editor did not respond in time.' })
      }, EDIT_TIMEOUT_MS)

      this.pending.set(requestId, {
        resolve,
        timer,
        webContentsId: target.webContents.id,
        path
      })
      try {
        target.webContents.send(IPC_CHANNELS.aiNotesEditRequest, request)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(requestId)
        resolve({
          requestId,
          ok: false,
          error: error instanceof Error ? error.message : 'Could not reach the editor.'
        })
      }
    })
  }

  handleResult(sender: WebContents, input: unknown): void {
    if (!input || typeof input !== 'object') return
    const raw = input as Record<string, unknown>
    const requestId = typeof raw.requestId === 'string' ? raw.requestId : ''
    const pending = this.pending.get(requestId)
    if (!pending || pending.webContentsId !== sender.id) return

    clearTimeout(pending.timer)
    this.pending.delete(requestId)
    const result: AiNotesEditResult = {
      requestId,
      ok: raw.ok === true,
      error: typeof raw.error === 'string' ? raw.error.slice(0, 600) : undefined,
      content: typeof raw.content === 'string' ? raw.content : undefined
    }
    if (result.ok && result.content !== undefined) {
      this.context.patchDraft(sender.id, pending.path, result.content)
    }
    pending.resolve(result)
  }

  cancelAll(message = 'The editor context changed.'): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.resolve({ requestId, ok: false, error: message })
    }
    this.pending.clear()
  }

  dispose(): void {
    this.cancelAll('The AI runtime was closed.')
  }
}
