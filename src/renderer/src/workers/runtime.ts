import { reactive, watch } from 'vue'
import {
  WORKER_DEFINITIONS,
  createDefaultWorkerConfigDocument,
  type WorkerConfig,
  type WorkerConfigDocument,
  type WorkerId,
  type WorkerReport,
  type WorkerStatus,
  type WorkerTick
} from '@shared/workers'
import { aiBridge } from '@renderer/tools/ai'
import { useTodoStore } from '@renderer/features/todo/store'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { todoAiHelperRunner } from './definitions/todo-ai-helper'
import type { WorkerRunContext, WorkerRunOutcome, WorkerRunner } from './types'

interface WorkerRuntimeState {
  ready: boolean
  loading: boolean
  error: string | null
  config: WorkerConfigDocument
  statuses: WorkerStatus[]
  outputs: Partial<Record<WorkerId, unknown>>
}

const state = reactive<WorkerRuntimeState>({
  ready: false,
  loading: false,
  error: null,
  config: createDefaultWorkerConfigDocument(),
  statuses: [],
  outputs: {}
})

const runners: Record<WorkerId, WorkerRunner> = {
  'todo-ai-helper': todoAiHelperRunner
}

let started = false
let startPromise: Promise<void> | null = null
let unwatchTodo: (() => void) | null = null
let unwatchWorkspace: (() => void) | null = null
let unsubscribeTick: (() => void) | null = null
let unsubscribeConfig: (() => void) | null = null
let unsubscribeStatus: (() => void) | null = null
let reactiveTimer: ReturnType<typeof setTimeout> | null = null
const running = new Map<WorkerId, { requestId: string }>()

function bridge() {
  const tool = window.ditto?.workers
  if (!tool) throw new Error('Worker bridge is unavailable')
  return tool
}

export function useWorkers(): WorkerRuntimeState {
  return state
}

export function workerStatus(workerId: WorkerId): WorkerStatus | null {
  return state.statuses.find((status) => status.workerId === workerId) ?? null
}

export function workerOutput<T = unknown>(workerId: WorkerId): T | null {
  return (state.outputs[workerId] as T | undefined) ?? null
}

export function workerRunner(workerId: WorkerId): WorkerRunner {
  return runners[workerId]
}

export async function startWorkerRuntime(): Promise<void> {
  if (started) return startPromise ?? Promise.resolve()
  started = true
  startPromise = (async () => {
    state.loading = true
    try {
      const snapshot = await bridge().getSnapshot()
      state.config = snapshot.config
      state.statuses = snapshot.statuses
      for (const definition of WORKER_DEFINITIONS) {
        try {
          state.outputs[definition.id] = await runners[definition.id].loadOutput()
        } catch {
          state.outputs[definition.id] = null
        }
      }
      unsubscribeTick = bridge().onTick((tick) => {
        void handleTick(tick)
      })
      unsubscribeConfig = bridge().onConfigChange((config) => {
        state.config = config
        if (!config.workers['todo-ai-helper']?.enabled) abortRunning()
      })
      unsubscribeStatus = bridge().onStatusChange((statuses) => {
        state.statuses = statuses
      })
      unwatchTodo = watch(
        () => useTodoStore().state.lastSavedAt,
        () => scheduleReactiveRun()
      )
      unwatchWorkspace = watch(
        () => useWorkspaceStore().current.value?.id ?? null,
        () => {
          abortRunning()
          void reloadOutputs()
        }
      )
      await bridge().attach()
      state.ready = true
      state.error = null
    } catch (error) {
      state.error = error instanceof Error ? error.message : 'Could not start Worker runtime'
    } finally {
      state.loading = false
    }
  })()
  return startPromise
}

export async function reloadOutputs(): Promise<void> {
  for (const definition of WORKER_DEFINITIONS) {
    try {
      state.outputs[definition.id] = await runners[definition.id].loadOutput()
    } catch {
      state.outputs[definition.id] = null
    }
  }
}

export async function updateWorkerConfig(
  workerId: WorkerId,
  config: WorkerConfig
): Promise<WorkerConfig> {
  return bridge().updateConfig(workerId, config)
}

export async function runWorkerNow(workerId: WorkerId): Promise<boolean> {
  return bridge().runNow(workerId)
}

function abortRunning(): void {
  for (const attempt of running.values()) {
    void aiBridge().abort(attempt.requestId)
  }
}

function scheduleReactiveRun(): void {
  if (reactiveTimer) clearTimeout(reactiveTimer)
  reactiveTimer = setTimeout(() => {
    reactiveTimer = null
    const config = state.config.workers['todo-ai-helper']
    if (!config?.enabled) return
    if (config.powerMode === 'eco' && document.visibilityState !== 'visible') return
    const requestId = crypto.randomUUID()
    void execute('todo-ai-helper', 'data-change', requestId)
  }, 8_000)
}

async function handleTick(tick: WorkerTick): Promise<void> {
  await execute(tick.workerId, tick.reason, tick.requestId)
}

async function execute(
  workerId: WorkerId,
  trigger: WorkerTick['reason'],
  requestId: string
): Promise<void> {
  const config = state.config.workers[workerId]
  if (!config || !config.enabled) {
    await reportSkipped(workerId, trigger, requestId, 'Worker is disabled')
    return
  }
  if (running.has(workerId)) {
    await reportSkipped(workerId, trigger, requestId, 'Worker is already running')
    return
  }

  running.set(workerId, { requestId })
  const startedAt = new Date()
  const workspace = useWorkspaceStore()
  const context: WorkerRunContext = {
    workerId,
    requestId,
    trigger,
    config,
    workspaceId: workspace.current.value?.id ?? null,
    workspaceName: workspace.current.value?.name ?? null
  }

  let outcome: WorkerRunOutcome
  try {
    outcome = await runners[workerId].run(context)
  } catch (error) {
    outcome = {
      status: 'error',
      aiCalls: 0,
      providerId: config.ai.providerId,
      model: config.ai.model,
      promptTokens: 0,
      completionTokens: 0,
      error: error instanceof Error ? error.message : 'Worker failed'
    }
  }

  if (outcome.status === 'success' && outcome.output !== undefined) {
    state.outputs[workerId] = outcome.output
  }

  const finishedAt = new Date()
  const report: WorkerReport = {
    workerId,
    requestId,
    trigger,
    status: outcome.status,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    aiCalls: outcome.aiCalls,
    providerId: outcome.providerId,
    model: outcome.model,
    durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()),
    promptTokens: outcome.promptTokens,
    completionTokens: outcome.completionTokens,
    httpStatus: outcome.httpStatus,
    error: outcome.error,
    message: outcome.message,
    workspaceId: context.workspaceId ?? undefined,
    workspaceName: context.workspaceName ?? undefined
  }

  try {
    await bridge().report(report)
  } finally {
    running.delete(workerId)
  }
}

async function reportSkipped(
  workerId: WorkerId,
  trigger: WorkerTick['reason'],
  requestId: string,
  message: string
): Promise<void> {
  const now = new Date()
  const config = state.config.workers[workerId]
  try {
    await bridge().report({
      workerId,
      requestId,
      trigger,
      status: 'skipped',
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
      aiCalls: 0,
      providerId: config?.ai.providerId ?? null,
      model: config?.ai.model ?? null,
      durationMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      message
    })
  } catch {
    // A disconnected main process is already surfaced through the WorkerHub.
  }
}
