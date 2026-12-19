import type {
  DittoCliGroupCreateParams,
  DittoCliGroupListParams,
  DittoCliGroupRemoveParams,
  DittoCliGroupTasksParams,
  DittoCliProjectCreateParams,
  DittoCliProjectListParams,
  DittoCliTaskBatchCreateParams,
  DittoCliTaskCompleteParams,
  DittoCliTaskCreateParams,
  DittoCliTaskRemoveParams,
  DittoCliTasksRequest,
  DittoCliTasksResult,
  DittoCliVersionCreateParams,
  DittoCliVersionListParams,
  DittoCliVersionRemoveParams,
  DittoCliVersionUpdateParams,
  DittoCliVersionTasksParams
} from '@shared/cli'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { CliBridgeError, cliErrorPayload } from './cli-error'
import {
  createGroupForCli,
  createProjectForCli,
  createTaskForCli,
  createTasksBatchForCli,
  createVersionForCli
} from './cli-create'
import {
  completeTaskForCli,
  removeGroupForCli,
  removeTaskForCli,
  removeVersionForCli,
  updateVersionForCli
} from './cli-mutate'
import {
  listGroups,
  listGroupTasks,
  listProjects,
  listVersionTasks,
  listVersions
} from './cli-query'
import { flushTodoStore, hydrateTodoStore, useTodoStore } from './store'
import { suspendTodoUndo } from './undo'

const MUTATION_COMMANDS = new Set([
  'project.create',
  'group.create',
  'version.create',
  'version.update',
  'task.create',
  'task.createBatch',
  'task.complete',
  'task.remove',
  'group.remove',
  'version.remove'
])

async function runCommand(request: DittoCliTasksRequest): Promise<DittoCliTasksResult> {
  let restoreUi: (() => void) | null = null
  try {
    const current = useWorkspaceStore().current.value
    if (!current || current.id !== request.workspaceId) {
      throw new CliBridgeError(
        'WORKSPACE_CHANGED',
        'The open workspace changed while the command was running.'
      )
    }
    const store = useTodoStore()
    if (!store.state.loaded) await hydrateTodoStore()
    if (store.state.blocked) {
      throw new CliBridgeError(
        'STORE_BLOCKED',
        store.state.error ?? 'The Tasks data is blocked and cannot be read or written.'
      )
    }

    const params =
      request.params && typeof request.params === 'object' && !Array.isArray(request.params)
        ? request.params
        : {}
    const mutation = MUTATION_COMMANDS.has(request.command)
    if (mutation) {
      const previousActiveProjectId = store.state.activeProjectId
      const previousShowArchivedProjects = store.state.showArchivedProjects
      restoreUi = () => {
        store.state.activeProjectId = previousActiveProjectId
        store.state.showArchivedProjects = previousShowArchivedProjects
      }
    }
    const run = (): unknown => {
      switch (request.command) {
        case 'project.list':
          return listProjects(params as unknown as DittoCliProjectListParams)
        case 'group.list':
          return listGroups(params as unknown as DittoCliGroupListParams)
        case 'version.list':
          return listVersions(params as unknown as DittoCliVersionListParams)
        case 'group.tasks':
          return listGroupTasks(params as unknown as DittoCliGroupTasksParams)
        case 'version.tasks':
          return listVersionTasks(params as unknown as DittoCliVersionTasksParams)
        case 'project.create':
          return createProjectForCli(params as unknown as DittoCliProjectCreateParams)
        case 'group.create':
          return createGroupForCli(params as unknown as DittoCliGroupCreateParams)
        case 'version.create':
          return createVersionForCli(params as unknown as DittoCliVersionCreateParams)
        case 'task.create':
          return createTaskForCli(params as unknown as DittoCliTaskCreateParams)
        case 'task.createBatch':
          return createTasksBatchForCli(params as unknown as DittoCliTaskBatchCreateParams)
        case 'task.complete':
          return completeTaskForCli(params as unknown as DittoCliTaskCompleteParams)
        case 'task.remove':
          return removeTaskForCli(params as unknown as DittoCliTaskRemoveParams)
        case 'group.remove':
          return removeGroupForCli(params as unknown as DittoCliGroupRemoveParams)
        case 'version.remove':
          return removeVersionForCli(params as unknown as DittoCliVersionRemoveParams)
        case 'version.update':
          return updateVersionForCli(params as unknown as DittoCliVersionUpdateParams)
        default:
          throw new CliBridgeError(
            'UNKNOWN_COMMAND',
            `Unknown Tasks command: ${request.command}`
          )
      }
    }
    const data = mutation ? suspendTodoUndo(run) : run()
    restoreUi?.()
    restoreUi = null
    if (mutation) await flushTodoStore()
    return { requestId: request.requestId, ok: true, data }
  } catch (error) {
    return {
      requestId: request.requestId,
      ok: false,
      error: cliErrorPayload(error)
    }
  } finally {
    restoreUi?.()
  }
}

async function handleRequest(request: DittoCliTasksRequest): Promise<void> {
  const bridge = window.ditto?.cli
  if (!bridge) return
  if (
    !request ||
    typeof request.requestId !== 'string' ||
    typeof request.workspaceId !== 'string' ||
    typeof request.command !== 'string'
  ) {
    return
  }
  const result = await runCommand(request)
  try {
    await bridge.respondTasks(result)
  } catch (error) {
    console.warn('[ditto] could not answer a CLI Tasks command', error)
  }
}

/** Main-window entry: serves Tasks commands from the `cli` LocalServer route. */
export function installCliTaskHandler(): void {
  if (!window.ditto?.cli) return
  window.ditto.cli.onTasksRequest((request) => {
    void handleRequest(request)
  })
}
