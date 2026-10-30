import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  WORKER_CONFIG_SCHEMA_VERSION,
  createDefaultWorkerConfig,
  sanitizeWorkerConfig,
  sanitizeWorkerConfigDocument,
  type WorkerConfig,
  type WorkerConfigDocument,
  type WorkerId
} from '../../shared/workers'

/** Application-global Worker configuration, never part of a Workspace export. */
export class WorkerConfigStore {
  private readonly filePath: string
  private config: WorkerConfigDocument

  constructor(userDataPath: string) {
    const directory = join(userDataPath, 'workers')
    mkdirSync(directory, { recursive: true })
    this.filePath = join(directory, 'workers.json')
    this.config = this.load()
  }

  get(): WorkerConfigDocument {
    return sanitizeWorkerConfigDocument(this.config)
  }

  getWorker(workerId: WorkerId): WorkerConfig {
    return this.get().workers[workerId] ?? createDefaultWorkerConfig(workerId)
  }

  update(workerId: WorkerId, input: unknown): WorkerConfig {
    const previous = this.get()
    const nextConfig = sanitizeWorkerConfig(input)
    const next: WorkerConfigDocument = {
      schemaVersion: WORKER_CONFIG_SCHEMA_VERSION,
      workers: { ...previous.workers, [workerId]: nextConfig }
    }
    this.config = next
    this.persist()
    return nextConfig
  }

  private load(): WorkerConfigDocument {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
      return sanitizeWorkerConfigDocument(JSON.parse(text) as unknown)
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      const config = sanitizeWorkerConfigDocument(null)
      if (missing) this.persist(config)
      else console.warn('[ditto] worker config could not be read, falling back to defaults', error)
      return config
    }
  }

  private persist(config: WorkerConfigDocument = this.config): void {
    const serialized = `${JSON.stringify(config, null, 2)}\n`
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}
