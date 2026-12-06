import { computed, reactive } from 'vue'
import { AI_PROVIDERS, type AiConfig, type AiModelInfo, type AiProviderId } from '@shared/ai'
import type { AiChatEvent, AiChatSessionInfo, AiChatSnapshot } from '@shared/ai-chat'
import type { AiConfigure } from '@shared/ai-configure'
import type { AiSessionEnvelope, AiSessionSummary, AiSessionTree } from '@shared/ai-session'
import { readAiChatAppearance } from './appearance'

export interface ChatToolView {
  callId: string
  name: string
  params: Record<string, unknown>
  isSuccess?: boolean
  duration?: number
  error?: string
}

export interface ChatAttachmentView {
  contentHash: string
  name?: string
  mimeType?: string
}

export interface ChatMessageView {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  thinking?: string
  tool?: ChatToolView
  attachments?: ChatAttachmentView[]
}

export interface PendingApprovalView {
  callId: string
  name: string
  params: Record<string, unknown>
  description?: string
}

interface ChatState {
  ready: boolean
  loading: boolean
  sending: boolean
  /** False while another window is the controller of the current run. */
  isController: boolean
  autoScroll: boolean
  error: string
  search: string
  favoritesOnly: boolean
  sessions: AiSessionTree
  active: AiChatSessionInfo | null
  sessionPath: string
  title: string
  messages: ChatMessageView[]
  streamingContent: string
  streamingThinking: string
  /** True once the runtime reports `thinking-over` for the current run. */
  streamingThinkingDone: boolean
  streamingAttachments: ChatAttachmentView[]
  attachmentRevision: number
  pendingApproval: PendingApprovalView | null
  config: AiConfig | null
  configures: AiConfigure[]
  models: Partial<Record<AiProviderId, AiModelInfo[]>>
  lastUserText: string
}

const state = reactive<ChatState>({
  ready: false,
  loading: false,
  sending: false,
  isController: true,
  autoScroll: true,
  error: '',
  search: '',
  favoritesOnly: false,
  sessions: { folders: [], sessions: [], lastSessionId: null },
  active: null,
  sessionPath: '',
  title: '',
  messages: [],
  streamingContent: '',
  streamingThinking: '',
  streamingThinkingDone: false,
  streamingAttachments: [],
  attachmentRevision: 0,
  pendingApproval: null,
  config: null,
  configures: [],
  models: {},
  lastUserText: ''
})

let eventUnsubscribe: (() => void) | null = null
let initialized = false

function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let text = ''
  for (const part of content) {
    if (!part || typeof part !== 'object') continue
    if (part.type === 'text' && typeof part.text === 'string') text += part.text
  }
  return text
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function attachmentsFromContent(content: unknown): ChatAttachmentView[] {
  if (!Array.isArray(content)) return []
  const attachments: ChatAttachmentView[] = []
  for (const part of content) {
    if (!part || typeof part !== 'object') continue
    if (part.type !== 'attachment') continue
    const attachment = asRecord(part.attachment)
    if (typeof attachment.contentHash === 'string') {
      attachments.push({
        contentHash: attachment.contentHash,
        ...(typeof attachment.name === 'string' ? { name: attachment.name } : {}),
        ...(typeof attachment.mimeType === 'string' ? { mimeType: attachment.mimeType } : {})
      })
    }
  }
  return attachments
}

/**
 * Tool messages persist only their result status; the arguments live on the
 * assistant `toolCalls` that requested them. Rebuild the mapping so reopened
 * sessions keep showing what each call was asked to do.
 */
function collectToolCallParams(rawMessages: unknown[]): Map<string, Record<string, unknown>> {
  const params = new Map<string, Record<string, unknown>>()
  for (const raw of rawMessages) {
    const message = asRecord(raw)
    if (message.role !== 'assistant') continue
    const calls = Array.isArray(message.toolCalls) ? message.toolCalls : []
    for (const call of calls) {
      const record = asRecord(call)
      if (typeof record.id !== 'string') continue
      params.set(record.id, asRecord(record.params))
    }
  }
  return params
}

