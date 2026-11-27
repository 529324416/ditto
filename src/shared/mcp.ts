/**
 * MCP server contracts.
 *
 * External AI clients connect to Ditto over a loopback Streamable HTTP
 * endpoint. This build exposes only read-only tools; write tools are filtered
 * out of `tools/list` until the in-app confirmation flow lands.
 */

export const MCP_CONFIG_SCHEMA_VERSION = 1
export const MCP_DEFAULT_PORT = 43110
export const MCP_MIN_PORT = 1024
export const MCP_MAX_PORT = 65535
export const MCP_TOKEN_MIN_LENGTH = 16
export const MCP_TOKEN_MAX_LENGTH = 256

export interface McpConfig {
  schemaVersion: number
  enabled: boolean
  port: number
  token: string
  createdAt: string
}

export interface McpStatus {
  enabled: boolean
  running: boolean
  port: number
  endpoint: string
  token: string
  tools: string[]
  lastError: string
  readOnly: boolean
}

export function isMcpPort(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MCP_MIN_PORT &&
    value <= MCP_MAX_PORT
  )
}

export function mcpEndpoint(port: number): string {
  return `http://127.0.0.1:${port}/mcp`
}

export function sanitizeMcpConfig(value: unknown, fallbackToken: string): McpConfig {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const token =
    typeof raw.token === 'string' &&
    raw.token.length >= MCP_TOKEN_MIN_LENGTH &&
    raw.token.length <= MCP_TOKEN_MAX_LENGTH &&
    !/\s/.test(raw.token)
      ? raw.token
      : fallbackToken
  return {
    schemaVersion: MCP_CONFIG_SCHEMA_VERSION,
    enabled: raw.enabled === true,
    port: isMcpPort(raw.port) ? raw.port : MCP_DEFAULT_PORT,
    token,
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt
        ? raw.createdAt
        : new Date().toISOString()
  }
}
