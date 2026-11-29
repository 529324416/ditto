import type { IncomingMessage, ServerResponse } from 'node:http'
import { MessageBoxRequestError } from '../../../shared/message-box'
import { errorPayload, sendJson } from '../local-server/http'
import type { LocalServerRoute } from '../local-server/types'
import type { MessageBoxManager } from './manager'

/**
 * `/api/v1/message-box` route.
 *
 * POST creates a box, GET lists recent boxes or reads one by id, DELETE
 * dismisses one. Authentication and body parsing are handled by the
 * LocalServer; this route only owns the message-box semantics.
 */
export class MessageBoxRoute implements LocalServerRoute {
  readonly id = 'message-box' as const
  readonly label = 'Message Box'
  readonly description = 'Create, inspect and dismiss Ditto message boxes.'
  readonly path = '/api/v1/message-box'
  readonly methods = ['POST', 'GET', 'DELETE'] as const

  private lastError = ''

  constructor(private readonly manager: MessageBoxManager) {}

  matches(path: string): boolean {
    return path === this.path || path.startsWith(`${this.path}/`)
  }

  async handle(req: IncomingMessage, res: ServerResponse, body: unknown): Promise<void> {
    const method = req.method ?? 'GET'
    const path = (req.url ?? '').split('?')[0] || this.path
    try {
      if (path === this.path) {
        if (method === 'POST') {
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new MessageBoxRequestError(
              400,
              'INVALID_REQUEST',
              'A JSON object body is required.'
            )
          }
          const record = await this.manager.create(body)
          this.lastError = ''
          sendJson(res, 201, { ok: true, data: this.manager.summaryOf(record) })
          return
        }
        if (method === 'GET') {
          sendJson(res, 200, { ok: true, data: this.manager.list() })
          return
        }
        this.sendMethodNotAllowed(res)
        return
      }

      const rawId = path.slice(this.path.length + 1)
      let id = ''
      try {
        id = decodeURIComponent(rawId)
      } catch {
        id = ''
      }
      if (!id || id.includes('/')) {
        sendJson(res, 404, errorPayload('NOT_FOUND', 'Message box not found.'))
        return
      }

      if (method === 'GET') {
        const summary = this.manager.findSummary(id)
        if (!summary) {
          sendJson(res, 404, errorPayload('NOT_FOUND', 'Message box not found.'))
          return
        }
        sendJson(res, 200, { ok: true, data: summary })
        return
      }
      if (method === 'DELETE') {
        if (!this.manager.dismiss(id)) {
          sendJson(res, 404, errorPayload('NOT_FOUND', 'Message box not found.'))
          return
        }
        sendJson(res, 200, { ok: true, data: { id, status: 'closed' } })
        return
      }
      this.sendMethodNotAllowed(res)
    } catch (error) {
      if (error instanceof MessageBoxRequestError) {
        this.lastError = error.message
        sendJson(res, error.status, errorPayload(error.code, error.message))
        return
      }
      this.lastError = error instanceof Error ? error.message : 'Message box request failed.'
      console.warn('[ditto] message box route failed', error)
      sendJson(res, 500, errorPayload('INTERNAL_ERROR', 'Message box request failed.'))
    }
  }

  getLastError(): string {
    return this.lastError
  }

  private sendMethodNotAllowed(res: ServerResponse): void {
    res.setHeader('Allow', 'POST, GET, DELETE')
    sendJson(res, 405, errorPayload('METHOD_NOT_ALLOWED', 'Method not allowed.'))
  }
}
