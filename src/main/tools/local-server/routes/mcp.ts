import type { IncomingMessage, ServerResponse } from 'node:http'
import { Server as McpSdkServer } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool
} from '@modelcontextprotocol/sdk/types.js'
import type { ToolCallResult, ToolDefinition } from 'wireclaw'
import { McpToolHost, type McpToolHostOptions } from '../../mcp/tool-host'
import type { LocalServerRoute } from '../types'

export interface McpRouteOptions extends McpToolHostOptions {
  getAppVersion: () => string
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
 * `/mcp` route on the LocalServer.
 *
 * The listener, bearer token, host / origin guards and body limits live in
 * LocalServerService. This route keeps the previous MCP behaviour: stateless
 * Streamable HTTP, read-only tools only.
 */
export class McpRoute implements LocalServerRoute {
  readonly id = 'mcp' as const
  readonly label = 'MCP'
  readonly description = 'Model Context Protocol endpoint for external AI clients.'
  readonly path = '/mcp'
  readonly methods = ['POST'] as const

  private readonly host: McpToolHost
  private readonly version: string
  private lastError = ''

  constructor(options: McpRouteOptions) {
    this.host = new McpToolHost(options)
    this.version = options.getAppVersion()
  }

  matches(path: string): boolean {
    return path === this.path || path === `${this.path}/`
  }

  async handle(req: IncomingMessage, res: ServerResponse, body: unknown): Promise<void> {
    if (req.method !== 'POST') {
      this.sendText(res, 405, 'Method Not Allowed')
      return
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
      this.lastError = ''
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'MCP request failed.'
      close()
      console.warn('[ditto] mcp transport failed', error)
      if (!res.headersSent) this.sendText(res, 500, 'MCP request failed')
      else if (!res.writableEnded) res.end()
    }
  }

  async getTools(): Promise<string[]> {
    try {
      return (await this.host.listTools()).map((tool) => tool.name)
    } catch {
      return []
    }
  }

  getLastError(): string {
    return this.lastError
  }

  dispose(): void {
    this.host.dispose()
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
      return await this.callTool(request.params.name, request.params.arguments ?? {})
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
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.end(message)
  }
}
