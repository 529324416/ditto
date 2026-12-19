import type { DittoCliErrorPayload } from '@shared/cli'

/** A renderer-side Tasks command failure that is sent back to main. */
export class CliBridgeError extends Error {
  readonly code: string
  readonly details?: unknown

  constructor(code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'CliBridgeError'
    this.code = code
    this.details = details
  }
}

export function cliErrorPayload(error: unknown): DittoCliErrorPayload {
  if (error instanceof CliBridgeError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {})
    }
  }
  return {
    code: 'TASK_COMMAND_FAILED',
    message: error instanceof Error ? error.message : 'The Tasks command failed.'
  }
}
