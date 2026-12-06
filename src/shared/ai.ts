import type {
  AiContextUpdate,
  AiNotesEditRequest,
  AiNotesEditResult,
  AiPdfRequest,
  AiPdfResponse
} from './ai-context'

/**
 * AI tool-layer contracts.
 *
 * Ditto does not implement model protocols itself. The main process binds
 * wireclaw providers (Ollama / DeepSeek / MiniMax / Qwen) to this small,
 * stateless request contract; the renderer only sees typed IPC. Conversation
 * state, tools, attachments and provider internals stay in wireclaw.
 */

export const AI_CONFIG_SCHEMA_VERSION = 2
export const AI_BASE_URL_MAX_LENGTH = 2048
export const AI_API_KEY_MAX_LENGTH = 4096
export const AI_MODEL_MAX_LENGTH = 200
export const AI_MESSAGE_MAX_COUNT = 64
export const AI_MESSAGE_MAX_LENGTH = 100_000
export const AI_THINKING_LEVEL_MAX_LENGTH = 40

export const AI_PROVIDER_IDS = ['ollama', 'deepseek', 'minimax', 'qwen'] as const
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number]

export interface AiProviderDefinition {
  id: AiProviderId
  label: string
  caption: string
  /** Runtime label shown by AI Console; every provider is a wireclaw provider. */
  engine: string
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
    engine: 'WIRECLAW',
    defaultBaseUrl: 'http://127.0.0.1:11434',
    defaultModel: '',
    requiresApiKey: false,
    apiKeyLabel: 'API KEY',
    hint: 'wireclaw OllamaProvider: native /api/chat with /api/tags model listing. No key required.'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    caption: 'OFFICIAL API',
    engine: 'WIRECLAW',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    requiresApiKey: true,
    apiKeyLabel: 'API KEY',
    hint: 'wireclaw DeepSeekProvider: Chat Completions + Files API. Models: deepseek-chat, deepseek-reasoner.'
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    caption: 'OPENAI-COMPATIBLE',
    engine: 'WIRECLAW',
    defaultBaseUrl: 'https://api.minimax.cn',
    defaultModel: 'MiniMax-M3.1-Flash',
    requiresApiKey: true,
    apiKeyLabel: 'API KEY',
    hint: 'wireclaw MiniMaxChatProvider. Use https://api.minimax.io when you are on the international site.'
  },
  {
    id: 'qwen',
    label: 'Qwen',
    caption: 'DASHSCOPE',
    engine: 'WIRECLAW',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    requiresApiKey: true,
    apiKeyLabel: 'API KEY',
    hint: 'wireclaw QwenChatProvider on the DashScope OpenAI-compatible endpoint.'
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
    // Keep an in-progress invalid value visible so AI Console can flag it
    // instead of silently snapping back to the default.
    if (!baseUrl) baseUrl = definition.defaultBaseUrl
  } else {
    baseUrl = definition.defaultBaseUrl
  }

  // Ollama speaks a native API at the root; a pasted OpenAI-style /v1 suffix
  // would otherwise produce /v1/api/tags.
  if (id === 'ollama') baseUrl = baseUrl.replace(/\/v1$/i, '')

  let apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, AI_API_KEY_MAX_LENGTH) : ''
  if (!definition.requiresApiKey) apiKey = ''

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
  /** Wireclaw thinking toggle; omitted keeps the provider default. */
  think?: boolean
  /** Wireclaw thinking level; providers map it to their own parameter. */
  thinkingLv?: string | number
}

export function sanitizeAiChatOptions(input: unknown): AiChatOptions {
  const raw = asRecord(input)
  const options: AiChatOptions = {}

  if (typeof raw.model === 'string' && raw.model.trim()) {
    options.model = raw.model.trim().slice(0, AI_MODEL_MAX_LENGTH)
  }
  if (typeof raw.think === 'boolean') options.think = raw.think
  if (typeof raw.thinkingLv === 'number' && Number.isFinite(raw.thinkingLv)) {
    options.thinkingLv = raw.thinkingLv
  } else if (typeof raw.thinkingLv === 'string' && raw.thinkingLv.trim()) {
    options.thinkingLv = raw.thinkingLv.trim().slice(0, AI_THINKING_LEVEL_MAX_LENGTH)
  }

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
  name?: string
  size?: number
  family?: string
  parameterSize?: string
  modifiedAt?: string
  capabilities?: string[]
  /** Provider-declared thinking levels; missing means a plain on / off toggle. */
  thinkingLevels?: (string | number)[]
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

export type AiAttachmentStorageMode = 'workspace' | 'custom'

/** UI-safe attachment storage summary. Absolute host paths never leave main. */
export interface AiAttachmentStorageInfo {
  mode: AiAttachmentStorageMode
  /** `.wireclaw` for the workspace default, otherwise the folder's basename. */
  label: string
  /** False when the configured root lives outside the current workspace. */
  inWorkspace: boolean
  /** False when the workspace convention is used (no machine-local override). */
  overridden: boolean
  sessionCount: number
  fileCount: number
  totalBytes: number
}

export interface AiAttachmentStorageResult {
  canceled: boolean
  info?: AiAttachmentStorageInfo
  error?: string
  /** Non-fatal issue, for example the old folder could not be removed. */
  warning?: string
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

export interface AiAttachmentData {
  contentHash: string
  name: string
  mimeType: string | null
  contentBase64: string
  size: number
}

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
  /** Wireclaw attachment storage summary for the current workspace. */
  getAttachmentsInfo(): Promise<AiAttachmentStorageInfo>
  /** Read an attachment owned by one live/stored session as base64. */
  readAttachment(sessionId: string, contentHash: string): Promise<AiAttachmentData | null>
  /** Pick a new root and migrate existing session attachments into it. */
  chooseAttachmentsRoot(): Promise<AiAttachmentStorageResult>
  /** Move attachments back to `<workspace>/.wireclaw`. */
  resetAttachmentsRoot(): Promise<AiAttachmentStorageResult>
  /** Reveal the current attachment root in the OS file manager. */
  revealAttachmentsRoot(): Promise<boolean>
  /** Publish the active Notes editor context for AI tools. */
  updateContext(update: AiContextUpdate): Promise<void>
  /** Subscribe to main-process editor replacement requests. */
  onNotesEditRequest(callback: (request: AiNotesEditRequest) => void): () => void
  /** Complete a main-process editor replacement request. */
  respondNotesEdit(result: AiNotesEditResult): Promise<void>
  /** Subscribe to main-process PDF page text / image requests. */
  onPdfRequest(callback: (request: AiPdfRequest) => void): () => void
  /** Complete a main-process PDF request. */
  respondPdf(result: AiPdfResponse): Promise<void>
  /** Insert Markdown at the current cursor in the active note. */
  insertIntoActiveNote(text: string): Promise<boolean>
}
