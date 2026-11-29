import { timingSafeEqual } from 'node:crypto'
import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse
} from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  LOCAL_SERVER_MAX_PORT,
  LOCAL_SERVER_MAX_PORT_ATTEMPTS,
  localServerEndpoint,
  type LocalServerLogEntry,
  type LocalServerRouteId,
  type LocalServerRouteStatus,
  type LocalServerStatus
} from '../../../shared/local-server'
import type { McpStatus } from '../../../shared/mcp'
import { errorPayload, sendJson } from './http'
import { LocalServerConfigStore } from './config-store'
import type { LocalServerRoute } from './types'

const MAX_BODY_BYTES = 1_048_576
const LOG_LIMIT = 50
const RATE_LIMIT_CAPACITY = 30
const RATE_LIMIT_REFILL_PER_SECOND = 2

class HttpBodyError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HttpBodyError'
    this.status = status
  }
}

function listen(server: HttpServer, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = (): void => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, '127.0.0.1')
  })
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let tooLarge = false
    let settled = false
    req.on('data', (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        if (size > MAX_BODY_BYTES * 8) {
          settled = true
          req.destroy()
          reject(new HttpBodyError(413, 'Request body is too large.'))
        }
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      if (tooLarge) {
        reject(new HttpBodyError(413, 'Request body is too large.'))
        return
      }
      if (size === 0) {
        resolve(undefined)
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown)
      } catch {
        reject(new HttpBodyError(400, 'Invalid JSON body.'))
      }
    })
    req.on('error', (error) => {
      if (settled) return
      settled = true
      reject(error)
    })
  })
}

function authorized(header: string | undefined, token: string): boolean {
  if (!header || !token) return false
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match) return false
  const provided = Buffer.from(match[1] ?? '')
  const expected = Buffer.from(token)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return true
  const normalized = host.trim().toLowerCase()
  const name = normalized.startsWith('[')
    ? normalized.slice(0, normalized.indexOf(']') + 1)
    : normalized.split(':')[0]
  return name === '127.0.0.1' || name === 'localhost' || name === '[::1]'
}

function isLoopbackOrigin(origin: string | undefined): boolean {
  if (!origin) return true
  if (origin === 'null') return true
  try {
    const url = new URL(origin)
    return (
      url.hostname === '127.0.0.1' ||
      url.hostname === 'localhost' ||
      url.hostname === '[::1]'
    )
  } catch {
    return false
  }
}

export interface LocalServerServiceOptions {
  userDataPath: string
  getAppVersion: () => string
  routes: LocalServerRoute[]
}

/**
 * One loopback HTTP listener for MCP and the `/api/v1/*` tool routes.
 *
 * Owns the port, bearer token, host / origin guards, body limits, route toggles
 * and a small in-memory request log. Routes only see their own path and method.
 */
export class LocalServerService {
  private readonly store: LocalServerConfigStore
  private readonly routes: LocalServerRoute[]
  private readonly version: string
  private http: HttpServer | null = null
  private port = 0
  private startedAt = ''
  private lastError = ''
  private recent: LocalServerLogEntry[] = []
  private logSeq = 0
  private rateTokens = RATE_LIMIT_CAPACITY
  private rateUpdated = Date.now()

  constructor(options: LocalServerServiceOptions) {
    this.store = new LocalServerConfigStore(options.userDataPath)
    this.routes = options.routes
    this.version = options.getAppVersion()
  }

  async initialize(): Promise<void> {
    if (this.store.get().enabled) await this.start()
  }

  getStatus(): LocalServerStatus {
    const config = this.store.get()
    const port = this.port || config.port
    return {
      enabled: config.enabled,
      running: this.http !== null,
      port,
      endpoint: localServerEndpoint(port),
      token: config.token,
      startedAt: this.startedAt,
      routes: this.routeStatuses(),
      recent: this.recent.map((entry) => ({ ...entry })),
      lastError: this.lastError,
      version: this.version
    }
  }

  async getMcpStatus(): Promise<McpStatus> {
    const config = this.store.get()
    const mcp = this.routes.find((route) => route.id === 'mcp')
    const enabled = config.routes.mcp?.enabled === true
    const serverRunning = this.http !== null
    const port = this.port || config.port
    let tools: string[] = []
    if (enabled && serverRunning && mcp?.getTools) {
      try {
        tools = await mcp.getTools()
      } catch {
        tools = []
      }
    }
    return {
      enabled,
      running: enabled && serverRunning,
      serverRunning,
      port,
      endpoint: `http://127.0.0.1:${port}/mcp`,
      token: config.token,
      tools,
      lastError: this.lastError || (mcp?.getLastError?.() ?? ''),
      readOnly: true
    }
  }

  async setEnabled(enabled: boolean): Promise<LocalServerStatus> {
    this.store.setEnabled(enabled)
    if (enabled) await this.start()
    else await this.stop()
    return this.getStatus()
  }

  rotateToken(): LocalServerStatus {
    this.store.rotateToken()
    return this.getStatus()
  }

  async setPort(port: number): Promise<LocalServerStatus> {
    this.store.setPort(port)
    if (this.http) {
      await this.stop()
      await this.start()
    }
    return this.getStatus()
  }

  async setRouteEnabled(
    id: LocalServerRouteId,
    enabled: boolean
  ): Promise<LocalServerStatus> {
    if (enabled) {
      this.store.update({
        enabled: true,
        routes: { ...this.store.get().routes, [id]: { enabled: true } }
      })
      if (!this.http) await this.start()
    } else {
      this.store.setRouteEnabled(id, false)
    }
    return this.getStatus()
  }

  clearLog(): LocalServerStatus {
    this.recent = []
    return this.getStatus()
  }

