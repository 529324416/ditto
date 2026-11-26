import {
  DeepSeekProvider,
  MiniMaxChatProvider,
  OllamaProvider,
  QwenChatProvider,
  SessionErrorType,
  assistant,
  isSessionError,
  system,
  user,
  type ChatProvider,
  type Message as WireclawMessage,
  type MessageContent,
  type ModelInfo as WireclawModelInfo
} from 'wireclaw'
import {
  AI_PROVIDERS,
  AI_REQUEST_ID_MAX_LENGTH,
  aiProviderDefinition,
  isAiProviderId,
  normalizeAiBaseUrl,
  sanitizeAiChatOptions,
  sanitizeAiMessages,
  type AiChatOptions,
  type AiChatResponse,
  type AiChatResult,
  type AiConfig,
  type AiErrorInfo,
  type AiFinishReason,
  type AiMessage,
  type AiModelInfo,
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
import { AiRequestQueue } from './queue'

const MODEL_TIMEOUT_MS = 15_000
const CHAT_TIMEOUT_MS = 300_000

interface ResolvedProvider {
  id: AiProviderId
  definition: AiProviderDefinition
  config: AiProviderConfig
  baseUrl: string
  provider: ChatProvider
}

/** An error that already carries the contract-level shape. */
class AiHostError extends Error {
  readonly info: AiErrorInfo

  constructor(info: AiErrorInfo) {
    super(info.message)
    this.name = 'AiHostError'
    this.info = info
  }
}

function hostError(kind: AiErrorInfo['kind'], message: string, status?: number): AiHostError {
  const info: AiErrorInfo = { kind, message }
  if (status !== undefined) info.status = status
  return new AiHostError(info)
}

function readStatus(origin: unknown): number | undefined {
  if (!origin || typeof origin !== 'object') return undefined
  const status = (origin as { status?: unknown }).status
  return typeof status === 'number' && Number.isFinite(status) ? status : undefined
}

function toErrorInfo(error: unknown, aborted: boolean): AiErrorInfo {
  if (aborted) return { kind: 'aborted', message: 'Request aborted.' }
  if (error instanceof AiHostError) return error.info

  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return { kind: 'network', message: 'Request timed out.' }
    if (error.name === 'AbortError') return { kind: 'aborted', message: 'Request aborted.' }
  }

  if (isSessionError(error)) {
    const message = error.message || error.type
    switch (error.type) {
      case SessionErrorType.NetworkError:
        return { kind: 'network', message }
      case SessionErrorType.ModelUnavailable:
        return { kind: 'model', message }
      case SessionErrorType.InvalidRequest:
      case SessionErrorType.MissingProvider:
      case SessionErrorType.Busy:
        return { kind: 'config', message }
      case SessionErrorType.InvalidData:
        return { kind: 'parse', message }
      case SessionErrorType.ProviderError: {
        const status = readStatus(error.origin)
        return status === undefined ? { kind: 'http', message } : { kind: 'http', message, status }
      }
      default:
        return { kind: 'unknown', message }
    }
  }

  if (error instanceof Error && error.message) return { kind: 'unknown', message: error.message }
  return { kind: 'unknown', message: 'Unknown AI error.' }
}

function contentText(content: MessageContent): string {
  if (typeof content === 'string') return content
  let text = ''
  for (const part of content) {
    if (part.type === 'text') text += part.text
  }
  return text
}

function toWireclawMessages(messages: readonly AiMessage[]): WireclawMessage[] {
  return messages.map((message) => {
    switch (message.role) {
      case 'system':
        return system(message.content)
      case 'assistant':
        return assistant(message.content)
      default:
        return user(message.content)
    }
  })
}

function mapStopReason(value: string | undefined): AiFinishReason | undefined {
  switch (value) {
    case 'stop':
      return 'stop'
    case 'length':
      return 'length'
    case 'content_filter':
      return 'content_filter'
    case 'tool_call':
      return 'tool_calls'
    default:
      return undefined
  }
}

function toChatResult(
  result: {
    message: {
      content: MessageContent
      thinking?: string
      usage?: { promptTokens: number; completionTokens: number }
      stopReason?: string
    }
  },
  model: string
): AiChatResult {
  const message = result.message
  const mapped: AiChatResult = {
    content: contentText(message.content),
    thinking: message.thinking ?? '',
    model
  }
  if (message.usage) {
    mapped.usage = {
      promptTokens: message.usage.promptTokens,
      completionTokens: message.usage.completionTokens
    }
  }
  const finishReason = mapStopReason(message.stopReason)
  if (finishReason) mapped.finishReason = finishReason
  return mapped
}