export function messagesFromEnvelope(envelope: AiSessionEnvelope): ChatMessageView[] {
  const data = asRecord(envelope.session)
  const rawMessages = Array.isArray(data.messages) ? data.messages : []
  const toolCallParams = collectToolCallParams(rawMessages)
  const messages: ChatMessageView[] = []
  rawMessages.forEach((raw, index) => {
    const message = asRecord(raw)
    const role = message.role
    if (role === 'user') {
      const content = contentText(message.content)
      const attachments = attachmentsFromContent(message.content)
      if (content || attachments.length) {
        messages.push({
          id: `history-user-${index}`,
          role: 'user',
          content,
          ...(attachments.length ? { attachments } : {})
        })
      }
      return
    }
    if (role === 'assistant') {
      const content = contentText(message.content)
      const thinking = typeof message.thinking === 'string' ? message.thinking : ''
      const attachments = attachmentsFromContent(message.content)
      if (content || thinking || attachments.length) {
        messages.push({
          id: `history-assistant-${index}`,
          role: 'assistant',
          content,
          ...(thinking ? { thinking } : {}),
          ...(attachments.length ? { attachments } : {})
        })
      }
      return
    }
    if (role === 'tool') {
      const details = asRecord(message.details)
      const attachments = attachmentsFromContent(message.content)
      const callId = typeof message.callId === 'string' ? message.callId : `tool-${index}`
      messages.push({
        id: `history-tool-${index}`,
        role: 'tool',
        content: contentText(message.content),
        ...(attachments.length ? { attachments } : {}),
        tool: {
          callId,
          name: typeof message.toolName === 'string' ? message.toolName : 'tool',
          params: toolCallParams.get(callId) ?? {},
          ...(typeof details.isSuccess === 'boolean' ? { isSuccess: details.isSuccess } : {}),
          ...(typeof details.duration === 'number' ? { duration: details.duration } : {}),
          ...(asRecord(details.error).message
            ? { error: String(asRecord(details.error).message) }
            : {})
        }
      })
    }
  })
  return messages
}

/** Converts a live runtime snapshot into the same view model as stored history. */
export function messagesFromSessionData(session: unknown): ChatMessageView[] {
  return messagesFromEnvelope({ session } as AiSessionEnvelope)
}

function applySnapshot(snapshot: AiChatSnapshot): void {
  state.active = snapshot.info
  state.sessionPath = snapshot.info.path
  state.title = snapshot.title
  state.messages = messagesFromSessionData(snapshot.session)
  for (const call of snapshot.toolCalls) upsertToolMessage(call)
  state.streamingContent = snapshot.streamingContent
  state.streamingThinking = snapshot.streamingThinking
  state.streamingThinkingDone = false
  state.streamingAttachments = []
  state.attachmentRevision += 1
  state.pendingApproval = snapshot.pendingApproval
  state.sending = snapshot.info.state === 'running' || snapshot.info.state === 'paused'
  state.isController = snapshot.controller
  state.autoScroll = true
  state.lastUserText =
    [...state.messages].reverse().find((message) => message.role === 'user')?.content ?? ''
}

function findSession(path: string): AiSessionSummary | null {
  return state.sessions.sessions.find((session) => session.path === path) ?? null
}

function upsertToolMessage(event: {
  callId: string
  name: string
  params?: Record<string, unknown>
  isSuccess?: boolean
  duration?: number
  error?: string
}): void {
  const existing = state.messages.find(
    (message) => message.role === 'tool' && message.tool?.callId === event.callId
  )
  if (existing) {
    existing.tool = {
      callId: event.callId,
      name: event.name,
      params: event.params ?? existing.tool?.params ?? {},
      ...(event.isSuccess !== undefined
        ? { isSuccess: event.isSuccess }
        : existing.tool?.isSuccess !== undefined
          ? { isSuccess: existing.tool.isSuccess }
          : {}),
      ...(event.duration !== undefined
        ? { duration: event.duration }
        : existing.tool?.duration !== undefined
          ? { duration: existing.tool.duration }
          : {}),
      ...(event.error
        ? { error: event.error }
        : existing.tool?.error
          ? { error: existing.tool.error }
          : {})
    }
    existing.content = event.error ?? existing.content
    return
  }
  state.messages.push({
    id: `tool-${event.callId}`,
    role: 'tool',
    content: event.error ?? '',
    tool: {
      callId: event.callId,
      name: event.name,
      params: event.params ?? {},
      ...(event.isSuccess !== undefined ? { isSuccess: event.isSuccess } : {}),
      ...(event.duration !== undefined ? { duration: event.duration } : {})
    }
  })
}

