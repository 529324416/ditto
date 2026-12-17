import {
  Session,
  SessionEventType,
  SessionHistory,
  SessionSerializer,
  system,
  type AttachmentFileManager,
  type ChatProvider,
  type MessageContent,
  type SessionEvent,
  type SessionPermission,
  type ToolApprovalDecision,
  type UserInputResult
} from 'wireclaw'
import type {
  AiChatEvent,
  AiChatPendingApproval,
  AiChatSessionInfo,
  AiChatSnapshot,
  AiChatState,
  AiChatUsage,
  AiUserInputResult
} from '../../../../shared/ai-chat'
import type { AiProviderId } from '../../../../shared/ai'
import {
  AI_SESSION_FORMAT,
  AI_SESSION_SCHEMA_VERSION,
  type AiSessionEnvelope
} from '../../../../shared/ai-session'
import type { AiConfigureSnapshot } from '../../../../shared/ai-configure'
import type { AiToolScope } from '../../../../shared/ai-tools'
import type { AiSessionStore } from '../sessions/store'
import type { AiService } from '../service'
import type { DittoAiToolService } from '../tools/service'
import { DEFAULT_AI_SESSION_PROMPT } from './prompt'
import { isDefaultSessionTitle, type AiSessionTitleSeed } from './title'

export interface AiSessionAttachmentHost {
  getManager(sessionId: string): Promise<AttachmentFileManager>
  release(sessionId: string): Promise<void>
}

export interface AiSessionRuntimeOptions {
  sessionPath: string
  store: AiSessionStore
  ai: AiService
  tools: DittoAiToolService
  attachments?: AiSessionAttachmentHost
  /** Applied configure snapshot; edits to the saved configure never touch it. */
  configure: AiConfigureSnapshot
  configureId: string
  onEvent: (event: AiChatEvent) => void
  permission?: SessionPermission
  /**
   * In-memory session (General Toolbar Explain). It is never read from or
   * written to the workspace session tree, so it cannot appear in the session
   * list or outlive the window that owns it.
   */
  ephemeral?: { id: string; title: string }
}

function messageText(content: MessageContent): string {
  if (typeof content === 'string') return content
  let text = ''
  for (const part of content) {
    if (part.type === 'text') text += part.text
  }
  return text
}

function mapState(session: Session): AiChatState {
  switch (session.state) {
    case 'run':
      return 'running'
    case 'pause':
      return 'paused'
    case 'cancel':
    case 'interrupt':
      return 'canceling'
    default:
      return 'idle'
  }
}

function usageOf(usage: {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}): AiChatUsage {
  return {
    promptTokens: Math.max(0, usage.promptTokens),
    completionTokens: Math.max(0, usage.completionTokens),
    totalTokens: Math.max(0, usage.totalTokens)
  }
}

/**
 * One live wireclaw Session.
 *
 * The runtime owns the provider instance, SessionHistory, attachment manager,
 * tool registry snapshot and persistence. Events are forwarded to the host
 * window; approvals and user-input requests stay pending until the renderer
 * responds.
 */
export class AiSessionRuntime {
  private readonly options: AiSessionRuntimeOptions
  private envelope: AiSessionEnvelope | null = null
  private session: Session | null = null
  private provider: ChatProvider | null = null
  private providerId = ''
  private model = ''
  private configure: AiConfigureSnapshot
  private configureId = ''
  private attachmentManager: AttachmentFileManager | undefined
  private mtimeMs = 0
  private unsubscribe: (() => void) | null = null
  private sending = false
  private streamingContent = ''
  private streamingThinking = ''
  private runToolCalls = new Map<
    string,
    { callId: string; name: string; params: Record<string, unknown> }
  >()

  constructor(options: AiSessionRuntimeOptions) {
    this.options = options
    this.configure = options.configure
    this.configureId = options.configureId
  }

  get id(): string {
    return this.envelope?.id ?? ''
  }

  get path(): string {
    return this.options.sessionPath
  }

