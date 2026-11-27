import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse
} from 'node:http'
import type { AddressInfo } from 'node:net'
import { timingSafeEqual } from 'node:crypto'
import { Server as McpSdkServer } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool
} from '@modelcontextprotocol/sdk/types.js'
import type { ToolCallResult, ToolDefinition } from 'wireclaw'
import { MCP_MAX_PORT, mcpEndpoint, type McpStatus } from '../../../shared/mcp'
import { McpConfigStore } from './config-store'
import { McpToolHost, type McpToolHostOptions } from './tool-host'

const MAX_BODY_BYTES = 1_048_576
const MAX_PORT_ATTEMPTS = 10

export interface McpServerServiceOptions extends McpToolHostOptions {
  getAppVersion: () => string
}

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
        // A well-formed client stops at the response; a hostile one is cut off
        // once it is far past the limit.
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
  // Some desktop MCP clients run their fetch in a context that reports a null
  // origin; the bearer token is still required, so this is not a bypass.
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

function toMcpTool(tool: ToolDefinition): Tool {
  const schema = tool.inputSchema as unknown as Record<string, unknown>
  const mapped: Tool = {
    name: tool.name,
    description: tool.description,
    inputSchema: { ...schema, type: 'object' } as Tool['inputSchema']
  }
  if (tool.title) mapped.title = tool.title
  if (tool.annotations) {
    const annotations: NonNullable<Tool['annotations']> = {}
    if (tool.annotations.readOnlyHint !== undefined) {
      annotations.readOnlyHint = tool.annotations.readOnlyHint
    }
    if (tool.annotations.destructiveHint !== undefined) {
      annotations.destructiveHint = tool.annotations.destructiveHint
    }
    if (tool.annotations.idempotentHint !== undefined) {
      annotations.idempotentHint = tool.annotations.idempotentHint
    }
    if (tool.annotations.openWorldHint !== undefined) {
      annotations.openWorldHint = tool.annotations.openWorldHint
    }
    if (Object.keys(annotations).length > 0) mapped.annotations = annotations
  }
  return mapped
}

function toMcpResult(result: ToolCallResult): CallToolResult {
  const content: CallToolResult['content'] = []
  if (typeof result.content === 'string') {
    if (result.content) content.push({ type: 'text', text: result.content })
  } else {
    for (const part of result.content) {
      if (part.type === 'text') content.push({ type: 'text', text: part.text })
      else {
        content.push({
          type: 'text',
          text: `[attachment ${part.attachment.contentHash}]`
        })
      }
    }
  }
  for (const attachment of result.attachments ?? []) {
    if (attachment.kind === 'bytes' && attachment.mimeType?.startsWith('image/')) {
      content.push({
        type: 'image',
        data: Buffer.from(attachment.data).toString('base64'),
        mimeType: attachment.mimeType
      })
    } else if (attachment.kind === 'url') {
      content.push({
        type: 'resource_link',
        uri: attachment.url,
        name: attachment.name ?? attachment.url
      })
    } else {
      content.push({
        type: 'text',
        text: `[attachment ${attachment.name ?? 'file'}]`
      })
    }
  }
  if (content.length === 0) content.push({ type: 'text', text: 'Done.' })
  const mapped: CallToolResult = {
    content,
    isError: result.status.isSuccess !== true
  }
  if (result.structuredContent) {
    mapped.structuredContent = result.structuredContent as Record<string, unknown>
  }
  return mapped
}

/**
 * Loopback MCP server (Streamable HTTP, stateless).
 *
 * External clients are not Ditto Sessions: there is no renderer approval
 * surface on the wire, so this build exposes only `readOnlyHint` tools. Write
 * tools stay hidden until the in-app confirmation flow is implemented.
 */
export class McpServerService {
  private readonly store: McpConfigStore
  private readonly host: McpToolHost
  private readonly version: string
  private http: HttpServer | null = null
  private port = 0
  private lastError = ''

  constructor(options: McpServerServiceOptions) {
    this.store = new McpConfigStore(options.userDataPath)
    this.host = new McpToolHost(options)
    this.version = options.getAppVersion()
  }

  async initialize(): Promise<void> {
    if (this.store.get().enabled) await this.start()
  }