  async start(): Promise<void> {
    if (this.http) return
    const basePort = this.store.get().port
    let lastError: unknown = null
    for (let offset = 0; offset < LOCAL_SERVER_MAX_PORT_ATTEMPTS; offset += 1) {
      const port = basePort + offset
      if (port > LOCAL_SERVER_MAX_PORT) break
      const server = createServer((req, res) => {
        void this.handle(req, res)
      })
      server.on('clientError', (_error, socket) => {
        socket.destroy()
      })
      server.requestTimeout = 120_000
      server.headersTimeout = 15_000
      server.keepAliveTimeout = 5_000
      try {
        await listen(server, port)
        this.http = server
        this.port = (server.address() as AddressInfo).port
        this.store.setPort(this.port)
        this.startedAt = new Date().toISOString()
        this.lastError = ''
        this.rateTokens = RATE_LIMIT_CAPACITY
        this.rateUpdated = Date.now()
        return
      } catch (error) {
        lastError = error
        try {
          server.closeAllConnections()
        } catch {
          // The listener never opened.
        }
        try {
          server.close()
        } catch {
          // The listener never opened.
        }
      }
    }
    this.lastError =
      lastError instanceof Error ? lastError.message : 'Could not start the LocalServer.'
  }

  async stop(): Promise<void> {
    const server = this.http
    this.http = null
    this.port = 0
    this.startedAt = ''
    for (const route of this.routes) route.dispose?.()
    if (!server) return
    server.closeAllConnections()
    await new Promise<void>((resolve) => {
      try {
        server.close(() => resolve())
      } catch {
        resolve()
      }
    })
  }

  dispose(): void {
    void this.stop()
  }

  private allowRequest(): boolean {
    const now = Date.now()
    const elapsed = Math.max(0, (now - this.rateUpdated) / 1000)
    this.rateUpdated = now
    this.rateTokens = Math.min(
      RATE_LIMIT_CAPACITY,
      this.rateTokens + elapsed * RATE_LIMIT_REFILL_PER_SECOND
    )
    if (this.rateTokens < 1) return false
    this.rateTokens -= 1
    return true
  }

  private routeStatuses(): LocalServerRouteStatus[] {
    const config = this.store.get()
    return this.routes.map((route) => {
      const enabled = config.routes[route.id]?.enabled === true
      return {
        id: route.id,
        label: route.label,
        description: route.description,
        path: route.path,
        methods: [...route.methods],
        enabled,
        running: enabled && this.http !== null,
        lastError: route.getLastError?.() ?? ''
      }
    })
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = Date.now()
    const method = req.method ?? 'GET'
    const path = (req.url ?? '').split('?')[0] || '/'
    let routeId = '—'
    let errorText = ''
    try {
      if (!isLoopbackHost(req.headers.host)) {
        sendJson(res, 403, errorPayload('FORBIDDEN_HOST', 'Loopback host required.'))
        return
      }
      if (!isLoopbackOrigin(req.headers.origin)) {
        sendJson(res, 403, errorPayload('FORBIDDEN_ORIGIN', 'Loopback origin required.'))
        return
      }
      if (!this.allowRequest()) {
        res.setHeader('Retry-After', '1')
        sendJson(res, 429, errorPayload('RATE_LIMITED', 'Too many requests; retry shortly.'))
        return
      }
      if (!authorized(req.headers.authorization, this.store.get().token)) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="ditto"')
        sendJson(res, 401, errorPayload('UNAUTHORIZED', 'Bearer token required.'))
        return
      }

      if (path === '/api/v1/health' && method === 'GET') {
        routeId = 'health'
        sendJson(res, 200, {
          ok: true,
          data: {
            version: this.version,
            port: this.port || this.store.get().port,
            endpoint: localServerEndpoint(this.port || this.store.get().port),
            startedAt: this.startedAt,
            routes: this.routeStatuses()
          }
        })
        return
      }
      if (path === '/api/v1/capabilities' && method === 'GET') {
        routeId = 'capabilities'
        sendJson(res, 200, {
          ok: true,
          data: {
            version: this.version,
            routes: this.routes.map((route) => ({
              id: route.id,
              label: route.label,
              path: route.path,
              methods: [...route.methods]
            }))
          }
        })
        return
      }

      const route = this.routes.find((entry) => entry.matches(path))
      if (!route) {
        sendJson(res, 404, errorPayload('NOT_FOUND', 'Not found.'))
        return
      }
      routeId = route.id
      if (this.store.get().routes[route.id]?.enabled !== true) {
        sendJson(res, 404, errorPayload('ROUTE_DISABLED', 'This route is disabled.'))
        return
      }

      let body: unknown
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        try {
          body = await readJsonBody(req)
        } catch (error) {
          if (error instanceof HttpBodyError) {
            sendJson(res, error.status, errorPayload('INVALID_BODY', error.message))
            return
          }
          throw error
        }
      }
      await route.handle(req, res, body)
    } catch (error) {
      errorText = error instanceof Error ? error.message : 'Request failed.'
      console.warn('[ditto] local server request failed', error)
      if (!res.headersSent) {
        sendJson(res, 500, errorPayload('INTERNAL_ERROR', 'Request failed.'))
      } else if (!res.writableEnded) {
        res.end()
      }
    } finally {
      this.log({
        method,
        path,
        status: res.statusCode || 500,
        durationMs: Date.now() - started,
        route: routeId,
        error: errorText
      })
    }
  }

  private log(entry: Omit<LocalServerLogEntry, 'id' | 'at'>): void {
    this.logSeq += 1
    this.recent.unshift({
      id: this.logSeq,
      at: new Date().toISOString(),
      ...entry
    })
    if (this.recent.length > LOG_LIMIT) this.recent.length = LOG_LIMIT
  }
}
