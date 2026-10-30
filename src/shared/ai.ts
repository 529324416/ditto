/**
 * AI tool-layer contracts.
 *
 * This is deliberately a stateless provider layer, not a chat session. Callers
 * pass a message array and get one completion back; conversation state,
 * persistence and context compression stay outside the tool layer until a real
 * chat surface needs them.
 */

export const AI_CONFIG_SCHEMA_VERSION = 1
export const AI_BASE_URL_MAX_LENGTH = 2048
export const AI_API_KEY_MAX_LENGTH = 4096
export const AI_MODEL_MAX_LENGTH = 200
export const AI_MESSAGE_MAX_COUNT = 64
export const AI_MESSAGE_MAX_LENGTH = 100_000

export const AI_PROVIDER_IDS = ['ollama', 'deepseek', 'custom'] as const
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number]

/** OpenAI-compatible `/v1` or Ollama's native `/api`. */
export type AiAdapterKind = 'ollama' | 'openai'

export interface AiProviderDefinition {
  id: AiProviderId
  label: string
  caption: string
  adapter: AiAdapterKind
  defaultBaseUrl: string
  defaultModel: string
  requiresApiKey: boolean
  apiKeyLabel: string
  hint: string
}

export const AI_PROVIDERS: readonly AiProviderDefinition[] = [
  {
    id: 'ollama',
    label: 'Ollama',
    caption: 'LOCAL RUNTIME',
    adapter: 'ollama',
    defaultBaseUrl: 'http://127.0.0.1:11434',
    defaultModel: '',
    requiresApiKey: false,
    apiKeyLabel: 'API KEY',
    hint: 'Uses the native /api/tags and /api/chat endpoints. No key required.'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    caption: 'OFFICIAL API',
    adapter: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    requiresApiKey: true,
    apiKeyLabel: 'API KEY',
    hint: 'OpenAI-compatible /v1 endpoints. Models: deepseek-chat, deepseek-reasoner.'
  },
  {
    id: 'custom',
    label: 'Custom Relay',
    caption: 'OPENAI-COMPATIBLE',
    adapter: 'openai',
    defaultBaseUrl: '',
    defaultModel: '',
    requiresApiKey: false,
    apiKeyLabel: 'API KEY (OPTIONAL)',
    hint: 'Any OpenAI-compatible relay. A base URL with a path (for example /v1) is used as-is; a bare host gets /v1.'
  }
]

export function isAiProviderId(value: unknown): value is AiProviderId {
  return typeof value === 'string' && (AI_PROVIDER_IDS as readonly string[]).includes(value)
}

export function aiProviderDefinition(id: AiProviderId): AiProviderDefinition {
  return AI_PROVIDERS.find((provider) => provider.id === id) ?? AI_PROVIDERS[0]
}

export interface AiProviderConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface AiConfig {
  schemaVersion: number
  activeProvider: AiProviderId
  providers: Record<AiProviderId, AiProviderConfig>
}

export function createDefaultAiConfig(): AiConfig {
  const providers = {} as Record<AiProviderId, AiProviderConfig>
  for (const definition of AI_PROVIDERS) {
    providers[definition.id] = {
      baseUrl: definition.defaultBaseUrl,
      apiKey: '',
      model: definition.defaultModel
    }
  }
  return {
    schemaVersion: AI_CONFIG_SCHEMA_VERSION,
    activeProvider: 'ollama',
    providers
  }
}

const API_SUFFIXES = [
  /\/api\/tags$/i,
  /\/api\/chat$/i,
  /\/api\/generate$/i,
  /\/api\/embed$/i,
  /\/api$/i,
  /\/chat\/completions$/i,
  /\/models$/i
]

/**
 * Accepts a service root or a pasted endpoint (`.../api/tags`, `.../v1/models`)
 * and returns the provider root. Invalid values return an empty string.
 */
export function normalizeAiBaseUrl(input: unknown): string {
  if (typeof input !== 'string') return ''
  let value = input.trim()
  if (!value || value.length > AI_BASE_URL_MAX_LENGTH) return ''

  value = value.replace(/\/+$/, '')
  for (const suffix of API_SUFFIXES) {
    if (suffix.test(value)) {
      value = value.replace(suffix, '').replace(/\/+$/, '')
      break
    }
  }

  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    if (url.username || url.password) return ''
    url.search = ''
    url.hash = ''
    const path = url.pathname.replace(/\/+$/, '')
    return `${url.protocol}//${url.host}${path}`
  } catch {
    return ''
  }
}

