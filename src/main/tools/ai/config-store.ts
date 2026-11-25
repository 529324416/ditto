import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AI_CONFIG_SCHEMA_VERSION, sanitizeAiConfig, type AiConfig } from '../../../shared/ai'

/**
 * Application-global AI provider configuration.
 *
 * This is deliberately not workspace data: API keys and model choices belong to
 * the machine, not to one workspace folder, and they must never travel in a
 * `.ditto` export. The key is stored as plain text (by request); the file lives
 * under `<userData>/ai/config.json`.
 */
export class AiConfigStore {
  private readonly filePath: string
  private config: AiConfig

  constructor(userDataPath: string) {
    const directory = join(userDataPath, 'ai')
    mkdirSync(directory, { recursive: true })
    this.filePath = join(directory, 'config.json')
    this.config = this.load()
  }

  get(): AiConfig {
    return sanitizeAiConfig(this.config)
  }

  update(input: unknown): AiConfig {
    this.config = sanitizeAiConfig(input)
    this.persist()
    return this.get()
  }

  private load(): AiConfig {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as unknown
      const config = sanitizeAiConfig(parsed)
      // Schema 2 drops the retired `custom` relay and adds MiniMax / Qwen.
      // Persisting the sanitized document removes the retired provider entry
      // (and its stored key) instead of leaving it on disk forever.
      const version =
        typeof parsed === 'object' && parsed !== null
          ? (parsed as { schemaVersion?: unknown }).schemaVersion
          : undefined
      if (version !== AI_CONFIG_SCHEMA_VERSION) this.persist(config)
      return config
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      if (!missing) {
        console.warn('[ditto] ai config could not be read, falling back to defaults', error)
      }
      const config = sanitizeAiConfig(null)
      // Only create the file when it did not exist. A corrupt file is left in
      // place so the user can inspect or repair it instead of silently losing
      // an API key.
      if (missing) this.persist(config)
      return config
    }
  }

  private persist(config: AiConfig = this.config): void {
    const serialized = `${JSON.stringify(config, null, 2)}\n`
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      // Windows can refuse the rename while another process holds the target;
      // fall back to a direct write so the config still persists.
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}