function toModelInfo(model: WireclawModelInfo): AiModelInfo {
  const capabilities: string[] = []
  if (model.supportCompletion) capabilities.push('completion')
  if (model.supportToolCall) capabilities.push('tools')
  if (model.supportThink) capabilities.push('thinking')
  if (model.isVisionModel) capabilities.push('vision')
  if (model.isEmbeddingModel) capabilities.push('embedding')

  const info: AiModelInfo = { id: model.id }
  if (model.name) info.name = model.name
  if (model.size) info.size = model.size
  if (capabilities.length) info.capabilities = capabilities
  if (model.thinkingLevels?.length) info.thinkingLevels = [...model.thinkingLevels]
  return info
}

function buildProvider(
  id: AiProviderId,
  config: AiProviderConfig,
  baseUrl: string
): ChatProvider {
  switch (id) {
    case 'ollama':
      return new OllamaProvider(baseUrl)
    case 'deepseek':
      return new DeepSeekProvider({ apiKey: config.apiKey, baseUrl })
    case 'minimax':
      return new MiniMaxChatProvider({
        apiKey: config.apiKey,
        baseUrl,
        model: config.model || undefined
      })
    case 'qwen':
      return new QwenChatProvider({
        apiKey: config.apiKey,
        baseUrl,
        model: config.model || undefined
      })
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error('Request timed out.')
      error.name = 'TimeoutError'
      reject(error)
    }, timeoutMs)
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

/**
 * Main-process owner of the AI tool layer.
 *
 * Wireclaw owns every provider protocol, model catalog and chat stream. This
 * service only owns Ditto's concerns: persisted configuration, provider
 * instances, the shared queue, per-consumer quotas, health snapshots and the
 * requestId → abort registry. The renderer never talks to a model provider
 * directly: it sends messages through typed IPC and receives stream events.
 */
export class AiService {
  private readonly store: AiConfigStore
  private readonly controllers = new Map<string, AbortController>()
  private readonly queue = new AiRequestQueue()
  private readonly health = new Map<AiProviderId, AiProviderStatus>()
  private readonly providers = new Map<AiProviderId, { key: string; provider: ChatProvider }>()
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

  /**
   * Provider factory for the Session runtime. The stateless chat path and the
   * wireclaw Session share the same cached provider instance.
   */
  createChatProvider(providerId?: unknown): {
    provider: ChatProvider
    providerId: AiProviderId
    model: string
    label: string
  } {
    const resolved = this.resolve(providerId)
    return {
      provider: resolved.provider,
      providerId: resolved.id,
      model: resolved.config.model,
      label: resolved.definition.label
    }
  }

