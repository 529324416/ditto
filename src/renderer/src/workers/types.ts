import type {
  WorkerConfig,
  WorkerId,
  WorkerRunStatus,
  WorkerTriggerReason
} from '@shared/workers'

export interface WorkerRunContext {
  workerId: WorkerId
  requestId: string
  trigger: WorkerTriggerReason
  config: WorkerConfig
  workspaceId: string | null
  workspaceName: string | null
}

export interface WorkerRunOutcome {
  status: WorkerRunStatus
  aiCalls: number
  providerId: string | null
  model: string | null
  promptTokens: number
  completionTokens: number
  httpStatus?: number
  error?: string
  message?: string
  output?: unknown
}

export interface WorkerRunner {
  loadOutput(): Promise<unknown>
  run(context: WorkerRunContext): Promise<WorkerRunOutcome>
}
