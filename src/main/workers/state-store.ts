import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isWorkerId,
  type WorkerId,
  type WorkerReport,
  type WorkerRunStatus
} from '../../shared/workers'

const STATE_SCHEMA_VERSION = 1

interface WorkerRuntimeState {
  lastRunAt: string | null
  lastStatus: WorkerRunStatus | null
  lastError: string | null
  consecutiveFailures: number
  nextRunAt: string | null
}

interface WorkerStateDocument {
  schemaVersion: number
  date: string
  calls: Partial<Record<WorkerId, number>>
  workers: Partial<Record<WorkerId, WorkerRuntimeState>>
}

function localDateISO(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function emptyState(workerId: WorkerId): WorkerRuntimeState {
  return {
    lastRunAt: null,
    lastStatus: null,
    lastError: null,
    consecutiveFailures: 0,
    nextRunAt: null
  }
}

/** Daily quotas and scheduler bookkeeping. App-global, like Worker config. */
export class WorkerStateStore {
  private readonly filePath: string
  private document: WorkerStateDocument

  constructor(userDataPath: string) {
    const directory = join(userDataPath, 'workers')
    mkdirSync(directory, { recursive: true })
    this.filePath = join(directory, 'state.json')
    this.document = this.load()
    this.rollover()
  }

  callsToday(workerId: WorkerId): number {
    this.rollover()
    return this.document.calls[workerId] ?? 0
  }

  /** Counts an AI call attempt. Returns false when the daily limit is exhausted. */
  consumeCall(workerId: WorkerId, maxCallsPerDay: number): boolean {
    this.rollover()
    const calls = this.document.calls[workerId] ?? 0
    if (calls >= maxCallsPerDay) return false
    this.document.calls[workerId] = calls + 1
    this.persist()
    return true
  }

  get(workerId: WorkerId): WorkerRuntimeState {
    return { ...emptyState(workerId), ...this.document.workers[workerId] }
  }

  setNextRun(workerId: WorkerId, value: string | null): void {
    const current = this.get(workerId)
    this.document.workers[workerId] = { ...current, nextRunAt: value }
    this.persist()
  }

  resetFailures(workerId: WorkerId): void {
    const current = this.get(workerId)
    this.document.workers[workerId] = {
      ...current,
      lastStatus: null,
      consecutiveFailures: 0,
      lastError: null,
      nextRunAt: new Date().toISOString()
    }
    this.persist()
  }

  recordReport(report: WorkerReport): void {
    const current = this.get(report.workerId)
    const failures =
      report.status === 'error'
        ? current.consecutiveFailures + 1
        : report.status === 'success'
          ? 0
          : current.consecutiveFailures
    const error =
      report.status === 'success' || report.status === 'skipped' || report.status === 'aborted'
        ? null
        : (report.error ?? report.message ?? current.lastError ?? null)
    this.document.workers[report.workerId] = {
      ...current,
      lastRunAt: report.finishedAt || new Date().toISOString(),
      lastStatus: report.status,
      lastError: error,
      consecutiveFailures: failures
    }
    this.persist()
  }

  private rollover(): void {
    const today = localDateISO()
    if (this.document.date === today) return
    this.document.date = today
    this.document.calls = {}
    this.persist()
  }

  private load(): WorkerStateDocument {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
      const parsed = JSON.parse(text) as unknown
      if (typeof parsed !== 'object' || parsed === null) throw new Error('invalid state')
      const input = parsed as Partial<WorkerStateDocument>
      const calls: Partial<Record<WorkerId, number>> = {}
      const workers: Partial<Record<WorkerId, WorkerRuntimeState>> = {}
      if (input.calls && typeof input.calls === 'object') {
        for (const [id, value] of Object.entries(input.calls)) {
          if (!isWorkerId(id) || typeof value !== 'number') continue
          calls[id] = Math.max(0, Math.round(value))
        }
      }
      if (input.workers && typeof input.workers === 'object') {
        for (const [id, value] of Object.entries(input.workers)) {
          if (!isWorkerId(id) || typeof value !== 'object' || value === null) continue
          const rawState = value as Partial<WorkerRuntimeState>
          workers[id] = {
            ...emptyState(id),
            lastRunAt: typeof rawState.lastRunAt === 'string' ? rawState.lastRunAt : null,
            lastStatus:
              typeof rawState.lastStatus === 'string'
                ? (rawState.lastStatus as WorkerRunStatus)
                : null,
            lastError: typeof rawState.lastError === 'string' ? rawState.lastError : null,
            consecutiveFailures:
              typeof rawState.consecutiveFailures === 'number'
                ? Math.max(0, Math.round(rawState.consecutiveFailures))
                : 0,
            nextRunAt: typeof rawState.nextRunAt === 'string' ? rawState.nextRunAt : null
          }
        }
      }
      return {
        schemaVersion: STATE_SCHEMA_VERSION,
        date: typeof input.date === 'string' ? input.date : localDateISO(),
        calls,
        workers
      }
    } catch {
      return {
        schemaVersion: STATE_SCHEMA_VERSION,
        date: localDateISO(),
        calls: {},
        workers: {}
      }
    }
  }

  private persist(): void {
    const serialized = `${JSON.stringify(this.document, null, 2)}\n`
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}
