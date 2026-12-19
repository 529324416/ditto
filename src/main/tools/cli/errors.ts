/** A CLI command failure that maps directly to a LocalServer response. */
export class DittoCliError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message)
    this.name = 'DittoCliError'
    this.code = code
    this.status = status
    this.details = details
  }
}
