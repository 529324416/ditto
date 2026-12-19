import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type {
  DittoCliErrorPayload,
  DittoCliTasksRequest,
  DittoCliTasksResult
} from '../../../shared/cli'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { DittoCliError } from './errors'

const REQUEST_TIMEOUT_MS = 30_000

interface PendingTasksCommand {
  resolve: (result: DittoCliTasksResult) => void
  timer: ReturnType<typeof setTimeout>
  webContentsId: number
}

export interface CliTasksBrokerOptions {
  getWorkspaceId: () => string | null
  getWebContents: () => WebContents | null
}

function errorResult(
  requestId: string,
  code: string,
  message: string
): DittoCliTasksResult {
  return { requestId, ok: false, error: { code, message } }
}

function cleanError(value: unknown): DittoCliErrorPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { code: 'TASK_COMMAND_FAILED', message: 'The Tasks command failed.' }
  }
  const raw = value as Record<string, unknown>
  return {
    code: typeof raw.code === 'string' && raw.code ? raw.code.slice(0, 80) : 'TASK_COMMAND_FAILED',
    message:
      typeof raw.message === 'string' && raw.message
        ? raw.message.slice(0, 600)
        : 'The Tasks command failed.',
    ...(raw.details !== undefined ? { details: raw.details } : {})
  }
}

/**
 * Main → renderer Tasks commands.
 *
 * The Todos document is owned by the renderer store, so every CLI read and write
 * must run there. Commands are serialized: one command finishes (including its
 * save) before the next starts. Workspace switches cancel pending requests so a
 * command can never land in the next workspace's document.
 */
export class CliTasksBroker {
  private readonly pending = new Map<string, PendingTasksCommand>()
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly options: CliTasksBrokerOptions) {}

  execute(command: string, params: Record<string, unknown>): Promise<unknown> {
    const workspaceId = this.options.getWorkspaceId()
    const run = this.queue.then(() => this.request(workspaceId, command, params))
    this.queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  handleResult(sender: WebContents, input: unknown): void {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return
    const raw = input as Record<string, unknown>
    const requestId = typeof raw.requestId === 'string' ? raw.requestId : ''
    const pending = this.pending.get(requestId)
    if (!pending || pending.webContentsId !== sender.id) return

    clearTimeout(pending.timer)
    this.pending.delete(requestId)
    pending.resolve({
      requestId,
      ok: raw.ok === true,
      ...(raw.ok === true ? { data: raw.data } : { error: cleanError(raw.error) })
    })
  }

  cancelAll(message = 'The Tasks command was cancelled.'): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timer)
      pending.resolve(errorResult(requestId, 'WORKSPACE_CHANGED', message))
    }
    this.pending.clear()
  }

  dispose(): void {
    this.cancelAll('The Local Server stopped.')
  }

  private async request(
    requestedWorkspaceId: string | null,
    command: string,
    params: Record<string, unknown>
  ): Promise<unknown> {
    if (!requestedWorkspaceId) {
      throw new DittoCliError('NO_WORKSPACE', 'No workspace is open in Ditto.', 409)
    }
    if (this.options.getWorkspaceId() !== requestedWorkspaceId) {
      throw new DittoCliError(
        'WORKSPACE_CHANGED',
        'The open workspace changed before the command could run.',
        409
      )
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
    const request: DittoCliTasksRequest = {
      requestId,
      workspaceId: requestedWorkspaceId,
      command,
      params
    }
    const result = await new Promise<DittoCliTasksResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        resolve(errorResult(requestId, 'TIMEOUT', 'The Ditto window did not respond in time.'))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(requestId, { resolve, timer, webContentsId: contents.id })
      try {
        contents.send(IPC_CHANNELS.cliTasksRequest, request)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(requestId)
        resolve(
          errorResult(
            requestId,
            'RENDERER_UNAVAILABLE',
            error instanceof Error ? error.message : 'Could not reach the Ditto window.'
          )
        )
      }
    })

    if (!result.ok) {
      const error = result.error ?? {
        code: 'TASK_COMMAND_FAILED',
        message: 'The Tasks command failed.'
      }
      const status =
        error.code === 'TIMEOUT'
          ? 504
          : error.code === 'CREATE_FAILED' ||
              error.code === 'TASK_UPDATE_FAILED' ||
              error.code === 'VERSION_UPDATE_FAILED' ||
              error.code === 'REMOVE_FAILED'
            ? 500
            : error.code === 'RENDERER_UNAVAILABLE' || error.code === 'NO_WORKSPACE'
            ? 503
            : error.code === 'WORKSPACE_CHANGED' ||
                error.code === 'STORE_BLOCKED' ||
                error.code === 'PROJECT_ARCHIVED' ||
                error.code === 'CONFLICT' ||
                error.code === 'DEPENDENCY_BLOCKED'
              ? 409
              : error.code === 'UNKNOWN_COMMAND' || error.code === 'NOT_FOUND'
                ? 404
                : 400
      throw new DittoCliError(error.code, error.message, status, error.details)
    }
    return result.data
  }
}