  async open(): Promise<AiChatSessionInfo> {
    if (this.session) throw new Error('The session is already open.')

    if (this.options.ephemeral) {
      const now = new Date().toISOString()
      const id = this.options.ephemeral.id
      this.envelope = {
        format: AI_SESSION_FORMAT,
        schemaVersion: AI_SESSION_SCHEMA_VERSION,
        id,
        title: this.options.ephemeral.title,
        createdAt: now,
        updatedAt: now,
        providerId: this.configure.providerId ?? null,
        model: this.configure.model ?? null,
        configureId: this.configureId || null,
        configureSnapshot: this.configure,
        favorite: false,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        session: SessionSerializer.serialize(new SessionHistory(id))
      }
      this.mtimeMs = 0
    } else {
      const file = await this.options.store.read(this.options.sessionPath)
      this.envelope = file.envelope
      this.mtimeMs = file.mtimeMs
    }
    const envelope = this.envelope
    if (!envelope) throw new Error('The AI session envelope is missing.')

    let history = SessionSerializer.deserialize(envelope.session)
    let historyChanged = false
    if (history.messages.length === 0) {
      const prompt = this.configure.systemPrompt.trim() || DEFAULT_AI_SESSION_PROMPT
      history = new SessionHistory(history.id, [system(prompt)])
      historyChanged = true
    }

    const providerInfo = this.options.ai.createChatProvider(
      envelope.providerId ?? this.configure.providerId ?? undefined
    )
    const model = (envelope.model || this.configure.model || providerInfo.model).trim()
    if (!model) throw new Error('Select a model for this AI session first.')
    this.provider = providerInfo.provider
    this.providerId = providerInfo.providerId
    this.model = model

    this.attachmentManager = this.options.attachments
      ? await this.options.attachments.getManager(envelope.id)
      : undefined

    this.session = new Session(
      providerInfo.provider,
      history,
      this.runtimeOptions(),
      this.attachmentManager,
      { hostTools: { askUser: false, viewMedia: false } }
    )
    this.unsubscribe = this.session.subscribe((event) => this.handleEvent(event))

    const configureChanged =
      envelope.configureId !== this.configureId ||
      !envelope.configureSnapshot ||
      envelope.providerId !== this.providerId ||
      envelope.model !== this.model
    this.applyEnvelope()
    if (historyChanged || configureChanged) {
      await this.persist().catch((error) => this.emitError(error))
    } else {
      this.emitState()
    }
    return this.info()
  }

  info(): AiChatSessionInfo {
    return {
      sessionId: this.id,
      path: this.path,
      providerId: this.providerId as AiChatSessionInfo['providerId'],
      model: this.model,
      state: this.session ? mapState(this.session) : 'idle',
      usage: this.usage(),
      configureId: this.configureId,
      configureName: this.configure.name,
      thinking: this.configure.thinking,
      thinkingLevel: this.configure.thinkingLevel
    }
  }

  /**
   * Excerpt used for automatic naming. Only an untitled session with a completed
   * assistant reply is eligible, so an existing title is never overwritten and a
   * failed first run can still be named by a later one.
   */
  titleSeed(): AiSessionTitleSeed | null {
    if (this.options.ephemeral) return null
    const history = this.session?.history
    if (!history || !this.envelope) return null
    if (!isDefaultSessionTitle(this.envelope.title)) return null
    const userText = history.messages
      .filter((message) => message.role === 'user')
      .map((message) => messageText(message.content).trim())
      .find((text) => text.length > 0)
    if (!userText) return null
    const assistantText = history.messages
      .filter((message) => message.role === 'assistant')
      .map((message) => messageText(message.content).trim())
      .filter((text) => text.length > 0)
      .pop()
    if (!assistantText) return null
    return {
      title: this.envelope.title,
      providerId: this.providerId as AiProviderId,
      model: this.model,
      user: userText.slice(0, 2000),
      assistant: assistantText.slice(0, 4000)
    }
  }

  /** Mirrors a title renamed through the session store into live snapshots. */
  applyTitle(title: string): void {
    if (!this.envelope) return
    this.envelope = { ...this.envelope, title }
  }

