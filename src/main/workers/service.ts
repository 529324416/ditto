import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import { IPC_CHANNELS } from '../../shared/ipc'
import {
  WORKER_DEFINITIONS,
  isWorkerId,
  sanitizeWorkerReport,
  type WorkerConfig,
  type WorkerConfigDocument,
  type WorkerId,
  type WorkerLogEntry,
  type WorkerReport,
  type WorkerSnapshot,
  type WorkerStatus,
  type WorkerTick
} from '../../shared/workers'
import type { NoticeBus } from '../notices'
import { WorkerConfigStore } from './config-store'
import { WorkerLogStore } from './log-store'
import { WorkerStateStore } from './state-store'

const ATTEMPT_TIMEOUT_MS = 10 * 60_000
const MAX_BACKOFF_MINUTES = 12 * 60

interface RunningAttempt {
  requestId: string
  timer: ReturnType<typeof setTimeout>
  trigger: WorkerTick['reason']
}

export interface WorkerServiceOptions {
  userDataPath: string
  isWindowHidden: () => boolean
  notices: NoticeBus
}

/**
 * Main-process Worker scheduler. It knows nothing about TODO data: it only
 * owns reliable time, power policy, quota counters, mechanical logs and IPC
 * wake-ups. The renderer WorkerRuntime executes the actual work.
 */
export class WorkerService {
  private readonly configStore: WorkerConfigStore
  private readonly stateStore: WorkerStateStore
  private readonly logStore: WorkerLogStore
  private readonly isWindowHidden: () => boolean
  private readonly notices: NoticeBus
  private attached: WebContents | null = null
  private readonly timers = new Map<WorkerId, ReturnType<typeof setTimeout>>()
  private readonly nextDue = new Map<WorkerId, number>()
  private readonly running = new Map<WorkerId, RunningAttempt>()
  private readonly pending = new Set<WorkerId>()
  private readonly failureNotified = new Map<WorkerId, number>()

  constructor(options: WorkerServiceOptions) {
    this.configStore = new WorkerConfigStore(options.userDataPath)
    this.stateStore = new WorkerStateStore(options.userDataPath)
    this.logStore = new WorkerLogStore(options.userDataPath)
    this.isWindowHidden = options.isWindowHidden
    this.notices = options.notices
  }

  attach(sender: WebContents): void {
    if (this.attached && this.attached.id !== sender.id) this.detach()
    this.attached = sender
    this.clearTimers()
    this.clearRunning()
    this.pending.clear()
    for (const definition of WORKER_DEFINITIONS) {
      this.prime(definition.id)
    }
    this.broadcastStatus()
  }

  detach(): void {
    this.attached = null
    this.clearTimers()
    this.clearRunning()
    this.pending.clear()
  }

  getConfig(): WorkerConfigDocument {
    return this.configStore.get()
  }

  getSnapshot(): WorkerSnapshot {
    return {
      config: this.getConfig(),
      statuses: WORKER_DEFINITIONS.map((definition) => this.statusFor(definition.id))
    }
  }

  updateConfig(workerId: WorkerId, input: unknown): WorkerConfig {
    const config = this.configStore.update(workerId, input)
    if (!config.enabled) {
      this.clearTimer(workerId)
      this.pending.delete(workerId)
    } else {
      this.failureNotified.delete(workerId)
      this.stateStore.resetFailures(workerId)
      const next = Date.now() + config.intervalMinutes * 60_000
      this.stateStore.setNextRun(workerId, new Date(next).toISOString())
      this.nextDue.set(workerId, next)
    }
    this.broadcastConfig()
    this.scheduleFromNow(workerId)
    return config
  }

  runNow(workerId: WorkerId): boolean {
    const config = this.configStore.getWorker(workerId)
    if (!config.enabled || !this.attached || this.running.has(workerId)) return false
    this.pending.delete(workerId)
    this.fire(workerId, 'manual')
    return true
  }

  report(input: unknown): void {
    const report = sanitizeWorkerReportInput(input)
    if (!report) return
    const attempt = this.running.get(report.workerId)
    if (attempt && attempt.requestId === report.requestId) {
      clearTimeout(attempt.timer)
      this.running.delete(report.workerId)
    }
    this.logStore.append(report)
    this.stateStore.recordReport(report)
    if (report.status === 'success') this.failureNotified.delete(report.workerId)
    if (report.status === 'error') this.maybeNotifyFailure(report)
    this.scheduleAfterReport(report)
    this.broadcastStatus()
  }

  consumeAiCall(consumerId: string): boolean {
    if (!isWorkerId(consumerId)) return true
    const config = this.configStore.getWorker(consumerId)
    return this.stateStore.consumeCall(consumerId, config.maxCallsPerDay)
  }

