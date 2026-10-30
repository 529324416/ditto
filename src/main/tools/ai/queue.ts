import type { AiAdapterKind } from '../../../shared/ai'
import { AiError } from './adapters'

interface Waiter {
  resolve: (release: () => void) => void
  reject: (error: unknown) => void
  signal?: AbortSignal
  onAbort?: () => void
}

const LIMITS: Record<AiAdapterKind, number> = {
  ollama: 1,
  openai: 2
}

/**
 * Small per-adapter FIFO. Local Ollama runs one request at a time; cloud
 * providers get a little more concurrency. This is the central place where
 * Worker and console requests share capacity.
 */
export class AiRequestQueue {
  private readonly active = new Map<AiAdapterKind, number>()
  private readonly waiters = new Map<AiAdapterKind, Waiter[]>()

  async acquire(kind: AiAdapterKind, signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) throw new AiError('aborted', 'Request aborted.')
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
          reject(new AiError('aborted', 'Request aborted.'))
        }
        signal.addEventListener('abort', waiter.onAbort, { once: true })
      }
      const queue = this.waiters.get(kind) ?? []
      queue.push(waiter)
      this.waiters.set(kind, queue)
    })
  }

  private releaseFn(kind: AiAdapterKind): () => void {
    let released = false
    return () => {
      if (released) return
      released = true
      const active = Math.max(0, (this.active.get(kind) ?? 1) - 1)
      this.active.set(kind, active)
      this.drain(kind)
    }
  }

  private drain(kind: AiAdapterKind): void {
    const limit = LIMITS[kind] ?? 1
    const queue = this.waiters.get(kind)
    if (!queue) return
    while ((this.active.get(kind) ?? 0) < limit && queue.length > 0) {
      const waiter = queue.shift()
      if (!waiter) break
      if (waiter.signal?.aborted) {
        waiter.reject(new AiError('aborted', 'Request aborted.'))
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

  private removeWaiter(kind: AiAdapterKind, waiter: Waiter): void {
    const queue = this.waiters.get(kind)
    if (!queue) return
    const index = queue.indexOf(waiter)
    if (index >= 0) queue.splice(index, 1)
    if (queue.length === 0) this.waiters.delete(kind)
  }
}