export function isAiBaseUrlValid(value: string): boolean {
  return normalizeAiBaseUrl(value) !== ''
}

/** Ollama native endpoint. The configured base URL is expected to be the root. */
export function ollamaEndpoint(baseUrl: string, path: '/api/tags' | '/api/chat'): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`
}

/**
 * OpenAI-compatible endpoint. A bare host gets `/v1`; a base URL that already
 * has a path (for example `/v1` or `/api/openai`) is used as-is.
 */
export function openAiEndpoint(baseUrl: string, path: '/models' | '/chat/completions'): string {
  const base = baseUrl.replace(/\/+$/, '')
  let hasPath = false
  try {
    hasPath = new URL(base).pathname.replace(/\/+$/, '') !== ''
  } catch {
    hasPath = false
  }
  return hasPath ? `${base}${path}` : `${base}/v1${path}`
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

export function sanitizeAiProviderConfig(id: AiProviderId, input: unknown): AiProviderConfig {
  const definition = aiProviderDefinition(id)
  const raw = asRecord(input)

  let baseUrl: string
  if (typeof raw.baseUrl === 'string') {
    const normalized = normalizeAiBaseUrl(raw.baseUrl)
    const typed = raw.baseUrl.trim().slice(0, AI_BASE_URL_MAX_LENGTH)
    baseUrl = normalized || typed
    // A built-in provider should not be left without an endpoint; an invalid
    // in-progress value is kept so the UI can surface the problem instead of
    // silently snapping back to the default.
    if (!baseUrl && id !== 'custom') baseUrl = definition.defaultBaseUrl
  } else {
    baseUrl = definition.defaultBaseUrl
  }

  // Ollama speaks a native API at the root; a pasted OpenAI-style /v1 suffix
  // would otherwise produce /v1/api/tags.
  if (id === 'ollama') baseUrl = baseUrl.replace(/\/v1$/i, '')

  let apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, AI_API_KEY_MAX_LENGTH) : ''
  if (!definition.requiresApiKey && id === 'ollama') apiKey = ''

  let model: string
  if (typeof raw.model === 'string') model = raw.model.trim().slice(0, AI_MODEL_MAX_LENGTH)
  else model = definition.defaultModel

  return { baseUrl, apiKey, model }
}

export function sanitizeAiConfig(input: unknown): AiConfig {
  const raw = asRecord(input)
  const activeProvider = isAiProviderId(raw.activeProvider)
    ? raw.activeProvider
    : createDefaultAiConfig().activeProvider
  const rawProviders = asRecord(raw.providers)

  const providers = {} as Record<AiProviderId, AiProviderConfig>
  for (const id of AI_PROVIDER_IDS) {
    providers[id] = sanitizeAiProviderConfig(id, rawProviders[id])
  }

  return {
    schemaVersion: AI_CONFIG_SCHEMA_VERSION,
    activeProvider,
    providers
  }
}

export type AiRole = 'system' | 'user' | 'assistant'

export interface AiMessage {
  role: AiRole
  content: string
}

const AI_ROLES: readonly AiRole[] = ['system', 'user', 'assistant']

export function sanitizeAiMessages(input: unknown): AiMessage[] {
  if (!Array.isArray(input)) return []
  const messages: AiMessage[] = []
  for (const entry of input.slice(0, AI_MESSAGE_MAX_COUNT)) {
    const raw = asRecord(entry)
    const role = raw.role
    if (typeof role !== 'string' || !(AI_ROLES as readonly string[]).includes(role)) continue
    if (typeof raw.content !== 'string') continue
    const content = raw.content.slice(0, AI_MESSAGE_MAX_LENGTH)
    if (!content.trim()) continue
    messages.push({ role: role as AiRole, content })
  }
  return messages
}

export interface AiChatOptions {
  /** Overrides the provider's configured default model for this request. */
  model?: string
  temperature?: number
  maxTokens?: number
  /** Ask the provider for a JSON object response where supported. */
  json?: boolean
  /**
   * Ollama thinking toggle. Omitted means the provider default; other
   * providers ignore this field.
   */
  think?: boolean
}

export function sanitizeAiChatOptions(input: unknown): AiChatOptions {
  const raw = asRecord(input)
  const options: AiChatOptions = {}

  if (typeof raw.model === 'string' && raw.model.trim()) {
    options.model = raw.model.trim().slice(0, AI_MODEL_MAX_LENGTH)
  }
  if (typeof raw.temperature === 'number' && Number.isFinite(raw.temperature)) {
    options.temperature = Math.min(2, Math.max(0, raw.temperature))
  }
  if (typeof raw.maxTokens === 'number' && Number.isFinite(raw.maxTokens)) {
    options.maxTokens = Math.min(32768, Math.max(1, Math.round(raw.maxTokens)))
  }
  if (raw.json === true) options.json = true
  if (typeof raw.think === 'boolean') options.think = raw.think

  return options
}

export interface AiUsage {
  promptTokens: number
  completionTokens: number
}

export type AiFinishReason = 'stop' | 'length' | 'content_filter' | 'tool_calls'

export interface AiChatResult {
  content: string
  thinking: string
  usage?: AiUsage
  finishReason?: AiFinishReason
  model?: string
}

export type AiErrorKind =
  | 'config'
  | 'model'
  | 'network'
  | 'http'
  | 'aborted'
  | 'quota'
  | 'parse'
  | 'unknown'

export interface AiErrorInfo {
  kind: AiErrorKind
  message: string
  status?: number
}

export type AiChatResponse =
  | { ok: true; result: AiChatResult }
  | { ok: false; error: AiErrorInfo }

export interface AiModelInfo {
  id: string
  size?: number
  family?: string
  parameterSize?: string
  modifiedAt?: string
  capabilities?: string[]
}

export type AiModelsResponse =
  | { ok: true; models: AiModelInfo[] }
  | { ok: false; error: AiErrorInfo }

export type AiTestResponse =
  | { ok: true; models: AiModelInfo[]; latencyMs: number }
  | { ok: false; error: AiErrorInfo }

export interface AiProviderStatus {
  providerId: AiProviderId
  ok: boolean
  checkedAt: string | null
  latencyMs?: number
  error?: AiErrorInfo
}

export interface AiStatusResponse {
  statuses: AiProviderStatus[]
}

export interface AiChatRequest {
  requestId: string
  messages: AiMessage[]
  options?: AiChatOptions
  /** Defaults to the persisted active provider. */
  providerId?: AiProviderId
  /** Optional consumer id for per-Worker quotas and logs. */
  consumerId?: string
}

export type AiStreamEvent =
  | { requestId: string; type: 'thinking' | 'token'; content: string }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'error'; error: AiErrorInfo }

export const AI_REQUEST_ID_MAX_LENGTH = 100

export interface AiTool {
  getConfig(): Promise<AiConfig>
  updateConfig(config: AiConfig): Promise<AiConfig>
  listModels(providerId?: AiProviderId): Promise<AiModelsResponse>
  test(providerId?: AiProviderId): Promise<AiTestResponse>
  /**
   * One completion. Tokens are forwarded through `onEvent` while the final
   * result is still returned from the invoke call.
   */
  chat(request: AiChatRequest, onEvent?: (event: AiStreamEvent) => void): Promise<AiChatResponse>
  abort(requestId: string): Promise<boolean>
  getStatus(): Promise<AiStatusResponse>
}

export function parseOllamaModels(payload: unknown): AiModelInfo[] {
  const raw = asRecord(payload)
  if (!Array.isArray(raw.models)) return []
  const models: AiModelInfo[] = []
  for (const entry of raw.models) {
    const model = asRecord(entry)
    const id =
      typeof model.name === 'string'
        ? model.name
        : typeof model.model === 'string'
          ? model.model
          : ''
    if (!id) continue
    const details = asRecord(model.details)
    const capabilities = Array.isArray(model.capabilities)
      ? model.capabilities.filter((item): item is string => typeof item === 'string')
      : undefined
    models.push({
      id,
      size: typeof model.size === 'number' ? model.size : undefined,
      family: typeof details.family === 'string' ? details.family : undefined,
      parameterSize:
        typeof details.parameter_size === 'string' ? details.parameter_size : undefined,
      modifiedAt: typeof model.modified_at === 'string' ? model.modified_at : undefined,
      capabilities
    })
  }
  return models
}

export function parseOpenAiModels(payload: unknown): AiModelInfo[] {
  const raw = asRecord(payload)
  const list = Array.isArray(raw.data) ? raw.data : Array.isArray(raw.models) ? raw.models : []
  const models: AiModelInfo[] = []
  for (const entry of list) {
    const model = asRecord(entry)
    const id = typeof model.id === 'string' ? model.id : ''
    if (!id) continue
    models.push({ id })
  }
  return models
}

export function parseAiModelList(adapter: AiAdapterKind, payload: unknown): AiModelInfo[] {
  return adapter === 'ollama' ? parseOllamaModels(payload) : parseOpenAiModels(payload)
}
