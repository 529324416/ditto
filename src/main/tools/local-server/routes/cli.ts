import type { IncomingMessage, ServerResponse } from 'node:http'
import { DITTO_CLI_PATH } from '../../../../shared/cli'
import { DittoCliError } from '../../cli/errors'
import type { DittoCliService } from '../../cli/service'
import { errorPayload, sendJson } from '../http'
import type { LocalServerRoute } from '../types'

export interface CliRouteOptions {
  service: DittoCliService
}

/**
 * `/api/v1/cli` route for the local ditto CLI.
 *
 * The listener owns authentication and the body cap. This route validates the
 * JSON envelope and maps DittoCliError failures to the shared error payload.
 */
export class CliRoute implements LocalServerRoute {
  readonly id = 'cli' as const
  readonly label = 'Ditto CLI'
  readonly description =
    'Tasks and Notes tools for the ditto CLI and other local AI agents. Commands go through the open Ditto window.'
  readonly path = DITTO_CLI_PATH
  readonly methods = ['POST'] as const

  private lastError = ''

  constructor(private readonly options: CliRouteOptions) {}

  matches(path: string): boolean {
    return path === this.path || path === `${this.path}/`
  }

  async handle(req: IncomingMessage, res: ServerResponse, body: unknown): Promise<void> {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      sendJson(res, 405, errorPayload('METHOD_NOT_ALLOWED', 'Only POST is supported.'))
      return
    }
    try {
      const request = parseRequest(body)
      const data = await this.options.service.execute(request.command, request.params)
      this.lastError = ''
      sendJson(res, 200, { ok: true, data })
    } catch (error) {
      if (error instanceof DittoCliError) {
        if (error.status >= 500) this.lastError = error.message
        sendJson(res, error.status, errorPayload(error.code, error.message, error.details))
        return
      }
      this.lastError = error instanceof Error ? error.message : 'CLI command failed.'
      console.warn('[ditto] cli route failed', error)
      sendJson(res, 500, errorPayload('INTERNAL_ERROR', 'CLI command failed.'))
    }
  }

  getLastError(): string {
    return this.lastError
  }

  dispose(): void {
    this.options.service.dispose()
  }
}

function parseRequest(body: unknown): { command: string; params: unknown } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new DittoCliError('INVALID_PARAMS', 'Expected a JSON object body.')
  }
  const raw = body as Record<string, unknown>
  if (typeof raw.command !== 'string' || !raw.command.trim()) {
    throw new DittoCliError('INVALID_PARAMS', 'Missing command.')
  }
  return { command: raw.command.trim(), params: raw.params }
}
