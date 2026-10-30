import {
  AI_PROVIDERS,
  AI_REQUEST_ID_MAX_LENGTH,
  aiProviderDefinition,
  isAiProviderId,
  sanitizeAiChatOptions,
  sanitizeAiMessages,
  type AiChatOptions,
  type AiChatResponse,
  type AiConfig,
  type AiErrorInfo,
  type AiMessage,
  type AiModelsResponse,
  type AiProviderConfig,
  type AiProviderDefinition,
  type AiProviderId,
  type AiProviderStatus,
  type AiStatusResponse,
  type AiStreamEvent,
  type AiTestResponse
} from '../../../shared/ai'
import { AiConfigStore } from './config-store'
import { adapterFor, aiErrorInfo, type AiAdapter } from './adapters'
import { AiRequestQueue } from './queue'

interface ResolvedProvider {
  id: AiProviderId
  definition: AiProviderDefinition
  config: AiProviderConfig
  adapter: AiAdapter
}

/**
 * Main-process owner of the AI tool layer. The renderer never talks to a model
 * provider directly: it sends messages through typed IPC and receives stream
 * events back. This keeps keys, timeouts and network errors out of the UI.
 *
 * It also owns the shared provider queues, per-consumer quotas and the cached
 * availability snapshot used by AI Console and WorkerHub.
 */
export class AiService {
  private readonly store: AiConfigStore
  private readonly controllers = new Map<string, AbortController>()
  private readonly queue = new AiRequestQueue()
  private readonly health = new Map<AiProviderId, AiProviderStatus>()
  private usageGuard: ((consumerId: string) => boolean) | null = null

  constructor(userDataPath: string) {
    this.store = new AiConfigStore(userDataPath)
  }

  setUsageGuard(guard: (consumerId: string) => boolean): void {
    this.usageGuard = guard
  }

  getConfig(): AiConfig {
    return this.store.get()
  }

  updateConfig(input: unknown): AiConfig {
    return this.store.update(input)
  }

  getStatus(): AiStatusResponse {
    return {
      statuses: AI_PROVIDERS.map(
        (provider) =>
          this.health.get(provider.id) ?? {
            providerId: provider.id,
            ok: false,
            checkedAt: null
          }
      )
    }
  }

  private recordHealth(
    providerId: AiProviderId,
    ok: boolean,
    latencyMs?: number,
    error?: AiErrorInfo
  ): void {
    if (!ok && error && (error.kind === 'aborted' || error.kind === 'quota')) return
    this.health.set(providerId, {
      providerId,
      ok,
      checkedAt: new Date().toISOString(),
      latencyMs,
      error
    })
  }

  private resolve(providerId?: unknown): ResolvedProvider {
    const config = this.store.get()
    const id = isAiProviderId(providerId) ? providerId : config.activeProvider
    return {
      id,
      definition: aiProviderDefinition(id),
      config: config.providers[id],
      adapter: adapterFor(id)
    }
  }

  async listModels(providerId?: unknown): Promise<AiModelsResponse> {
    const startedAt = Date.now()
    try {
      const resolved = this.resolve(providerId)
      const models = await resolved.adapter.listModels(resolved.definition, resolved.config)
      this.recordHealth(resolved.id, true, Date.now() - startedAt)
      return { ok: true, models }
    } catch (error) {
      const info = aiErrorInfo(error)
      const id = isAiProviderId(providerId)
        ? providerId
        : this.store.get().activeProvider
      this.recordHealth(id, false, Date.now() - startedAt, info)
      return { ok: false, error: info }
    }
  }

  async test(providerId?: unknown): Promise<AiTestResponse> {
    const startedAt = Date.now()
    try {
      const resolved = this.resolve(providerId)
      const models = await resolved.adapter.listModels(resolved.definition, resolved.config)
      this.recordHealth(resolved.id, true, Date.now() - startedAt)
      return { ok: true, models, latencyMs: Date.now() - startedAt }
    } catch (error) {
      const info = aiErrorInfo(error)
      const id = isAiProviderId(providerId)
        ? providerId
        : this.store.get().activeProvider
      this.recordHealth(id, false, Date.now() - startedAt, info)
      return { ok: false, error: info }
    }
  }

  async chat(input: unknown, onEvent: (event: AiStreamEvent) => void): Promise<AiChatResponse> {
    const raw =
      typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
    const requestId =
      typeof raw.requestId === 'string'
        ? raw.requestId.slice(0, AI_REQUEST_ID_MAX_LENGTH)
        : ''

    if (!requestId) {
      return { ok: false, error: { kind: 'config', message: 'Missing AI request id.' } }
    }

    const messages: AiMessage[] = sanitizeAiMessages(raw.messages)
    if (messages.length === 0) {
      return {
        ok: false,
        error: { kind: 'config', message: 'At least one non-empty message is required.' }
      }
    }

    const options: AiChatOptions = sanitizeAiChatOptions(raw.options)
    const providerId = isAiProviderId(raw.providerId) ? raw.providerId : undefined
    const consumerId =
      typeof raw.consumerId === 'string' ? raw.consumerId.trim().slice(0, 100) : ''
    const resolved = this.resolve(providerId)
    const { definition, config, adapter, id } = resolved

    if (consumerId && this.usageGuard) {
      let allowed = false
      try {
        allowed = this.usageGuard(consumerId)
      } catch (error) {
        console.error('[ditto] ai usage guard failed', error)
      }
      if (!allowed) {
        const info: AiErrorInfo = {
          kind: 'quota',
          message: `Daily AI call limit reached for ${consumerId}.`
        }
        onEvent({ requestId, type: 'error', error: info })
        return { ok: false, error: info }
      }
    }

    const effectiveConfig: AiProviderConfig = { ...config }
    if (options.model) effectiveConfig.model = options.model

    const controller = new AbortController()
    this.controllers.set(requestId, controller)
    let release: (() => void) | null = null

    const emit = (event: AiStreamEvent): void => {
      try {
        onEvent(event)
      } catch (error) {
        console.error('[ditto] ai stream listener failed', error)
      }
    }

    const startedAt = Date.now()
    try {
      release = await this.queue.acquire(definition.adapter, controller.signal)
      const result = await adapter.chat(definition, effectiveConfig, messages, options, {
        signal: controller.signal,
        onToken: (content, isThinking) => {
          emit({ requestId, type: isThinking ? 'thinking' : 'token', content })
        }
      })
      this.recordHealth(id, true, Date.now() - startedAt)
      emit({ requestId, type: 'done' })
      return { ok: true, result }
    } catch (error) {
      const info = aiErrorInfo(error)
      this.recordHealth(id, false, Date.now() - startedAt, info)
      emit({ requestId, type: 'error', error: info })
      return { ok: false, error: info }
    } finally {
      release?.()
      this.controllers.delete(requestId)
    }
  }

  abort(requestId: unknown): boolean {
    if (typeof requestId !== 'string') return false
    const controller = this.controllers.get(requestId)
    if (!controller) return false
    controller.abort()
    return true
  }

  abortAll(): void {
    for (const controller of this.controllers.values()) controller.abort()
    this.controllers.clear()
  }
}
