import type {
  DittoCliNotesBridgeRequest,
  DittoCliNotesBridgeResult
} from '@shared/cli'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { applyOpenNotesDocument, openNotesDocumentSnapshot } from './store'

async function runRequest(
  request: DittoCliNotesBridgeRequest
): Promise<DittoCliNotesBridgeResult> {
  const current = useWorkspaceStore().current.value
  if (!current || current.id !== request.workspaceId) {
    return {
      requestId: request.requestId,
      ok: false,
      error: {
        code: 'WORKSPACE_CHANGED',
        message: 'The open workspace changed while the Notes query was running.'
      }
    }
  }
  if (request.operation === 'read-open') {
    return {
      requestId: request.requestId,
      ok: true,
      ...openNotesDocumentSnapshot(request.path)
    }
  }
  if (request.operation === 'apply-open') {
    if (
      typeof request.expected !== 'string' ||
      typeof request.content !== 'string'
    ) {
      return {
        requestId: request.requestId,
        ok: false,
        error: {
          code: 'INVALID_PARAMS',
          message: 'expected and content must be strings.'
        }
      }
    }
    const result = await applyOpenNotesDocument(
      request.path,
      request.expected,
      request.content
    )
    return {
      requestId: request.requestId,
      ok: result.ok,
      ...(result.reason ? { reason: result.reason } : {})
    }
  }
  throw new Error('Unknown Notes bridge operation.')
}

async function handleRequest(request: DittoCliNotesBridgeRequest): Promise<void> {
  const bridge = window.ditto?.cli
  if (!bridge) return
  if (
    !request ||
    typeof request.requestId !== 'string' ||
    typeof request.workspaceId !== 'string' ||
    typeof request.path !== 'string'
  ) {
    return
  }
  let result: DittoCliNotesBridgeResult
  try {
    result = await runRequest(request)
  } catch (error) {
    result = {
      requestId: request.requestId,
      ok: false,
      error: {
        code: 'NOTES_QUERY_FAILED',
        message: error instanceof Error ? error.message : 'The Notes query failed.'
      }
    }
  }
  try {
    await bridge.respondNotes(result)
  } catch (error) {
    console.warn('[ditto] could not answer a CLI Notes request', error)
  }
}

/** Main-window entry: serves open Notes document drafts to the CLI. */
export function installCliNotesHandler(): void {
  if (!window.ditto?.cli) return
  window.ditto.cli.onNotesRequest((request) => {
    void handleRequest(request)
  })
}
