export type WebSearchErrorCode =
  | 'disabled'
  | 'config'
  | 'blocked'
  | 'timeout'
  | 'network'
  | 'rate'
  | 'invalid'
  | 'empty'

/** A classified failure that the provider chain reports as an attempt. */
export class WebSearchError extends Error {
  readonly code: WebSearchErrorCode

  constructor(code: WebSearchErrorCode, message: string) {
    super(message)
    this.name = 'WebSearchError'
    this.code = code
  }
}

export function describeWebSearchError(error: unknown): string {
  if (error instanceof WebSearchError) return error.message
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new WebSearchError('timeout', 'The search timed out.'))
      return
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    const onAbort = (): void => {
      if (timer) clearTimeout(timer)
      reject(new WebSearchError('timeout', 'The search timed out.'))
    }
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new WebSearchError('timeout', message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}