  /**
   * A complete live view for a newly attached subscriber. Committed history is
   * combined with the pending messages and streaming buffers of the current run
   * so the mirror starts at the same point instead of at the next token.
   */
  snapshot(controller: boolean): AiChatSnapshot {
    const session = this.requireSession()
    const history = session.history
    const pending = session.activeRun?.pendingMessages ?? []
    const serialized = SessionSerializer.serialize(
      new SessionHistory(
        history?.id ?? this.id,
        [...(history?.messages ?? []), ...pending],
        history?.isArchived ?? false
      )
    )
    return {
      sessionId: this.id,
      info: this.info(),
      title: this.envelope?.title ?? '',
      session: serialized,
      streamingContent: this.streamingContent,
      streamingThinking: this.streamingThinking,
      toolCalls: [...this.runToolCalls.values()],
      pendingApproval: this.pendingApprovalView(),
      controller
    }
  }

  private pendingApprovalView(): AiChatPendingApproval | null {
    const approval = this.session?.pendingApproval
    if (!approval) return null
    return {
      callId: approval.call.id,
      name: approval.call.name,
      params: approval.call.params,
      ...(approval.tool?.description ? { description: approval.tool.description } : {})
    }
  }

  usage(): AiChatUsage {
    const usage = this.session?.history?.usage
    return usage
      ? usageOf(usage)
      : this.envelope?.usage
        ? usageOf(this.envelope.usage)
        : { promptTokens: 0, completionTokens: 0, totalTokens: 0 }
  }

  isBusy(): boolean {
    return Boolean(
      this.sending ||
        this.session?.isBusy ||
        this.session?.pendingApproval ||
        this.session?.pendingUserInput
    )
  }

  async send(text: string, options?: { webSearch?: boolean }): Promise<void> {
    const session = this.requireSession()
    if (!text.trim()) throw new Error('The message is empty.')
    if (this.isBusy()) throw new Error('The AI session is busy.')

    this.sending = true
    this.streamingContent = ''
    this.streamingThinking = ''
    this.runToolCalls.clear()
    this.emitState()
    let status: 'success' | 'error' | 'aborted' = 'success'
    try {
      const run = await session.run(text, {
        tools: this.options.tools.scopedSource(
          this.runToolScope(options?.webSearch !== false)
        ),
        permission: this.options.permission ?? this.configure.permission,
        maxSteps: 16,
        toolConcurrency: 1,
        enableUserInput: false
      })
      if (run.status === 'failed') status = 'error'
      else if (run.status === 'canceled') status = 'aborted'
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      status = /abort|cancel/i.test(message) ? 'aborted' : 'error'
      this.emit({ type: 'error', message })
    } finally {
      this.sending = false
      this.streamingContent = ''
      this.streamingThinking = ''
      this.runToolCalls.clear()
      // Persist before `complete`: the chat store reloads the session history on
      // completion and must see the committed messages.
      await this.persist().catch((error) => this.emitError(error))
      this.emit({ type: 'complete', status, usage: this.usage() })
      this.emitState()
    }
  }

  abort(): boolean {
    if (!this.session || !this.session.isBusy) return false
    this.session.cancel()
    return true
  }

  approve(decision: ToolApprovalDecision): boolean {
    return this.session?.resume(decision) ?? false
  }

  respondUserInput(input: AiUserInputResult): boolean {
    if (!this.session?.pendingUserInput) return false
    return this.session.respondUserInput(input as UserInputResult)
  }

  async setModel(providerId: string, model: string): Promise<AiChatSessionInfo> {
    const session = this.requireSession()
    if (this.isBusy()) throw new Error('The AI session is busy.')
    const info = this.options.ai.createChatProvider(providerId)
    const nextModel = (model || info.model).trim()
    if (!nextModel) throw new Error('Select a model first.')
    session.setProvider(info.provider)
    session.switchModel(nextModel)
    this.provider = info.provider
    this.providerId = info.providerId
    this.model = nextModel
    this.configure = {
      ...this.configure,
      providerId: info.providerId,
      model: nextModel
    }
    this.applyEnvelope()
    await this.persist()
    return this.info()
  }

  /**
   * Thinking options are fixed when wireclaw's Session is constructed, so an
   * idle runtime is rebuilt with the same history and provider.
   */
  async setThinking(
    thinking: boolean | null,
    thinkingLevel: string | number | null
  ): Promise<AiChatSessionInfo> {
    if (this.isBusy()) throw new Error('The AI session is busy.')
    this.configure = {
      ...this.configure,
      thinking: thinking === true ? true : thinking === false ? false : null,
      thinkingLevel: thinking === true ? thinkingLevel ?? null : null
    }
    this.rebuild()
    this.applyEnvelope()
    await this.persist()
    this.emitState()
    return this.info()
  }