  async getStatus(): Promise<McpStatus> {
    const config = this.store.get()
    let tools: string[] = []
    try {
      tools = (await this.host.listTools()).map((tool) => tool.name)
    } catch {
      tools = []
    }
    const port = this.port || config.port
    return {
      enabled: config.enabled,
      running: this.http !== null,
      port,
      endpoint: mcpEndpoint(port),
      token: config.token,
      tools,
      lastError: this.lastError,
      readOnly: true
    }
  }

  async setEnabled(enabled: boolean): Promise<McpStatus> {
    this.store.update({ enabled: enabled === true })
    if (enabled) await this.start()
    else await this.stop()
    return await this.getStatus()
  }

  async rotateToken(): Promise<McpStatus> {
    this.store.rotateToken()
    return await this.getStatus()
  }

  async start(): Promise<void> {
    if (this.http) return
    const basePort = this.store.get().port
    let lastError: unknown = null
    for (let offset = 0; offset < MAX_PORT_ATTEMPTS; offset += 1) {
      const port = basePort + offset
      if (port > MCP_MAX_PORT) break
      const server = createServer((req, res) => {
        void this.handle(req, res)
      })
      server.on('clientError', (_error, socket) => {
        socket.destroy()
      })
      try {
        await listen(server, port)
        this.http = server
        this.port = (server.address() as AddressInfo).port
        this.store.update({ port: this.port })
        this.lastError = ''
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
      lastError instanceof Error ? lastError.message : 'Could not start the MCP server.'
  }

  async stop(): Promise<void> {
    const server = this.http
    this.http = null
    this.port = 0
    this.host.dispose()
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

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      if (req.method !== 'POST') {
        this.sendText(res, 405, 'Method Not Allowed')
        return
      }
      const path = (req.url ?? '').split('?')[0]
      if (path !== '/mcp' && path !== '/mcp/') {
        this.sendText(res, 404, 'Not Found')
        return
      }
      if (!isLoopbackHost(req.headers.host)) {
        this.sendText(res, 403, 'Forbidden host')
        return
      }
      if (!isLoopbackOrigin(req.headers.origin)) {
        this.sendText(res, 403, 'Forbidden origin')
        return
      }
      if (!authorized(req.headers.authorization, this.store.get().token)) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="ditto"')
        this.sendText(res, 401, 'Unauthorized')
        return
      }

      let body: unknown
      try {
        body = await readJsonBody(req)
      } catch (error) {
        if (error instanceof HttpBodyError) {
          this.sendText(res, error.status, error.message)
          return
        }
        throw error
      }

      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
      const server = this.createSdkServer()
      let closed = false
      const close = (): void => {
        if (closed) return
        closed = true
        void transport.close().catch(() => undefined)
        void server.close().catch(() => undefined)
      }
      res.on('close', close)
      try {
        await server.connect(transport)
        await transport.handleRequest(req, res, body)
      } catch (error) {
        close()
        console.warn('[ditto] mcp transport failed', error)
        if (!res.headersSent) this.sendText(res, 500, 'MCP request failed')
        else if (!res.writableEnded) res.end()
      }
    } catch (error) {
      console.warn('[ditto] mcp request failed', error)
      if (!res.headersSent) this.sendText(res, 500, 'MCP request failed')
    }
  }

  private createSdkServer(): McpSdkServer {
    const server = new McpSdkServer(
      { name: 'ditto', version: this.version },
      {
        capabilities: { tools: {} },
        instructions:
          'Ditto workspace tools over a loopback-only, read-only MCP endpoint. ' +
          'Call tools/list for the available read tools. Write tools are not exposed in this build.'
      }
    )
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      let tools: ToolDefinition[] = []
      try {
        tools = await this.host.listTools()
      } catch {
        tools = []
      }
      return { tools: tools.map(toMcpTool) }
    })
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      return await this.callTool(
        request.params.name,
        request.params.arguments ?? {}
      )
    })
    return server
  }

  private async callTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<CallToolResult> {
    if (!name) {
      return { content: [{ type: 'text', text: 'Missing tool name.' }], isError: true }
    }
    try {
      return toMcpResult(await this.host.callTool(name, args))
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: error instanceof Error ? error.message : 'Tool call failed.'
          }
        ],
        isError: true
      }
    }
  }

  private sendText(res: ServerResponse, status: number, message: string): void {
    if (res.headersSent) return
    res.statusCode = status
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(message)
  }
}
