import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type {
  DittoCliNotesBridgeRequest,
  DittoCliNotesBridgeResult
} from '../../../shared/cli'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { DittoCliError } from './errors'

const REQUEST_TIMEOUT_MS = 30_000

export interface CliNotesOpenSnapshot {
  open: boolean
  content?: string
  conflict?: boolean
  missing?: boolean
}

export interface CliNotesApplySnapshot {
  ok: boolean
  reason?: 'not-open' | 'conflict' | 'missing' | 'changed' | 'save-failed'
}

type NotesBridgePayload =
  | { operation: 'read-open'; path: string }
  | { operation: 'apply-open'; path: string; expected: string; content: string }

interface PendingNotesQuery {
  resolve: (result: DittoCliNotesBridgeResult) => void
  timer: ReturnType<typeof setTimeout>
  webContentsId: number
}

export interface CliNotesBrokerOptions {
  getWorkspaceId: () => string | null
  getWebContents: () => WebContents | null
}

/**
 * Main → renderer Notes document query / apply.
 *
 * Notes panels keep their drafts in the renderer store. The CLI must read those
 * drafts instead of a possibly older file on disk and, when editing, must apply
 * through the open document so every panel and editor sees the new content.
 */
export class CliNotesBroker {
  private readonly pending = new Map<string, PendingNotesQuery>()

  constructor(private readonly options: CliNotesBrokerOptions) {}

  async readOpen(path: string): Promise<CliNotesOpenSnapshot> {
    const result = await this.send({ operation: 'read-open', path })
    return {
      open: result.open === true,
      ...(typeof result.content === 'string' ? { content: result.content } : {}),
      ...(result.conflict === true ? { conflict: true } : {}),
      ...(result.missing === true ? { missing: true } : {})
    }
  }

  async applyOpen(
    path: string,
    expected: string,
    content: string
  ): Promise<CliNotesApplySnapshot> {
    const result = await this.send({
      operation: 'apply-open',
      path,
      expected,
      content
    })
    if (result.ok) return { ok: true }
    if (result.reason) return { ok: false, reason: result.reason }
    return { ok: false }
  }

  handleResult(sender: WebContents, input: unknown): void {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return
    const raw = input as Record<string, unknown>
    const requestId = typeof raw.requestId === 'string' ? raw.requestId : ''
    const pending = this.pending.get(requestId)
    if (!pending || pending.webContentsId !== sender.id) return
    clearTimeout(pending.timer)
    this.pending.delete(requestId)
    const error =
      raw.ok === true
        ? undefined
        : raw.error && typeof raw.error === 'object' && !Array.isArray(raw.error)
          ? raw.error
          : { code: 'NOTES_QUERY_FAILED', message: 'Could not reach the open Notes documents.' }
    const reason =
      raw.reason === 'not-open' ||
      raw.reason === 'conflict' ||
      raw.reason === 'missing' ||
      raw.reason === 'changed' ||
      raw.reason === 'save-failed'
        ? raw.reason
        : undefined
    pending.resolve({
      requestId,
      ok: raw.ok === true,
      ...(raw.ok === true
        ? {
            open: raw.open === true,
            ...(typeof raw.content === 'string' ? { content: raw.content } : {}),
            ...(raw.conflict === true ? { conflict: true } : {}),
            ...(raw.missing === true ? { missing: true } : {})
          }
        : {
            ...(reason ? { reason } : {}),
            ...(error ? { error: error as DittoCliNotesBridgeResult['error'] } : {})
          })
    })
  }

  cancelAll(message = 'The Notes query was cancelled.'): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.resolve({
        requestId,
        ok: false,
        error: { code: 'WORKSPACE_CHANGED', message }
      })
    }
    this.pending.clear()
  }

  dispose(): void {
    this.cancelAll('The Local Server stopped.')
  }

  private async send(payload: NotesBridgePayload): Promise<DittoCliNotesBridgeResult> {
    const workspaceId = this.options.getWorkspaceId()
    if (!workspaceId) {
      throw new DittoCliError('NO_WORKSPACE', 'No workspace is open in Ditto.', 409)
    }
    const contents = this.options.getWebContents()
    if (!contents || contents.isDestroyed()) {
      throw new DittoCliError(
        'RENDERER_UNAVAILABLE',
        'The Ditto main window is not available.',
        503
      )
    }
    const requestId = randomUUID()
    const request: DittoCliNotesBridgeRequest = {
      requestId,
      workspaceId,
      ...payload
    }
    const result = await new Promise<DittoCliNotesBridgeResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        resolve({
          requestId,
          ok: false,
          error: { code: 'TIMEOUT', message: 'The Ditto window did not respond in time.' }
        })
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(requestId, { resolve, timer, webContentsId: contents.id })
      try {
        contents.send(IPC_CHANNELS.cliNotesRequest, request)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(requestId)
        resolve({
          requestId,
          ok: false,
          error: {
            code: 'RENDERER_UNAVAILABLE',
            message: error instanceof Error ? error.message : 'Could not reach the Ditto window.'
          }
        })
      }
    })
    if (!result.ok && !result.reason) {
      const error = result.error ?? {
        code: 'NOTES_QUERY_FAILED',
        message: 'The Notes query failed.'
      }
      const status =
        error.code === 'TIMEOUT'
          ? 504
          : error.code === 'RENDERER_UNAVAILABLE' || error.code === 'NO_WORKSPACE'
            ? 503
            : error.code === 'WORKSPACE_CHANGED'
              ? 409
              : 400
      throw new DittoCliError(error.code, error.message, status, error.details)
    }
    return result
  }
}
