import {
  aiProviderDefinition,
  normalizeAiBaseUrl,
  ollamaEndpoint,
  openAiEndpoint,
  parseAiModelList,
  type AiAdapterKind,
  type AiChatOptions,
  type AiChatResult,
  type AiErrorInfo,
  type AiErrorKind,
  type AiFinishReason,
  type AiMessage,
  type AiModelInfo,
  type AiProviderConfig,
  type AiProviderDefinition,
  type AiProviderId,
  type AiUsage
} from '../../../shared/ai'
import { parseOllamaStreamLine, parseOpenAiSseLine, type AiStreamDelta } from '../../../shared/ai-stream'

const MODEL_TIMEOUT_MS = 15_000
const CHAT_TIMEOUT_MS = 300_000

export class AiError extends Error {
  readonly kind: AiErrorKind
  readonly status?: number

  constructor(kind: AiErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'AiError'
    this.kind = kind
    this.status = status
  }
}

export function isAiError(error: unknown): error is AiError {
  return error instanceof Error && (error as { name?: unknown }).name === 'AiError'
}

function networkError(error: unknown): AiError {
  if (isAiError(error)) return error
  if (error instanceof Error) {
    if (error.name === 'AbortError') return new AiError('aborted', 'Request aborted.')
    if (error.name === 'TimeoutError') return new AiError('network', 'Request timed out.')
    return new AiError('network', error.message || 'Network request failed.')
  }
  return new AiError('network', 'Network request failed.')
}

export function toAiError(error: unknown): AiError {
  if (isAiError(error)) return error
  if (error instanceof Error) return new AiError('unknown', error.message || 'Unknown AI error.')
  return new AiError('unknown', 'Unknown AI error.')
}

export function aiErrorInfo(error: unknown): AiErrorInfo {
  const normalized = toAiError(error)
  const info: AiErrorInfo = { kind: normalized.kind, message: normalized.message }
  if (normalized.status !== undefined) info.status = normalized.status
  return info
}

function combineSignals(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

function excerpt(value: string): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > 300 ? `${clean.slice(0, 300)}…` : clean
}

function resolvedBaseUrl(definition: AiProviderDefinition, config: AiProviderConfig): string {
  const base = normalizeAiBaseUrl(config.baseUrl)
  if (!base) {
    throw new AiError('config', `${definition.label} base URL is missing or invalid.`)
  }
  return base
}

function assertModel(definition: AiProviderDefinition, config: AiProviderConfig): string {
  const model = config.model.trim()
  if (!model) throw new AiError('model', `Select a model for ${definition.label} first.`)
  return model
}

function assertApiKey(definition: AiProviderDefinition, config: AiProviderConfig): void {
  if (definition.requiresApiKey && !config.apiKey.trim()) {
    throw new AiError('config', `${definition.label} requires an API key.`)
  }
}

async function fetchChecked(
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
  timeoutMs: number
): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, { ...init, signal: combineSignals(signal, timeoutMs) })
  } catch (error) {
    throw networkError(error)
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    const statusText = response.statusText ? ` ${response.statusText}` : ''
    throw new AiError(
      'http',
      `HTTP ${response.status}${statusText}${body ? `: ${excerpt(body)}` : ''}`,
      response.status
    )
  }
  return response
}

async function readResponseLines(
  response: Response,
  onLine: (line: string) => void
): Promise<void> {
  const body = response.body
  if (!body) throw new AiError('parse', 'Provider returned an empty response stream.')

  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let index = buffer.indexOf('\n')
      while (index >= 0) {
        onLine(buffer.slice(0, index))
        buffer = buffer.slice(index + 1)
        index = buffer.indexOf('\n')
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) onLine(buffer)
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw networkError(error)
  } finally {
    reader.releaseLock()
  }
}

export interface AiChatContext {
  signal?: AbortSignal
  onToken?: (content: string, isThinking: boolean) => void
}

export interface AiAdapter {
  readonly kind: AiAdapterKind
  listModels(
    definition: AiProviderDefinition,
    config: AiProviderConfig,
    signal?: AbortSignal
  ): Promise<AiModelInfo[]>
  chat(
    definition: AiProviderDefinition,
    config: AiProviderConfig,
    messages: readonly AiMessage[],
    options: AiChatOptions,
    context: AiChatContext
  ): Promise<AiChatResult>
}

function applyDelta(
  delta: AiStreamDelta,
  state: {
    content: string
    thinking: string
    usage?: AiUsage
    finishReason?: AiFinishReason
  },
  context: AiChatContext
): void {
  if (delta.error) throw new AiError('http', delta.error)
  if (delta.thinking) {
    state.thinking += delta.thinking
    context.onToken?.(delta.thinking, true)
  }
  if (delta.content) {
    state.content += delta.content
    context.onToken?.(delta.content, false)
  }
  if (delta.usage) state.usage = delta.usage
  if (delta.finishReason) state.finishReason = delta.finishReason
}

