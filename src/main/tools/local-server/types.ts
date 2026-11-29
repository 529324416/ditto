import type { IncomingMessage, ServerResponse } from 'node:http'
import type { LocalServerRouteId } from '../../../shared/local-server'

/**
 * One routable surface on the shared loopback listener. The LocalServer owns
 * authentication, host / origin guards and body limits; a route only handles
 * its own method / path and response.
 */
export interface LocalServerRoute {
  readonly id: LocalServerRouteId
  readonly label: string
  readonly description: string
  readonly path: string
  readonly methods: readonly string[]
  matches(path: string): boolean
  handle(req: IncomingMessage, res: ServerResponse, body: unknown): Promise<void>
  getTools?(): Promise<string[]>
  getLastError?(): string
  dispose?(): void
}