  updateConfig(input: unknown): AiConfig {
    const config = this.store.update(input)
    this.providers.clear()
    return config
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

  private providerFor(
    id: AiProviderId,
    definition: AiProviderDefinition,
    config: AiProviderConfig,
    baseUrl: string
  ): ChatProvider {
    const key = [baseUrl, config.apiKey, config.model].join('\u0000')
    const cached = this.providers.get(id)
    if (cached && cached.key === key) return cached.provider

    let provider: ChatProvider
    try {
      provider = buildProvider(id, config, baseUrl)
    } catch (error) {
      throw hostError(
        'config',
        error instanceof Error
          ? `Could not initialise ${definition.label}: ${error.message}`
          : `Could not initialise ${definition.label}.`
      )
    }
    this.providers.set(id, { key, provider })
    return provider
  }

  private resolve(providerId?: unknown): ResolvedProvider {
    const config = this.store.get()
    const id = isAiProviderId(providerId) ? providerId : config.activeProvider
    const definition = aiProviderDefinition(id)
    const providerConfig = config.providers[id]

    if (definition.requiresApiKey && !providerConfig.apiKey.trim()) {
      throw hostError('config', `${definition.label} requires an API key.`)
    }

    const baseUrl = normalizeAiBaseUrl(providerConfig.baseUrl)
    if (!baseUrl) {
      throw hostError('config', `${definition.label} base URL is missing or invalid.`)
    }

    return {
      id,
      definition,
      config: providerConfig,
      baseUrl,
      provider: this.providerFor(id, definition, providerConfig, baseUrl)
    }
  }

  private async loadModels(resolved: ResolvedProvider): Promise<AiModelInfo[]> {
    const modelProvider = resolved.provider.modelProvider
    if (!modelProvider) {
      throw hostError('config', `${resolved.definition.label} does not expose a model catalog.`)
    }
    const models = await withTimeout(modelProvider.initModels(), MODEL_TIMEOUT_MS)
    return models.map(toModelInfo)
  }

  async listModels(providerId?: unknown): Promise<AiModelsResponse> {
    const startedAt = Date.now()
    let id: AiProviderId = isAiProviderId(providerId)
      ? providerId
      : this.store.get().activeProvider
    try {
      const resolved = this.resolve(providerId)
      id = resolved.id
      const models = await this.loadModels(resolved)
      this.recordHealth(id, true, Date.now() - startedAt)
      return { ok: true, models }
    } catch (error) {
      const info = toErrorInfo(error, false)
      this.recordHealth(id, false, Date.now() - startedAt, info)
      return { ok: false, error: info }
    }
  }

  async test(providerId?: unknown): Promise<AiTestResponse> {
    const startedAt = Date.now()
    let id: AiProviderId = isAiProviderId(providerId)
      ? providerId
      : this.store.get().activeProvider
    try {
      const resolved = this.resolve(providerId)
      id = resolved.id
      const models = await this.loadModels(resolved)
      const latencyMs = Date.now() - startedAt
      this.recordHealth(id, true, latencyMs)
      return { ok: true, models, latencyMs }
    } catch (error) {
      const info = toErrorInfo(error, false)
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

    const emit = (event: AiStreamEvent): void => {
      try {
        onEvent(event)
      } catch (error) {
        console.error('[ditto] ai stream listener failed', error)
      }
    }

    const fail = (info: AiErrorInfo): AiChatResponse => {
      if (requestId) emit({ requestId, type: 'error', error: info })
      return { ok: false, error: info }
    }

    if (!requestId) {
      return { ok: false, error: { kind: 'config', message: 'Missing AI request id.' } }
    }

    const messages = sanitizeAiMessages(raw.messages)
    if (messages.length === 0) {
      return fail({ kind: 'config', message: 'At least one non-empty message is required.' })
    }

    const options = sanitizeAiChatOptions(raw.options)
    const providerId = isAiProviderId(raw.providerId) ? raw.providerId : undefined
    const consumerId =
      typeof raw.consumerId === 'string' ? raw.consumerId.trim().slice(0, 100) : ''

    let resolved: ResolvedProvider
    try {
      resolved = this.resolve(providerId)
    } catch (error) {
      return fail(toErrorInfo(error, false))
    }

    const { id, definition, config, provider } = resolved
    const model = (options.model || config.model).trim()
    if (!model) {
      return fail({
        kind: 'model',
        message: `Select a model for ${definition.label} first.`
      })
    }

    if (consumerId && this.usageGuard) {
      let allowed = false
      try {
        allowed = this.usageGuard(consumerId)
      } catch (error) {
        console.error('[ditto] ai usage guard failed', error)
      }
      if (!allowed) {
        return fail({
          kind: 'quota',
          message: `Daily AI call limit reached for ${consumerId}.`
        })
      }
    }

    const controller = new AbortController()
    this.controllers.set(requestId, controller)
    let release: (() => void) | null = null

    const runtimeOptions: { model: string; think?: boolean; thinkingLv?: string | number } = {
      model
    }
    if (options.think !== undefined) runtimeOptions.think = options.think
    if (options.thinkingLv !== undefined) runtimeOptions.thinkingLv = options.thinkingLv

    const startedAt = Date.now()
    try {
      release = await this.queue.acquire(id, controller.signal)
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(CHAT_TIMEOUT_MS)])
      const result = await provider.chat(toWireclawMessages(messages), runtimeOptions, {
        signal,
        onToken: (token, isThinking) => {
          const content = contentText(token)
          if (!content) return
          emit({ requestId, type: isThinking ? 'thinking' : 'token', content })
        }
      })
      this.recordHealth(id, true, Date.now() - startedAt)
      emit({ requestId, type: 'done' })
      return { ok: true, result: toChatResult(result, model) }
    } catch (error) {
      const info = toErrorInfo(error, controller.signal.aborted)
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