function appendToolAttachment(
  callId: string,
  attachment: ChatAttachmentView,
  toolName?: string
): void {
  let message = state.messages.find(
    (item) => item.role === 'tool' && item.tool?.callId === callId
  )
  if (!message) {
    message = {
      id: `tool-${callId}`,
      role: 'tool',
      content: '',
      tool: { callId, name: toolName ?? 'tool', params: {} }
    }
    state.messages.push(message)
  }
  const current = message.attachments ?? []
  if (current.some((item) => item.contentHash === attachment.contentHash)) return
  message.attachments = [...current, attachment]
  state.attachmentRevision += 1
}

function clearActiveSession(): void {
  state.active = null
  state.sessionPath = ''
  state.title = ''
  state.messages = []
  state.streamingContent = ''
  state.streamingThinking = ''
  state.streamingThinkingDone = false
  state.streamingAttachments = []
  state.pendingApproval = null
  state.sending = false
  state.isController = true
  state.lastUserText = ''
  state.attachmentRevision += 1
}

/**
 * Names a still-untitled session after its first completed round. Only the
 * controller asks, so a second host mirroring the same run does not title twice.
 */
async function autoNameSession(): Promise<void> {
  const active = state.active
  if (!active || !state.isController) return
  const title = state.title.trim()
  if (title && !/^new session$/i.test(title)) return
  try {
    await window.ditto!.aiChat.generateTitle(active.sessionId)
  } catch {
    // Best effort: a failed model call leaves the default title in place.
  }
}

function handleEvent(event: AiChatEvent & { sessionId: string }): void {
  // A session switch replaces the active session id, so this event must be
  // handled before the "same session" guard.
  if (event.type === 'session-replaced') {
    applySnapshot(event.snapshot)
    void loadModels(event.snapshot.info.providerId)
    void refreshSessions()
    return
  }
  if (!state.active || event.sessionId !== state.active.sessionId) return
  switch (event.type) {
    case 'state':
      state.active.state = event.state
      state.sending = event.state === 'running' || event.state === 'paused'
      if (event.state !== 'paused') state.pendingApproval = null
      return
    case 'token':
      if (event.thinking) state.streamingThinking += event.token
      else state.streamingContent += event.token
      return
    case 'thinking-over':
      state.streamingThinking = event.thinking
      state.streamingThinkingDone = true
      return
    case 'tool-start':
      upsertToolMessage(event)
      return
    case 'tool-end':
      upsertToolMessage(event)
      return
    case 'approval-required':
      state.pendingApproval = event
      state.sending = true
      return
    case 'user-input-required':
      state.error = 'The model requested user input, which the chat UI does not support yet.'
      return
    case 'attachment': {
      const attachment: ChatAttachmentView = {
        contentHash: event.contentHash,
        ...(event.name ? { name: event.name } : {}),
        ...(event.mimeType ? { mimeType: event.mimeType } : {})
      }
      if (event.callId) {
        // Tool media belongs to the tool card that is already in the message
        // list. Keeping it there avoids a temporary image at the tail that jumps
        // back when the streaming assistant message is replaced by history.
        appendToolAttachment(event.callId, attachment, event.toolName)
        return
      }
      if (
        !state.streamingAttachments.some(
          (item) => item.contentHash === event.contentHash
        )
      ) {
        state.streamingAttachments.push(attachment)
        state.attachmentRevision += 1
      }
      return
    }
    case 'usage':
      state.active.usage = event.usage
      return
    case 'title':
      state.title = event.title
      void refreshSessions()
      return
    case 'user':
      state.messages.push({ id: event.id, role: 'user', content: event.content })
      state.lastUserText = event.content
      return
    case 'control':
      state.isController = event.controller
      return
    case 'approval-resolved':
      state.pendingApproval = null
      return
    case 'session-closed':
      clearActiveSession()
      void refreshSessions()
      return
    case 'session-updated':
      state.active = event.info
      void loadModels(event.info.providerId)
      return
    case 'error':
      state.error = event.message
      return
    case 'complete':
      state.sending = false
      state.pendingApproval = null
      state.active.usage = event.usage
      state.active.state = 'idle'
      void refreshHistory()
      void autoNameSession()
      return
    default:
      return
  }
}

