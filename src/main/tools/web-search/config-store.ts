import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  WEB_SEARCH_CONFIG_SCHEMA_VERSION,
  sanitizeWebSearchConfig,
  type WebSearchConfig
} from '../../../shared/web-search'

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/**
 * Machine-level Web Search configuration.
 *
 * This is a tool-layer object, not part of the AI provider configuration:
 * future consumers such as the Hot news worker use the same store/service
 * without an AI session. The optional DeepSeek Search credentials live here as
 * a sub-object of the tool.
 */
export class WebSearchConfigStore {
  private readonly userDataPath: string
  private readonly filePath: string
  private config: WebSearchConfig

  constructor(userDataPath: string) {
    this.userDataPath = userDataPath
    this.filePath = join(userDataPath, 'web-search.json')
    this.config = this.load()
  }

  get(): WebSearchConfig {
    return sanitizeWebSearchConfig(this.config)
  }

  update(input: unknown): WebSearchConfig {
    this.config = sanitizeWebSearchConfig(input)
    this.persist()
    return this.get()
  }

  private load(): WebSearchConfig {
    const own = this.readJson(this.filePath)
    if (own) return sanitizeWebSearchConfig(own)

    // One-time migration from the earlier layouts: non-secret settings lived in
    // settings.json and the DeepSeek credentials lived in ai/config.json. The
    // store is created before AiConfigStore, so the raw file is still available.
    const settings = this.readJson(join(this.userDataPath, 'settings.json'))
    const ai = this.readJson(join(this.userDataPath, 'ai', 'config.json'))
    const legacySettings = asRecord(settings?.webSearch)
    const legacyAi = asRecord(ai?.webSearch)
    const chatDeepseek = asRecord(asRecord(ai?.providers).deepseek)
    const migrated = sanitizeWebSearchConfig({
      ...legacySettings,
      deepseek: {
        baseUrl:
          typeof legacyAi.baseUrl === 'string'
            ? legacyAi.baseUrl
            : typeof chatDeepseek.baseUrl === 'string'
              ? chatDeepseek.baseUrl
              : undefined,
        apiKey:
          typeof legacyAi.apiKey === 'string'
            ? legacyAi.apiKey
            : typeof chatDeepseek.apiKey === 'string'
              ? chatDeepseek.apiKey
              : ''
      }
    })
    this.persist(migrated)
    return migrated
  }

  private readJson(path: string): Record<string, unknown> | null {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }

  private persist(config: WebSearchConfig = this.config): void {
    const serialized = `${JSON.stringify(
      { ...config, schemaVersion: WEB_SEARCH_CONFIG_SCHEMA_VERSION },
      null,
      2
    )}\n`
    const directory = dirname(this.filePath)
    try {
      mkdirSync(directory, { recursive: true })
      const tempPath = `${this.filePath}.tmp`
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      try {
        mkdirSync(directory, { recursive: true })
        writeFileSync(this.filePath, serialized, 'utf8')
      } catch (error) {
        console.warn('[ditto] could not persist the web search config', error)
      }
    }
  }
}
