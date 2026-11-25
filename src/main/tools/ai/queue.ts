import type { AiProviderId } from '../../../shared/ai'

interface Waiter {
  resolve: (release: () => void) => void
  reject: (error: unknown) => void
  signal?: AbortSignal
  onAbort?: () => void
}

/**
 * Wireclaw owns provider protocols, not scheduling. Ditto keeps a small
 * per-provider FIFO so a local Ollama instance is never overloaded and cloud
 * calls stay bounded; Worker and AI Console requests share the same capacity.
 */
const LIMITS: Record<AiProviderId, number> = {
  ollama: 1,
  deepseek: 2,
  minimax: 2,
  qwen: 2
}

function abortedError(): Error {
  const error = new Error('Request aborted.')
  error.name = 'AbortError'
  return error
}

export class AiRequestQueue {
  private readonly active = new Map<AiProviderId, number>()
  private readonly waiters = new Map<AiProviderId, Waiter[]>()

  async acquire(kind: AiProviderId, signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) throw abortedError()
    const limit = LIMITS[kind] ?? 1
    const active = this.active.get(kind) ?? 0
    if (active < limit) {
      this.active.set(kind, active + 1)
      return this.releaseFn(kind)
    }

    return new Promise<() => void>((resolve, reject) => {
      const waiter: Waiter = { resolve, reject, signal }
      if (signal) {
        waiter.onAbort = () => {
          this.removeWaiter(kind, waiter)
          reject(abortedError())
        }
        signal.addEventListener('abort', waiter.onAbort, { once: true })
      }
      const queue = this.waiters.get(kind) ?? []
      queue.push(waiter)
      this.waiters.set(kind, queue)
    })
  }

  private releaseFn(kind: AiProviderId): () => void {
    let released = false
    return () => {
      if (released) return
      released = true
      const active = Math.max(0, (this.active.get(kind) ?? 1) - 1)
      this.active.set(kind, active)
      this.drain(kind)
    }
  }

  private drain(kind: AiProviderId): void {
    const limit = LIMITS[kind] ?? 1
    const queue = this.waiters.get(kind)
    if (!queue) return
    while ((this.active.get(kind) ?? 0) < limit && queue.length > 0) {
      const waiter = queue.shift()
      if (!waiter) break
      if (waiter.signal?.aborted) {
        waiter.reject(abortedError())
        continue
      }
      if (waiter.signal && waiter.onAbort) {
        waiter.signal.removeEventListener('abort', waiter.onAbort)
      }
      this.active.set(kind, (this.active.get(kind) ?? 0) + 1)
      waiter.resolve(this.releaseFn(kind))
    }
    if (queue.length === 0) this.waiters.delete(kind)
  }

  private removeWaiter(kind: AiProviderId, waiter: Waiter): void {
    const queue = this.waiters.get(kind)
    if (!queue) return
    const index = queue.indexOf(waiter)
    if (index >= 0) queue.splice(index, 1)
    if (queue.length === 0) this.waiters.delete(kind)
  }
}
