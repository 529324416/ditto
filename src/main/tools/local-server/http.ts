import type { ServerResponse } from 'node:http'

/** Shared JSON response helpers for the LocalServer and its routes. */
export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.headersSent) return
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(JSON.stringify(payload))
}

export function errorPayload(code: string, message: string, details?: unknown): unknown {
  return {
    ok: false,
    error: details === undefined ? { code, message } : { code, message, details }
  }
}