export async function refreshSessions(): Promise<void> {
  state.sessions = await window.ditto!.aiSessions.list()
  if (state.sessionPath) {
    const summary = findSession(state.sessionPath)
    if (summary) state.title = summary.title
  }
}

async function loadConfig(): Promise<void> {
  state.config = await window.ditto!.ai.getConfig()
}

async function loadModels(providerId: AiProviderId): Promise<void> {
  if (state.models[providerId]?.length) return
  try {
    const result = await window.ditto!.ai.listModels(providerId)
    if (result.ok) state.models[providerId] = result.models
  } catch {
    // The chat footer still shows the configured model if listing fails.
  }
}

export async function initChat(): Promise<void> {
  if (!initialized) {
    initialized = true
    eventUnsubscribe = window.ditto!.aiChat.onEvent(handleEvent)
  }
  if (state.ready) return
  state.loading = true
  state.error = ''
  try {
    await Promise.all([refreshSessions(), loadConfig(), refreshConfigures()])
    const last = state.sessions.lastSessionId
      ? state.sessions.sessions.find((session) => session.id === state.sessions.lastSessionId)
      : null
    const target = last ?? state.sessions.sessions[0] ?? null
    if (target) await openSession(target.path)
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not load AI sessions.'
  } finally {
    state.loading = false
    state.ready = true
  }
}

export async function openSession(path: string): Promise<void> {
  if (!path) return
  state.loading = true
  state.error = ''
  try {
    if (state.active && state.active.path !== path) {
      await window.ditto!.aiChat.close(state.active.sessionId)
    }
    const snapshot = await window.ditto!.aiChat.open(path)
    applySnapshot(snapshot)
    await window.ditto!.aiSessions.setLastSession(snapshot.info.sessionId)
    await loadModels(snapshot.info.providerId)
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not open the AI session.'
  } finally {
    state.loading = false
  }
}

export async function createSession(): Promise<void> {
  state.loading = true
  state.error = ''
  try {
    const created = await window.ditto!.aiSessions.create('', { title: 'New session' })
    await refreshSessions()
    await openSession(created.path)
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not create an AI session.'
  } finally {
    state.loading = false
  }
}

export async function refreshHistory(): Promise<void> {
  if (!state.sessionPath) return
  try {
    const file = await window.ditto!.aiSessions.read(state.sessionPath)
    state.messages = messagesFromEnvelope(file.envelope)
    state.title = file.envelope.title
    state.streamingContent = ''
    state.streamingThinking = ''
    state.streamingThinkingDone = false
    state.streamingAttachments = []
    state.lastUserText =
      [...state.messages].reverse().find((message) => message.role === 'user')?.content ??
      state.lastUserText
    if (state.active) {
      state.active.usage = file.envelope.usage
      if (!state.sending) state.active.state = 'idle'
    }
    await refreshSessions()
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not refresh the session.'
  }
}

export async function sendMessage(text: string): Promise<void> {
  const content = text.trim()
  if (!content || !state.active || state.sending || !state.isController) return
  state.error = ''
  state.lastUserText = content
  state.streamingContent = ''
  state.streamingThinking = ''
  state.streamingThinkingDone = false
  state.streamingAttachments = []
  state.pendingApproval = null
  state.sending = true
  state.autoScroll = true
  try {
    await window.ditto!.aiChat.send(state.active.sessionId, content, {
      webSearch: readAiChatAppearance().webSearchEnabled
    })
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'The AI request failed.'
  } finally {
    // Another window may already be running; the snapshot is the authoritative
    // controller / streaming state after this send attempt settles.
    await syncChatState()
  }
}

/** Re-attaches this window and replaces the store with the live snapshot. */
export async function syncChatState(): Promise<void> {
  if (!state.active?.path) return
  try {
    applySnapshot(await window.ditto!.aiChat.open(state.active.path))
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not sync the AI session.'
  }
}

export async function abortRun(): Promise<void> {
  if (!state.active || !state.isController) return
  await window.ditto!.aiChat.abort(state.active.sessionId)
}

export async function approveTool(decision: 'approve' | 'deny'): Promise<void> {
  if (!state.active || !state.pendingApproval || !state.isController) return
  const ok = await window.ditto!.aiChat.approve(state.active.sessionId, decision)
  if (ok) state.pendingApproval = null
}

export async function ensureModels(providerId: AiProviderId): Promise<AiModelInfo[]> {
  await loadModels(providerId)
  return state.models[providerId] ?? []
}

