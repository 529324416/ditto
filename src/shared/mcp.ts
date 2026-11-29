/**
 * MCP route status.
 *
 * The loopback listener, port, token and route toggles are owned by the
 * LocalServer; this contract only describes the `/mcp` route.
 */

export interface McpStatus {
  enabled: boolean
  running: boolean
  serverRunning: boolean
  port: number
  endpoint: string
  token: string
  tools: string[]
  lastError: string
  readOnly: boolean
}
