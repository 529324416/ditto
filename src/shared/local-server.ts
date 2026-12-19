/**
 * LocalServer contract.
 *
 * Ditto hosts one loopback HTTP listener. It owns the port, bearer token and
 * route toggles; MCP and the `/api/v1/*` tools are routes on that listener.
 * The token is machine-level state and never enters the Workspace, `.ditto`
 * archives or the App `ditto-config` export.
 */

export const LOCAL_SERVER_CONFIG_SCHEMA_VERSION = 1
export const LOCAL_SERVER_DEFAULT_PORT = 43110
export const LOCAL_SERVER_MIN_PORT = 1024
export const LOCAL_SERVER_MAX_PORT = 65535
export const LOCAL_SERVER_TOKEN_MIN_LENGTH = 16
export const LOCAL_SERVER_TOKEN_MAX_LENGTH = 256
export const LOCAL_SERVER_MAX_PORT_ATTEMPTS = 10

export const LOCAL_SERVER_ROUTE_IDS = ['mcp', 'message-box', 'cli'] as const
export type LocalServerRouteId = (typeof LOCAL_SERVER_ROUTE_IDS)[number]

export interface LocalServerRouteConfig {
  enabled: boolean
}

export interface LocalServerConfig {
  schemaVersion: number
  enabled: boolean
  port: number
  token: string
  createdAt: string
  routes: Partial<Record<LocalServerRouteId, LocalServerRouteConfig>>
}

export interface LocalServerRouteStatus {
  id: LocalServerRouteId
  label: string
  description: string
  path: string
  methods: string[]
  enabled: boolean
  running: boolean
  lastError: string
}

export interface LocalServerLogEntry {
  id: number
  at: string
  method: string
  path: string
  status: number
  durationMs: number
  route: string
  error: string
}

export interface LocalServerStatus {
  enabled: boolean
  running: boolean
  port: number
  endpoint: string
  token: string
  startedAt: string
  routes: LocalServerRouteStatus[]
  recent: LocalServerLogEntry[]
  lastError: string
  version: string
}

export function isLocalServerRouteId(value: unknown): value is LocalServerRouteId {
  return typeof value === 'string' && (LOCAL_SERVER_ROUTE_IDS as readonly string[]).includes(value)
}

export function isLocalServerPort(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= LOCAL_SERVER_MIN_PORT &&
    value <= LOCAL_SERVER_MAX_PORT
  )
}

export function localServerEndpoint(port: number): string {
  return `http://127.0.0.1:${port}`
}

export function sanitizeLocalServerConfig(
  value: unknown,
  fallbackToken: string
): LocalServerConfig {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const token =
    typeof raw.token === 'string' &&
    raw.token.length >= LOCAL_SERVER_TOKEN_MIN_LENGTH &&
    raw.token.length <= LOCAL_SERVER_TOKEN_MAX_LENGTH &&
    !/\s/.test(raw.token)
      ? raw.token
      : fallbackToken
  const routesSource =
    raw.routes && typeof raw.routes === 'object' && !Array.isArray(raw.routes)
      ? (raw.routes as Record<string, unknown>)
      : {}
  const routes: Partial<Record<LocalServerRouteId, LocalServerRouteConfig>> = {}
  for (const id of LOCAL_SERVER_ROUTE_IDS) {
    const entry = routesSource[id]
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      routes[id] = { enabled: (entry as Record<string, unknown>).enabled === true }
    }
  }
  return {
    schemaVersion: LOCAL_SERVER_CONFIG_SCHEMA_VERSION,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    port: isLocalServerPort(raw.port) ? raw.port : LOCAL_SERVER_DEFAULT_PORT,
    token,
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt
        ? raw.createdAt
        : new Date().toISOString(),
    routes
  }
}