export async function switchModel(
  providerId: AiProviderId,
  model: string
): Promise<void> {
  if (!state.active || state.sending || !state.isController) return
  try {
    await loadModels(providerId)
    let info = await window.ditto!.aiChat.setModel(state.active.sessionId, providerId, model)
    // A model that does not declare thinking support falls back to the provider
    // default instead of keeping an option the model cannot use.
    if (!supportsThinking(providerId, model) && info.thinking !== null) {
      info = await window.ditto!.aiChat.setThinking(state.active.sessionId, null, null)
    }
    state.active = info
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not switch the model.'
  }
}

export async function resendLast(): Promise<void> {
  if (state.lastUserText) await sendMessage(state.lastUserText)
}

export function setSearch(value: string): void {
  state.search = value
}

export function toggleFavoritesOnly(): void {
  state.favoritesOnly = !state.favoritesOnly
}

export async function renameSession(path: string, title: string): Promise<boolean> {
  const next = title.trim()
  if (!next) return false
  try {
    const file = await window.ditto!.aiSessions.rename(path, next)
    await refreshSessions()
    if (state.active?.path === path) state.title = file.envelope.title
    return true
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not rename the session.'
    return false
  }
}

export async function toggleFavorite(path: string): Promise<void> {
  const summary = findSession(path)
  if (!summary) return
  try {
    await window.ditto!.aiSessions.setFavorite(path, !summary.favorite)
    await refreshSessions()
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not update the favorite.'
  }
}

export async function deleteSession(path: string): Promise<void> {
  try {
    if (state.active?.path === path) {
      await window.ditto!.aiChat.close(state.active.sessionId, { force: true })
      clearActiveSession()
    }
    await window.ditto!.aiSessions.remove(path)
    await refreshSessions()
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not delete the session.'
  }
}

export async function refreshConfigures(): Promise<void> {
  try {
    state.configures = await window.ditto!.aiConfigures.list()
  } catch {
    // The panel falls back to the session snapshot when listing fails.
  }
}

export function modelInfoFor(providerId: AiProviderId, modelId: string): AiModelInfo | null {
  return state.models[providerId]?.find((model) => model.id === modelId) ?? null
}

export function supportsThinking(providerId: AiProviderId, modelId: string): boolean {
  return modelInfoFor(providerId, modelId)?.capabilities?.includes('thinking') === true
}

export function thinkingLevelsFor(
  providerId: AiProviderId,
  modelId: string
): (string | number)[] {
  return modelInfoFor(providerId, modelId)?.thinkingLevels ?? []
}

export async function setThinking(
  thinking: boolean | null,
  thinkingLevel: string | number | null
): Promise<void> {
  if (!state.active || state.sending || !state.isController) return
  try {
    state.active = await window.ditto!.aiChat.setThinking(
      state.active.sessionId,
      thinking,
      thinkingLevel
    )
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not update thinking options.'
  }
}

export async function applyConfigure(configureId: string): Promise<void> {
  if (!state.active || state.sending || !state.isController) return
  try {
    const info = await window.ditto!.aiChat.applyConfigure(state.active.sessionId, configureId)
    state.active = info
    await loadModels(info.providerId)
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not apply the AI configure.'
  }
}

export const chatState = state
export const chatReady = computed(() => state.ready)
export const providerOptions = AI_PROVIDERS
export const currentModels = computed(() =>
  state.active ? (state.models[state.active.providerId] ?? []) : []
)
export const filteredSessions = computed(() => {
  const query = state.search.trim().toLowerCase()
  return state.sessions.sessions.filter((session) => {
    if (state.favoritesOnly && !session.favorite) return false
    if (!query) return true
    return session.title.toLowerCase().includes(query)
  })
})
export const sessionFolders = computed(() => state.sessions.folders)
export const activeProviderLabel = computed(() => {
  if (!state.active) return ''
  return AI_PROVIDERS.find((provider) => provider.id === state.active?.providerId)?.label ?? ''
})
export const tokenLabel = computed(() =>
  state.active ? String(state.active.usage.totalTokens) : '—'
)

export const activeConfigureName = computed(
  () => state.active?.configureName || state.configures.find((item) => item.isDefault)?.name || 'Default'
)

export function disposeChatEvents(): void {
  eventUnsubscribe?.()
  eventUnsubscribe = null
  initialized = false
}
