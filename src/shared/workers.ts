import { isAiProviderId, type AiProviderId } from './ai'

export const WORKER_CONFIG_SCHEMA_VERSION = 1

export const WORKER_INTERVAL_OPTIONS = [30, 60, 120, 240] as const
export const WORKER_DEFAULT_INTERVAL_MINUTES = 60
export const WORKER_DEFAULT_MAX_CALLS_PER_DAY = 24
export const WORKER_MAX_CALLS_PER_DAY = 1440
export const WORKER_LOG_LIMIT = 500
export const WORKER_LOG_RETENTION_DAYS = 30

export type WorkerPowerMode = 'eco' | 'realtime'
export type WorkerTriggerReason =
  | 'startup'
  | 'interval'
  | 'data-change'
  | 'manual'
  | 'visible'
  | 'resume'

export type WorkerRunStatus =
  | 'success'
  | 'skipped'
  | 'error'
  | 'quota-exceeded'
  | 'aborted'
  | 'missed'

export type WorkerId = 'todo-ai-helper'

export interface WorkerAiBinding {
  providerId: AiProviderId | null
  model: string | null
}

export interface WorkerConfig {
  enabled: boolean
  intervalMinutes: number
  powerMode: WorkerPowerMode
  maxCallsPerDay: number
  ai: WorkerAiBinding
  options: Record<string, unknown>
}

export interface WorkerConfigDocument {
  schemaVersion: number
  workers: Record<WorkerId, WorkerConfig>
}

export interface WorkerDefinition {
  id: WorkerId
  label: string
  description: string
  /** Output document key in the current workspace, when the worker produces one. */
  outputKey: string | null
  defaultConfig: WorkerConfig
}

export const WORKER_DEFINITIONS: readonly WorkerDefinition[] = [
  {
    id: 'todo-ai-helper',
    label: 'TODO AI Helper',
    description: '分析 TODO 数据并生成今日工作建议，供 Dashboard 信息面板使用。',
    outputKey: 'todo-brief',
    defaultConfig: {
      enabled: true,
      intervalMinutes: WORKER_DEFAULT_INTERVAL_MINUTES,
      powerMode: 'eco',
      maxCallsPerDay: WORKER_DEFAULT_MAX_CALLS_PER_DAY,
      ai: { providerId: null, model: null },
      options: {}
    }
  }
]

export function isWorkerId(value: unknown): value is WorkerId {
  return typeof value === 'string' && WORKER_DEFINITIONS.some((worker) => worker.id === value)
}

