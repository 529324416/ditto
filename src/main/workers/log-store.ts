import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  WORKER_LOG_LIMIT,
  WORKER_LOG_RETENTION_DAYS,
  sanitizeWorkerReport,
  type WorkerId,
  type WorkerLogEntry,
  type WorkerReport
} from '../../shared/workers'

interface WorkerLogDocument {
  schemaVersion: number
  entries: WorkerLogEntry[]
}

function isLogEntry(value: unknown): value is WorkerLogEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Partial<WorkerLogEntry>
  return (
    typeof entry.id === 'string' &&
    typeof entry.createdAt === 'string' &&
    sanitizeWorkerReport(entry) !== null
  )
}

/** Mechanical Worker run history. Never stores the AI response text. */
export class WorkerLogStore {
  private readonly filePath: string
  private entries: WorkerLogEntry[]

  constructor(userDataPath: string) {
    const directory = join(userDataPath, 'workers')
    mkdirSync(directory, { recursive: true })
    this.filePath = join(directory, 'logs.json')
    this.entries = this.load()
  }

  list(workerId?: WorkerId, limit = 100): WorkerLogEntry[] {
    const safeLimit = Math.min(500, Math.max(1, Math.round(limit)))
    return this.entries
      .filter((entry) => !workerId || entry.workerId === workerId)
      .slice(0, safeLimit)
      .map((entry) => ({ ...entry }))
  }

  append(report: WorkerReport): WorkerLogEntry {
    const now = new Date().toISOString()
    const entry: WorkerLogEntry = {
      ...report,
      id: crypto.randomUUID(),
      createdAt: now
    }
    this.entries.unshift(entry)
    this.prune()
    this.persist()
    return entry
  }

  private prune(): void {
    const cutoff = Date.now() - WORKER_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000
    this.entries = this.entries
      .filter((entry) => {
        const time = Date.parse(entry.createdAt)
        return Number.isNaN(time) || time >= cutoff
      })
      .slice(0, WORKER_LOG_LIMIT)
  }

  private load(): WorkerLogEntry[] {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
      const parsed = JSON.parse(text) as Partial<WorkerLogDocument>
      if (!Array.isArray(parsed.entries)) return []
      return parsed.entries.filter(isLogEntry).slice(0, WORKER_LOG_LIMIT)
    } catch {
      return []
    }
  }

  private persist(): void {
    const document: WorkerLogDocument = { schemaVersion: 1, entries: this.entries }
    const serialized = `${JSON.stringify(document, null, 2)}\n`
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}
