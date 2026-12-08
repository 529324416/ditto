import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  sanitizeTranslateConfig,
  type TranslateConfig
} from '../../../shared/translate'

/**
 * Machine-level translate configuration (`<userData>/translate.json`).
 *
 * Credentials are the user's own Baidu APPID / key; they never enter the
 * Workspace, `.ditto` exports or cloud sync. The file is written through a
 * temporary file + rename so a crash cannot truncate it.
 */
export class TranslateConfigStore {
  private readonly filePath: string
  private config: TranslateConfig

  constructor(userDataPath: string) {
    this.filePath = join(userDataPath, 'translate.json')
    this.config = this.load()
  }

  get(): TranslateConfig {
    return sanitizeTranslateConfig(this.config)
  }

  update(input: unknown): TranslateConfig {
    this.config = sanitizeTranslateConfig(input)
    this.persist()
    return this.get()
  }

  private load(): TranslateConfig {
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as unknown
      return sanitizeTranslateConfig(parsed)
    } catch {
      return sanitizeTranslateConfig(null)
    }
  }

  private persist(): void {
    const serialized = `${JSON.stringify(this.config, null, 2)}\n`
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const tempPath = `${this.filePath}.tmp`
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch (error) {
      console.warn('[ditto] could not persist the translate config', error)
    }
  }
}