export function workerDefinition(id: WorkerId): WorkerDefinition {
  return WORKER_DEFINITIONS.find((worker) => worker.id === id) ?? WORKER_DEFINITIONS[0]
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

function cleanString(input: unknown, maxLength: number): string {
  return typeof input === 'string' ? input.trim().slice(0, maxLength) : ''
}

export function sanitizeWorkerAiBinding(input: unknown): WorkerAiBinding {
  const raw = asRecord(input)
  return {
    providerId: isAiProviderId(raw.providerId) ? raw.providerId : null,
    model: cleanString(raw.model, 200) || null
  }
}

export function sanitizeWorkerConfig(input: unknown): WorkerConfig {
  const raw = asRecord(input)
  const defaults = workerDefinition('todo-ai-helper').defaultConfig
  const interval =
    typeof raw.intervalMinutes === 'number' &&
    (WORKER_INTERVAL_OPTIONS as readonly number[]).includes(raw.intervalMinutes)
      ? raw.intervalMinutes
      : defaults.intervalMinutes
  const powerMode: WorkerPowerMode = raw.powerMode === 'realtime' ? 'realtime' : 'eco'
  const maxCalls =
    typeof raw.maxCallsPerDay === 'number' && Number.isFinite(raw.maxCallsPerDay)
      ? Math.min(
          WORKER_MAX_CALLS_PER_DAY,
          Math.max(1, Math.round(raw.maxCallsPerDay))
        )
      : defaults.maxCallsPerDay
  const options = asRecord(raw.options)
  return {
    enabled: raw.enabled !== false,
    intervalMinutes: interval,
    powerMode,
    maxCallsPerDay: maxCalls,
    ai: sanitizeWorkerAiBinding(raw.ai),
    options: JSON.parse(JSON.stringify(options)) as Record<string, unknown>
  }
}

export function createDefaultWorkerConfig(id: WorkerId = 'todo-ai-helper'): WorkerConfig {
  return JSON.parse(
    JSON.stringify(workerDefinition(id).defaultConfig)
  ) as WorkerConfig
}

export function createDefaultWorkerConfigDocument(): WorkerConfigDocument {
  const workers = {} as Record<WorkerId, WorkerConfig>
  for (const definition of WORKER_DEFINITIONS) {
    workers[definition.id] = createDefaultWorkerConfig(definition.id)
  }
  return { schemaVersion: WORKER_CONFIG_SCHEMA_VERSION, workers }
}

export function sanitizeWorkerConfigDocument(input: unknown): WorkerConfigDocument {
  const raw = asRecord(input)
  const rawWorkers = asRecord(raw.workers)
  const workers = {} as Record<WorkerId, WorkerConfig>
  for (const definition of WORKER_DEFINITIONS) {
    workers[definition.id] = sanitizeWorkerConfig(rawWorkers[definition.id])
  }
  return { schemaVersion: WORKER_CONFIG_SCHEMA_VERSION, workers }
}

export interface WorkerTick {
  workerId: WorkerId
  reason: WorkerTriggerReason
  requestId: string
  dueAt: string
}

export interface WorkerReport {
  workerId: WorkerId
  requestId: string
  trigger: WorkerTriggerReason
  status: WorkerRunStatus
  startedAt: string
  finishedAt: string
  aiCalls: number
  providerId: string | null
  model: string | null
  durationMs: number
  promptTokens: number
  completionTokens: number
  httpStatus?: number
  error?: string
  message?: string
  workspaceId?: string
  workspaceName?: string
}

export interface WorkerLogEntry extends WorkerReport {
  id: string
  createdAt: string
}

export interface WorkerStatus {
  workerId: WorkerId
  enabled: boolean
  powerMode: WorkerPowerMode
  intervalMinutes: number
  maxCallsPerDay: number
  running: boolean
  queued: boolean
  lastRunAt: string | null
  lastStatus: WorkerRunStatus | null
  lastError: string | null
  nextRunAt: string | null
  consecutiveFailures: number
  callsToday: number
}

export interface WorkerSnapshot {
  config: WorkerConfigDocument
  statuses: WorkerStatus[]
}

export interface WorkerBridge {
  getSnapshot(): Promise<WorkerSnapshot>
  updateConfig(workerId: WorkerId, config: WorkerConfig): Promise<WorkerConfig>
  attach(): Promise<void>
  report(report: WorkerReport): Promise<void>
  runNow(workerId: WorkerId): Promise<boolean>
  listLogs(workerId?: WorkerId, limit?: number): Promise<WorkerLogEntry[]>
  onTick(callback: (tick: WorkerTick) => void): () => void
  onConfigChange(callback: (config: WorkerConfigDocument) => void): () => void
  onStatusChange(callback: (statuses: WorkerStatus[]) => void): () => void
}

export function sanitizeWorkerReport(input: unknown): WorkerReport | null {
  const raw = asRecord(input)
  if (!isWorkerId(raw.workerId)) return null
  const requestId = cleanString(raw.requestId, 100)
  const trigger = raw.trigger
  const status = raw.status
  const allowedTriggers: WorkerTriggerReason[] = [
    'startup',
    'interval',
    'data-change',
    'manual',
    'visible',
    'resume'
  ]
  const allowedStatus: WorkerRunStatus[] = [
    'success',
    'skipped',
    'error',
    'quota-exceeded',
    'aborted',
    'missed'
  ]
  if (!requestId) return null
  if (typeof trigger !== 'string' || !(allowedTriggers as string[]).includes(trigger)) return null
  if (typeof status !== 'string' || !(allowedStatus as string[]).includes(status)) return null
  return {
    workerId: raw.workerId,
    requestId,
    trigger: trigger as WorkerTriggerReason,
    status: status as WorkerRunStatus,
    startedAt: cleanString(raw.startedAt, 40),
    finishedAt: cleanString(raw.finishedAt, 40),
    aiCalls:
      typeof raw.aiCalls === 'number' && Number.isFinite(raw.aiCalls)
        ? Math.max(0, Math.round(raw.aiCalls))
        : 0,
    providerId: cleanString(raw.providerId, 40) || null,
    model: cleanString(raw.model, 200) || null,
    durationMs:
      typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs)
        ? Math.max(0, Math.round(raw.durationMs))
        : 0,
    promptTokens:
      typeof raw.promptTokens === 'number' && Number.isFinite(raw.promptTokens)
        ? Math.max(0, Math.round(raw.promptTokens))
        : 0,
    completionTokens:
      typeof raw.completionTokens === 'number' && Number.isFinite(raw.completionTokens)
        ? Math.max(0, Math.round(raw.completionTokens))
        : 0,
    httpStatus:
      typeof raw.httpStatus === 'number' && Number.isFinite(raw.httpStatus)
        ? Math.round(raw.httpStatus)
        : undefined,
    error: cleanString(raw.error, 600) || undefined,
    message: cleanString(raw.message, 300) || undefined,
    workspaceId: cleanString(raw.workspaceId, 100) || undefined,
    workspaceName: cleanString(raw.workspaceName, 200) || undefined
  }
}
