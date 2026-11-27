import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { sanitizeMcpConfig, type McpConfig } from '../../../shared/mcp'

function createToken(): string {
  return randomBytes(32).toString('base64url')
}

/**
 * Machine-level MCP config. Kept outside `settings.json` and `ditto-config` so
 * the bearer token is never included in an App configuration export.
 */
export class McpConfigStore {
  private readonly filePath: string
  private config: McpConfig

  constructor(userDataPath: string) {
    this.filePath = join(userDataPath, 'mcp.json')
    let raw: unknown = null
    try {
      raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as unknown
    } catch {
      raw = null
    }
    this.config = sanitizeMcpConfig(raw, createToken())
    this.persist()
  }

  get(): McpConfig {
    return this.config
  }

  update(patch: Partial<McpConfig>): McpConfig {
    this.config = sanitizeMcpConfig({ ...this.config, ...patch }, this.config.token)
    this.persist()
    return this.config
  }

  rotateToken(): McpConfig {
    return this.update({ token: createToken() })
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf8')
    } catch (error) {
      console.warn('[ditto] could not persist the MCP config', error)
    }
  }
}