  /** Applies a saved configure to an idle session without rewriting history. */
  async applyConfigure(
    configure: AiConfigureSnapshot,
    configureId: string
  ): Promise<AiChatSessionInfo> {
    if (this.isBusy()) throw new Error('The AI session is busy.')
    const providerInfo = this.options.ai.createChatProvider(
      configure.providerId ?? undefined
    )
    const nextModel = (configure.model || providerInfo.model).trim()
    if (!nextModel) throw new Error('Select a model first.')
    this.provider = providerInfo.provider
    this.providerId = providerInfo.providerId
    this.model = nextModel
    this.configure = { ...configure, providerId: providerInfo.providerId, model: nextModel }
    this.configureId = configureId
    this.rebuild()
    this.applyEnvelope()
    await this.persist()
    this.emitState()
    return this.info()
  }

  async close(): Promise<void> {
    try {
      this.session?.cancel()
      await this.persist()
    } catch (error) {
      console.warn('[ditto] AI session close could not persist', error)
    } finally {
      this.unsubscribe?.()
      this.unsubscribe = null
      this.session = null
      this.provider = null
      this.attachmentManager = undefined
      if (this.envelope && this.options.attachments) {
        await this.options.attachments.release(this.envelope.id).catch(() => undefined)
      }
      await this.options.tools.close().catch(() => undefined)
    }
  }

  private requireSession(): Session {
    if (!this.session) throw new Error('The AI session is not open.')
    return this.session
  }

  /**
   * The web switch is a chat-level preference, not a saved Configure field.
   * Intersect it with the Configure scope by adding a deny pattern so the
   * persisted tool scope stays untouched.
   */
  private runToolScope(webSearchAllowed: boolean): AiToolScope | null {
    if (webSearchAllowed) return this.configure.toolScope
    const scope = this.configure.toolScope
    return {
      ...(scope ?? {}),
      deny: [...(scope?.deny ?? []), 'ditto__web_*']
    }
  }

  private runtimeOptions(): { model: string; think?: boolean; thinkingLv?: string | number } {
    const options: { model: string; think?: boolean; thinkingLv?: string | number } = {
      model: this.model
    }
    if (this.configure.thinking === true) options.think = true
    else if (this.configure.thinking === false) options.think = false
    if (this.configure.thinking === true && this.configure.thinkingLevel !== null) {
      options.thinkingLv = this.configure.thinkingLevel
    }
    return options
  }

  private applyEnvelope(): void {
    if (!this.envelope) return
    this.envelope = {
      ...this.envelope,
      providerId: this.providerId as AiSessionEnvelope['providerId'],
      model: this.model || null,
      configureId: this.configureId,
      configureSnapshot: this.configure
    }
  }

  /** Rebuilds the idle wireclaw Session so new runtime options take effect. */
  private rebuild(): void {
    const history = this.session?.history
    if (!history || !this.provider) throw new Error('The AI session is not ready.')
    this.unsubscribe?.()
    this.unsubscribe = null
    this.session = new Session(
      this.provider,
      history,
      this.runtimeOptions(),
      this.attachmentManager,
      { hostTools: { askUser: false, viewMedia: false } }
    )
    this.unsubscribe = this.session.subscribe((event) => this.handleEvent(event))
  }

  private emit(event: AiChatEvent): void {
    try {
      this.options.onEvent(event)
    } catch (error) {
      console.error('[ditto] AI session event listener failed', error)
    }
  }

  private emitState(): void {
    if (!this.session) return
    this.emit({ type: 'state', state: mapState(this.session) })
  }

  private emitError(error: unknown): void {
    this.emit({
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    })
  }