const ollamaAdapter: AiAdapter = {
  kind: 'ollama',

  async listModels(definition, config, signal) {
    const base = resolvedBaseUrl(definition, config)
    const response = await fetchChecked(
      ollamaEndpoint(base, '/api/tags'),
      { headers: { accept: 'application/json' } },
      signal,
      MODEL_TIMEOUT_MS
    )
    let payload: unknown
    try {
      payload = (await response.json()) as unknown
    } catch {
      throw new AiError('parse', 'Ollama returned an invalid model list.')
    }
    return parseAiModelList('ollama', payload)
  },

  async chat(definition, config, messages, options, context) {
    const base = resolvedBaseUrl(definition, config)
    const model = assertModel(definition, config)

    const requestOptions: Record<string, number> = {}
    if (options.temperature !== undefined) requestOptions.temperature = options.temperature
    if (options.maxTokens !== undefined) requestOptions.num_predict = options.maxTokens

    const body: Record<string, unknown> = {
      model,
      messages: messages.map((message) => ({ role: message.role, content: message.content })),
      stream: true
    }
    if (Object.keys(requestOptions).length) body.options = requestOptions
    if (options.json) body.format = 'json'
    if (options.think !== undefined) body.think = options.think

    const response = await fetchChecked(
      ollamaEndpoint(base, '/api/chat'),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/x-ndjson'
        },
        body: JSON.stringify(body)
      },
      context.signal,
      CHAT_TIMEOUT_MS
    )

    const state: {
      content: string
      thinking: string
      usage?: AiUsage
      finishReason?: AiFinishReason
    } = { content: '', thinking: '' }

    await readResponseLines(response, (line) => {
      const delta = parseOllamaStreamLine(line)
      if (!delta) return
      applyDelta(delta, state, context)
    })

    if (!state.content && !state.thinking) {
      throw new AiError('parse', 'Ollama returned no message content.')
    }

    const result: AiChatResult = {
      content: state.content,
      thinking: state.thinking,
      model
    }
    if (state.usage) result.usage = state.usage
    result.finishReason = state.finishReason ?? 'stop'
    return result
  }
}

const openAiAdapter: AiAdapter = {
  kind: 'openai',

  async listModels(definition, config, signal) {
    const base = resolvedBaseUrl(definition, config)
    assertApiKey(definition, config)

    const headers: Record<string, string> = { accept: 'application/json' }
    if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`

    const response = await fetchChecked(
      openAiEndpoint(base, '/models'),
      { headers },
      signal,
      MODEL_TIMEOUT_MS
    )
    let payload: unknown
    try {
      payload = (await response.json()) as unknown
    } catch {
      throw new AiError('parse', `${definition.label} returned an invalid model list.`)
    }
    return parseAiModelList('openai', payload)
  },

  async chat(definition, config, messages, options, context) {
    const base = resolvedBaseUrl(definition, config)
    const model = assertModel(definition, config)
    assertApiKey(definition, config)

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'text/event-stream'
    }
    if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`

    const body: Record<string, unknown> = {
      model,
      messages: messages.map((message) => ({ role: message.role, content: message.content })),
      stream: true,
      stream_options: { include_usage: true }
    }
    if (options.temperature !== undefined) body.temperature = options.temperature
    if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens
    if (options.json) body.response_format = { type: 'json_object' }

    const response = await fetchChecked(
      openAiEndpoint(base, '/chat/completions'),
      { method: 'POST', headers, body: JSON.stringify(body) },
      context.signal,
      CHAT_TIMEOUT_MS
    )

    const state: {
      content: string
      thinking: string
      usage?: AiUsage
      finishReason?: AiFinishReason
    } = { content: '', thinking: '' }

    await readResponseLines(response, (line) => {
      const delta = parseOpenAiSseLine(line)
      if (!delta) return
      applyDelta(delta, state, context)
    })

    if (!state.content && !state.thinking) {
      throw new AiError('parse', `${definition.label} returned no message content.`)
    }

    const result: AiChatResult = {
      content: state.content,
      thinking: state.thinking,
      model
    }
    if (state.usage) result.usage = state.usage
    result.finishReason = state.finishReason ?? 'stop'
    return result
  }
}

export function adapterFor(providerId: AiProviderId): AiAdapter {
  return aiProviderDefinition(providerId).adapter === 'ollama' ? ollamaAdapter : openAiAdapter
}
