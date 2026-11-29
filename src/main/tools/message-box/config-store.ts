import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  MESSAGE_BOX_MAX_TEXT,
  sanitizeMessageBoxConfig,
  type MessageBoxConfig
} from '../../../shared/message-box'

/**
 * Machine-level Message Box configuration. Profiles, defaults and limits live
 * outside the Workspace; the LocalServer token is stored separately.
 */
export class MessageBoxConfigStore {
  private readonly filePath: string
  private config: MessageBoxConfig

  constructor(userDataPath: string) {
    this.filePath = join(userDataPath, 'message-box.json')
    this.config = sanitizeMessageBoxConfig(this.readFile())
    // The translation helper sends source + translation in one message box; keep
    // the persisted limit large enough for a full 12k/12k translation result.
    if (this.config.maxBodyChars < MESSAGE_BOX_MAX_TEXT) {
      this.config = { ...this.config, maxBodyChars: MESSAGE_BOX_MAX_TEXT }
    }
    this.persist()
  }

  get(): MessageBoxConfig {
    return this.config
  }

  update(value: unknown): MessageBoxConfig {
    this.config = sanitizeMessageBoxConfig(value)
    this.persist()
    return this.config
  }

  private readFile(): unknown {
    try {
      return JSON.parse(readFileSync(this.filePath, 'utf8')) as unknown
    } catch {
      return null
    }
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const temp = `${this.filePath}.tmp`
      writeFileSync(temp, `${JSON.stringify(this.config, null, 2)}\n`, 'utf8')
      renameSync(temp, this.filePath)
    } catch (error) {
      console.warn('[ditto] could not persist the message box config', error)
    }
  }
}