  private handleEvent(event: SessionEvent): void {
    switch (event.type) {
      case SessionEventType.ASSISTANT_TOKEN:
        if (event.isThinking) this.streamingThinking += event.token
        else this.streamingContent += event.token
        this.emit({ type: 'token', token: event.token, thinking: event.isThinking })
        return
      case SessionEventType.ASSISTANT_THINKING_OVER:
        this.streamingThinking = event.thinking
        this.emit({ type: 'thinking-over', thinking: event.thinking })
        return
      case SessionEventType.TOOL_CALL_START:
        this.runToolCalls.set(event.call.id, {
          callId: event.call.id,
          name: event.call.name,
          params: event.call.params
        })
        this.emit({
          type: 'tool-start',
          callId: event.call.id,
          name: event.call.name,
          params: event.call.params
        })
        return
      case SessionEventType.TOOL_CALL_END:
        this.emit({
          type: 'tool-end',
          callId: event.call.id,
          name: event.call.name,
          isSuccess: event.result.status.isSuccess,
          duration: event.result.status.duration,
          ...(event.result.status.error
            ? { error: event.result.status.error.message }
            : {})
        })
        return
      case SessionEventType.TOOL_APPROVAL_REQUIRED:
        this.emit({
          type: 'approval-required',
          callId: event.call.id,
          name: event.call.name,
          params: event.call.params,
          ...(event.tool?.description ? { description: event.tool.description } : {})
        })
        return
      case SessionEventType.TOOL_INPUT_REQUIRED:
        this.emit({
          type: 'user-input-required',
          requestId: event.request.id,
          ...(event.request.title ? { title: event.request.title } : {})
        })
        return
      case SessionEventType.ASSISTANT_ATTACHMENT:
        this.emit({
          type: 'attachment',
          contentHash: event.attachment.contentHash,
          ...(event.name ? { name: event.name } : {}),
          ...(event.mimeType ? { mimeType: event.mimeType } : {})
        })
        return
      case SessionEventType.TOOL_ATTACHMENT:
        this.emit({
          type: 'attachment',
          contentHash: event.attachment.contentHash,
          ...(event.name ? { name: event.name } : {}),
          ...(event.mimeType ? { mimeType: event.mimeType } : {}),
          callId: event.call.id,
          toolName: event.call.name
        })
        return
      case SessionEventType.ASSISTANT_COMPLETE_TURN:
      case SessionEventType.ASSISTANT_COMPLETE:
        this.emit({ type: 'usage', usage: usageOf(event.usage) })
        return
      case SessionEventType.STATE_CHANGE:
        this.emitState()
        return
      case SessionEventType.ERROR:
        this.emit({ type: 'error', message: messageText(event.msg) })
        return
      case SessionEventType.USER_ABORT:
        this.emitState()
        return
      default:
        return
    }
  }

  private async persist(): Promise<void> {
    const session = this.session
    if (!session || !this.envelope) return
    const history = session.history
    if (!history) return

    const usage = usageOf(history.usage)
    if (this.options.ephemeral) {
      this.envelope = {
        ...this.envelope,
        updatedAt: new Date().toISOString(),
        providerId: this.providerId as AiSessionEnvelope['providerId'],
        model: this.model || null,
        configureId: this.configureId || this.envelope.configureId,
        configureSnapshot: this.configure,
        usage,
        session: SessionSerializer.serialize(history)
      }
      return
    }
    // Title/favorite are edited outside the runtime (session drawer). Re-read
    // those metadata fields so a completed run does not overwrite them.
    const latest = await this.options.store.read(this.path).catch(() => null)
    const envelope: AiSessionEnvelope = {
      ...this.envelope,
      title: latest?.envelope.title ?? this.envelope.title,
      favorite: latest?.envelope.favorite ?? this.envelope.favorite,
      updatedAt: new Date().toISOString(),
      providerId: this.providerId as AiSessionEnvelope['providerId'],
      model: this.model || null,
      configureId: this.configureId || this.envelope.configureId,
      configureSnapshot: this.configure,
      usage,
      session: SessionSerializer.serialize(history)
    }
    this.envelope = envelope

    const result = await this.options.store.save(
      this.path,
      envelope,
      latest?.mtimeMs ?? this.mtimeMs
    )
    if (result === 'saved') {
      const file = await this.options.store.read(this.path)
      this.mtimeMs = file.mtimeMs
    } else if (result === 'conflict') {
      throw new Error('The session file changed on disk; the latest run was not saved.')
    } else {
      throw new Error('The session file disappeared; the latest run was not saved.')
    }
  }
}
