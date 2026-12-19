import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import {
  LOCAL_SERVER_DEFAULT_PORT,
  isLocalServerPort,
  sanitizeLocalServerConfig,
  type LocalServerConfig,
  type LocalServerRouteId
} from '../../../shared/local-server'

function createToken(): string {
  return randomBytes(32).toString('base64url')
}

interface LegacyMcpConfig {
  enabled?: boolean
  port?: number
  token?: string
}

function readLegacyMcp(userDataPath: string): LegacyMcpConfig | null {
  try {
    const raw = JSON.parse(readFileSync(join(userDataPath, 'mcp.json'), 'utf8')) as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    return raw as LegacyMcpConfig
  } catch {
    return null
  }
}

/**
 * Machine-level LocalServer config. Kept outside `settings.json` and
 * `ditto-config` so the bearer token is never exported.
 *
 * A first launch after the MCP-only build imports `mcp.json` (port, token and
 * MCP route enabled) and renames it to `mcp.json.v1.bak`.
 */
export class LocalServerConfigStore {
  private readonly filePath: string
  private config: LocalServerConfig

  constructor(userDataPath: string) {
    this.filePath = join(userDataPath, 'local-server.json')
    const existing = this.readFile()
    if (existing) {
      this.config = sanitizeLocalServerConfig(existing, createToken())
    } else {
      const legacy = readLegacyMcp(userDataPath)
      this.config = sanitizeLocalServerConfig(
        {
          enabled: true,
          port:
            legacy && isLocalServerPort(legacy.port) ? legacy.port : LOCAL_SERVER_DEFAULT_PORT,
          token: typeof legacy?.token === 'string' ? legacy.token : undefined,
          routes: {
            mcp: { enabled: legacy?.enabled === true },
            'message-box': { enabled: true },
            cli: { enabled: true }
          }
        },
        createToken()
      )
      this.persist()
      if (legacy) {
        try {
          renameSync(join(userDataPath, 'mcp.json'), join(userDataPath, 'mcp.json.v1.bak'))
        } catch {
          // A backup is best-effort; the new config is already written.
        }
      }
    }
    if (!this.config.routes['message-box']) {
      this.config = {
        ...this.config,
        routes: { ...this.config.routes, 'message-box': { enabled: true } }
      }
    }
    // The CLI route is a read/write Tasks surface; it ships enabled and can be
    // turned off on the Local Server page. Existing configs without the entry
    // are upgraded here instead of surfacing as disabled after an update.
    if (!this.config.routes.cli) {
      this.config = {
        ...this.config,
        routes: { ...this.config.routes, cli: { enabled: true } }
      }
    }
    this.persist()
  }

  get(): LocalServerConfig {
    return this.config
  }

  update(patch: Partial<LocalServerConfig>): LocalServerConfig {
    const nextRoutes = { ...this.config.routes, ...(patch.routes ?? {}) }
    this.config = sanitizeLocalServerConfig(
      { ...this.config, ...patch, routes: nextRoutes },
      this.config.token
    )
    this.persist()
    return this.config
  }

  setEnabled(enabled: boolean): LocalServerConfig {
    return this.update({ enabled })
  }

  rotateToken(): LocalServerConfig {
    return this.update({ token: createToken() })
  }

  setPort(port: number): LocalServerConfig {
    if (!isLocalServerPort(port)) {
      throw new Error('LocalServer port must be an integer between 1024 and 65535.')
    }
    return this.update({ port })
  }

  setRouteEnabled(id: LocalServerRouteId, enabled: boolean): LocalServerConfig {
    return this.update({ routes: { [id]: { enabled } } })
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
      console.warn('[ditto] could not persist the LocalServer config', error)
    }
  }
}