  callsToday(workerId: WorkerId): number {
    return this.stateStore.callsToday(workerId)
  }

  listLogs(workerId?: WorkerId, limit?: number): WorkerLogEntry[] {
    return this.logStore.list(workerId, limit ?? 100)
  }

  handleVisibilityChange(): void {
    if (!this.attached) return
    const hidden = this.isWindowHidden()
    if (hidden) {
      for (const definition of WORKER_DEFINITIONS) {
        const config = this.configStore.getWorker(definition.id)
        if (config.powerMode !== 'eco') continue
        this.clearTimer(definition.id)
        const due = this.nextDue.get(definition.id)
        if (due !== undefined && due <= Date.now()) this.pending.add(definition.id)
      }
      return
    }
    for (const definition of WORKER_DEFINITIONS) {
      const config = this.configStore.getWorker(definition.id)
      if (!config.enabled) continue
      const due = this.nextDue.get(definition.id)
      if (this.pending.has(definition.id) || (due !== undefined && due <= Date.now())) {
        this.pending.delete(definition.id)
        this.fire(definition.id, 'visible')
      } else {
        this.scheduleFromNow(definition.id)
      }
    }
    this.broadcastStatus()
  }

  handlePowerResume(): void {
    if (!this.attached) return
    for (const definition of WORKER_DEFINITIONS) {
      const config = this.configStore.getWorker(definition.id)
      if (!config.enabled) continue
      if (config.powerMode === 'eco' && this.isWindowHidden()) {
        this.pending.add(definition.id)
        continue
      }
      const due = this.nextDue.get(definition.id)
      if (due === undefined || due <= Date.now()) this.fire(definition.id, 'resume')
      else this.scheduleFromNow(definition.id)
    }
  }

  dispose(): void {
    this.clearTimers()
    this.clearRunning()
    this.attached = null
  }

  private statusFor(workerId: WorkerId): WorkerStatus {
    const config = this.configStore.getWorker(workerId)
    const state = this.stateStore.get(workerId)
    const due = this.nextDue.get(workerId)
    return {
      workerId,
      enabled: config.enabled,
      powerMode: config.powerMode,
      intervalMinutes: config.intervalMinutes,
      maxCallsPerDay: config.maxCallsPerDay,
      running: this.running.has(workerId),
      queued: this.pending.has(workerId) || this.running.has(workerId),
      lastRunAt: state.lastRunAt,
      lastStatus: state.lastStatus,
      lastError: state.lastError,
      nextRunAt: due !== undefined ? new Date(due).toISOString() : state.nextRunAt,
      consecutiveFailures: state.consecutiveFailures,
      callsToday: this.stateStore.callsToday(workerId)
    }
  }

  private prime(workerId: WorkerId): void {
    const config = this.configStore.getWorker(workerId)
    if (!config.enabled) return
    const state = this.stateStore.get(workerId)
    const scheduled = state.nextRunAt ? Date.parse(state.nextRunAt) : Number.NaN
    if (!Number.isNaN(scheduled)) this.nextDue.set(workerId, scheduled)
    if (this.isWindowHidden() && config.powerMode === 'eco') {
      if (Number.isNaN(scheduled) || scheduled <= Date.now()) this.pending.add(workerId)
      return
    }
    if (Number.isNaN(scheduled) || scheduled <= Date.now()) {
      this.fire(workerId, 'startup')
      return
    }
    this.scheduleFrom(workerId, scheduled, 'interval')
  }

  private scheduleFromNow(workerId: WorkerId): void {
    const config = this.configStore.getWorker(workerId)
    if (!config.enabled) return
    if (!this.attached) return
    if (this.isWindowHidden() && config.powerMode === 'eco') return
    const state = this.stateStore.get(workerId)
    const scheduled = state.nextRunAt ? Date.parse(state.nextRunAt) : Number.NaN
    if (Number.isNaN(scheduled)) {
      this.fire(workerId, 'interval')
      return
    }
    this.nextDue.set(workerId, scheduled)
    this.scheduleFrom(workerId, scheduled, 'interval')
  }

  private scheduleFrom(
    workerId: WorkerId,
    due: number,
    reason: WorkerTick['reason']
  ): void {
    this.clearTimer(workerId)
    this.nextDue.set(workerId, due)
    const delay = Math.max(0, due - Date.now())
    if (delay === 0) {
      this.fire(workerId, reason)
      return
    }
    // setTimeout caps at ~24.8 days; Worker intervals are much shorter.
    const timer = setTimeout(() => {
      this.timers.delete(workerId)
      const config = this.configStore.getWorker(workerId)
      if (!config.enabled) return
      if (this.isWindowHidden() && config.powerMode === 'eco') {
        this.pending.add(workerId)
        return
      }
      this.fire(workerId, reason)
    }, Math.min(delay, 2_147_483_647))
    this.timers.set(workerId, timer)
  }

  private fire(workerId: WorkerId, reason: WorkerTick['reason']): void {
    if (!this.attached || this.attached.isDestroyed()) return
    if (this.running.has(workerId)) return
    const config = this.configStore.getWorker(workerId)
    if (!config.enabled) return
    if (this.isWindowHidden() && config.powerMode === 'eco' && reason !== 'manual') {
      this.pending.add(workerId)
      return
    }
    const now = Date.now()
    const requestId = randomUUID()
    const timer = setTimeout(() => {
      this.handleMissed(workerId, requestId)
    }, ATTEMPT_TIMEOUT_MS)
    this.running.set(workerId, { requestId, timer, trigger: reason })
    this.nextDue.set(workerId, now)
    const tick: WorkerTick = {
      workerId,
      reason,
      requestId,
      dueAt: new Date(now).toISOString()
    }
    this.attached.send(IPC_CHANNELS.workerTick, tick)
    this.broadcastStatus()
  }

  private handleMissed(workerId: WorkerId, requestId: string): void {
    const attempt = this.running.get(workerId)
    if (!attempt || attempt.requestId !== requestId) return
    this.running.delete(workerId)
    const now = new Date()
    const report: WorkerReport = {
      workerId,
      requestId,
      trigger: attempt.trigger,
      status: 'missed',
      startedAt: now.toISOString(),
      finishedAt: now.toISOString(),
      aiCalls: 0,
      providerId: null,
      model: null,
      durationMs: ATTEMPT_TIMEOUT_MS,
      promptTokens: 0,
      completionTokens: 0,
      error: 'Worker did not report within 10 minutes.',
      message: 'MISSED'
    }
    this.logStore.append(report)
    this.stateStore.recordReport(report)
    this.scheduleAfterReport(report)
    this.broadcastStatus()
  }

  private scheduleAfterReport(report: WorkerReport): void {
    const config = this.configStore.getWorker(report.workerId)
    const now = Date.now()
    let next = now + config.intervalMinutes * 60_000
    if (report.status === 'error') {
      const failures = this.stateStore.get(report.workerId).consecutiveFailures
      const factor = Math.min(2 ** Math.min(failures, 4), 16)
      next = now + Math.min(config.intervalMinutes * factor, MAX_BACKOFF_MINUTES) * 60_000
    } else if (report.status === 'quota-exceeded') {
      const tomorrow = new Date()
      tomorrow.setHours(24, 1, 0, 0)
      next = tomorrow.getTime()
    }
    this.nextDue.set(report.workerId, next)
    this.stateStore.setNextRun(report.workerId, new Date(next).toISOString())
    if (!config.enabled) return
    if (this.isWindowHidden() && config.powerMode === 'eco') {
      this.pending.add(report.workerId)
      return
    }
    this.scheduleFrom(report.workerId, next, 'interval')
  }

  private maybeNotifyFailure(report: WorkerReport): void {
    const state = this.stateStore.get(report.workerId)
    const failures = state.consecutiveFailures
    if (failures < 2) return
    if (this.failureNotified.get(report.workerId) === failures) return
    this.failureNotified.set(report.workerId, failures)
    const detail = report.httpStatus
      ? `HTTP ${report.httpStatus}: ${report.error ?? 'request failed'}`
      : (report.error ?? 'Worker run failed')
    const cleanDetail = detail.replace(/[.。]\s*$/, '')
    this.notices.publish({
      level: 'warning',
      title: `${report.workerId} failed ${failures} times`,
      message: `${cleanDetail}。下一次重试已延后；可以在 Worker Hub 修改 Provider / Model。`,
      source: report.workerId
    })
  }

  private clearTimer(workerId: WorkerId): void {
    const timer = this.timers.get(workerId)
    if (timer) clearTimeout(timer)
    this.timers.delete(workerId)
  }

  private clearTimers(): void {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
  }

  private clearRunning(): void {
    for (const attempt of this.running.values()) clearTimeout(attempt.timer)
    this.running.clear()
  }

  private broadcastConfig(): void {
    if (!this.attached || this.attached.isDestroyed()) return
    this.attached.send(IPC_CHANNELS.workerConfigChanged, this.getConfig())
  }

  private broadcastStatus(): void {
    if (!this.attached || this.attached.isDestroyed()) return
    this.attached.send(
      IPC_CHANNELS.workerStatusChanged,
      WORKER_DEFINITIONS.map((definition) => this.statusFor(definition.id))
    )
  }
}

function sanitizeWorkerReportInput(input: unknown): WorkerReport | null {
  return sanitizeWorkerReport(input)
}
