import type { WebContents } from 'electron'
import type {
  AiChatEvent,
  AiChatSessionInfo,
  AiChatSnapshot,
  AiUserInputResult
} from '../../../../shared/ai-chat'
import {
  configureSnapshot,
  sanitizeThinkingLevel,
  type AiConfigureSnapshot
} from '../../../../shared/ai-configure'
import { IPC_CHANNELS } from '../../../../shared/ipc'
import type { FilesStore } from '../../files-store'
import type { NotesStore } from '../../notes-store'
import type { AiService } from '../service'
import type { AiConfigureStore } from '../configures/store'
import type { AiSessionStore } from '../sessions/store'
import type { AiAttachmentService } from '../attachments/service'
import type { AiContextBroker } from '../context/broker'
import type { AiNotesEditBroker } from '../context/edit-broker'
import type { AiPdfBroker } from '../context/pdf-broker'
import { DittoAiToolService } from '../tools/service'
import { createNotesToolModule } from '../tools/modules/notes'
import { createPdfToolModule } from '../tools/modules/pdf'
import { createWebToolModule } from '../tools/modules/web'
import type { WebSearchService } from '../../web-search/service'
import { AiSessionRuntime } from './session-runtime'
import { generateSessionTitle } from './title'

interface LiveSession {
  sessionId: string
  runtime: AiSessionRuntime
  subscribers: Map<number, WebContents>
  /** The subscriber allowed to send / stop / approve during the current run. */
  controllerId: number | null
  runActive: boolean
}

export interface AiSessionRuntimeServiceOptions {
  userDataPath: string
  getWorkspaceId: () => string | null
  ai: AiService
  sessions: AiSessionStore
  configures: AiConfigureStore
  attachments: AiAttachmentService
  notes: NotesStore
  files: FilesStore
  context: AiContextBroker
  edit: AiNotesEditBroker
  pdf: AiPdfBroker
  webSearch: WebSearchService
}

function eventChannelPayload(sessionId: string, event: AiChatEvent): {
  sessionId: string
  event: AiChatEvent
} {
  return { sessionId, event }
}

let userMessageSeq = 0

/**
 * Owns live wireclaw Sessions keyed by their workspace session id.
 *
 * A Session is lazy: opening a stored session constructs provider/history/
 * tools/attachments; closing it persists and releases resources. Multiple
 * renderer windows may attach to the same Session: every subscriber receives
 * the same events, while only one controller may write during a run.
 */
export class AiSessionRuntimeService {
  private readonly options: AiSessionRuntimeServiceOptions
  private readonly live = new Map<string, LiveSession>()
  private activeSessionId: string | null = null

  constructor(options: AiSessionRuntimeServiceOptions) {
    this.options = options
  }

  async open(path: string, webContents: WebContents): Promise<AiChatSnapshot> {
    const workspaceId = this.options.getWorkspaceId()
    if (!workspaceId) throw new Error('No workspace is open.')

    const file = await this.options.sessions.read(path)
    const sessionId = file.envelope.id
    const existing = this.live.get(sessionId)
    if (existing) {
      this.attach(existing, webContents)
      this.activeSessionId = sessionId
      return existing.runtime.snapshot(this.isController(existing, webContents))
    }

    const previous =
      this.activeSessionId && this.activeSessionId !== sessionId
        ? this.live.get(this.activeSessionId)
        : null
    if (previous?.runActive) {
      throw new Error('Stop the current AI run before switching sessions.')
    }

    const resolved = file.envelope.configureSnapshot
      ? null
      : this.options.configures.resolve(file.envelope.configureId)
    const configure: AiConfigureSnapshot =
      file.envelope.configureSnapshot ??
      (resolved
        ? configureSnapshot(resolved)
        : {
            name: 'Default',
            systemPrompt: '',
            providerId: null,
            model: null,
            thinking: null,
            thinkingLevel: null,
            toolScope: null,
            permission: 'approval'
          })
    const configureId = file.envelope.configureId ?? resolved?.id ?? ''

    const tools = new DittoAiToolService()
    tools.registerModule(
      createNotesToolModule({
        sessionId,
        workspaceId,
        userDataPath: this.options.userDataPath,
        notes: this.options.notes,
        files: this.options.files,
        context: this.options.context,
        edit: this.options.edit
      })
    )
    tools.registerModule(
      createPdfToolModule({
        context: this.options.context,
        pdf: this.options.pdf
      })
    )
    tools.registerModule(createWebToolModule({ search: this.options.webSearch }))

    const live: LiveSession = {
      sessionId,
      runtime: null as unknown as AiSessionRuntime,
      subscribers: new Map(),
      controllerId: null,
      runActive: false
    }

    const runtime = new AiSessionRuntime({
      sessionPath: file.path,
      store: this.options.sessions,
      ai: this.options.ai,
      tools,
      attachments: this.options.attachments,
      configure,
      configureId,
      onEvent: (event) => this.broadcast(live, event)
    })
    live.runtime = runtime

    try {
      await runtime.open()
      this.live.set(sessionId, live)
      const moved = previous
        ? [...previous.subscribers.values()].filter((subscriber) => !subscriber.isDestroyed())
        : []
      this.attach(live, webContents)
      for (const subscriber of moved) {
        if (subscriber.id === webContents.id) continue
        this.attach(live, subscriber)
      }
      this.activeSessionId = sessionId
      if (previous) {
        this.live.delete(previous.sessionId)
        await previous.runtime.close().catch(() => undefined)
      }
      const snapshot = runtime.snapshot(this.isController(live, webContents))
      const mirrorSnapshot = previous
        ? runtime.snapshot(true)
        : null
      if (mirrorSnapshot) {
        for (const subscriber of moved) {
          if (subscriber.id === webContents.id || subscriber.isDestroyed()) continue
          subscriber.send(
            IPC_CHANNELS.aiChatEvent,
            eventChannelPayload(sessionId, {
              type: 'session-replaced',
              snapshot: mirrorSnapshot
            })
          )
        }
      }
      return snapshot
    } catch (error) {
      this.live.delete(sessionId)
      if (this.activeSessionId === sessionId) this.activeSessionId = null
      await runtime.close().catch(() => undefined)
      throw error
    }
  }

  private attach(live: LiveSession, webContents: WebContents): void {
    if (webContents.isDestroyed()) throw new Error('The AI chat window is no longer available.')
    const id = webContents.id
    if (live.subscribers.has(id)) return
    live.subscribers.set(id, webContents)
    webContents.once('destroyed', () => {
      void this.detach(live.sessionId, id)
    })
  }

  private isController(live: LiveSession, webContents: WebContents): boolean {
    return live.controllerId === null || live.controllerId === webContents.id
  }

  private broadcast(live: LiveSession, event: AiChatEvent): void {
    for (const [id, webContents] of live.subscribers) {
      if (webContents.isDestroyed()) {
        live.subscribers.delete(id)
        continue
      }
      webContents.send(
        IPC_CHANNELS.aiChatEvent,
        eventChannelPayload(live.sessionId, event)
      )
    }
  }

  private broadcastControl(live: LiveSession): void {
    for (const [id, webContents] of live.subscribers) {
      if (webContents.isDestroyed()) {
        live.subscribers.delete(id)
        continue
      }
      webContents.send(
        IPC_CHANNELS.aiChatEvent,
        eventChannelPayload(live.sessionId, {
          type: 'control',
          controller: live.controllerId === null || live.controllerId === id
        })
      )
    }
  }

  private requireLive(sessionId: string, sender?: WebContents): LiveSession {
    const live = this.live.get(sessionId)
    if (!live) throw new Error('The AI session is not open.')
    if (sender && !live.subscribers.has(sender.id)) {
      throw new Error('This window is not attached to the AI session.')
    }
    return live
  }

  async send(
    sessionId: string,
    text: unknown,
    options: unknown,
    sender?: WebContents
  ): Promise<void> {
    const content = typeof text === 'string' ? text : ''
    if (!content.trim()) throw new Error('The message is empty.')
    if (!sender) throw new Error('The AI chat sender is missing.')
    const live = this.requireLive(sessionId, sender)
    if (live.runActive || live.runtime.isBusy()) {
      throw new Error('The AI session is busy in another chat window.')
    }

    live.runActive = true
    live.controllerId = sender.id
    this.broadcastControl(live)
    userMessageSeq += 1
    this.broadcast(live, {
      type: 'user',
      id: `user-${Date.now()}-${userMessageSeq}`,
      content
    })

    const webSearch =
      options && typeof options === 'object' && !Array.isArray(options)
        ? (options as Record<string, unknown>).webSearch
        : undefined
    try {
      await live.runtime.send(content, {
        webSearch: typeof webSearch === 'boolean' ? webSearch : true
      })
    } finally {
      live.runActive = false
      live.controllerId = null
      this.broadcastControl(live)
    }
  }

  abort(sessionId: string, sender?: WebContents): boolean {
    const live = this.requireLive(sessionId, sender)
    if (!live.runActive || live.controllerId !== sender?.id) return false
    return live.runtime.abort()
  }

  approve(sessionId: string, decision: unknown, sender?: WebContents): boolean {
    if (decision !== 'approve' && decision !== 'deny') return false
    const live = this.requireLive(sessionId, sender)
    if (live.controllerId !== sender?.id) return false
    const ok = live.runtime.approve(decision)
    if (ok) this.broadcast(live, { type: 'approval-resolved' })
    return ok
  }

  respondUserInput(
    sessionId: string,
    input: unknown,
    sender?: WebContents
  ): boolean {
    if (!input || typeof input !== 'object') return false
    const live = this.requireLive(sessionId, sender)
    if (live.controllerId !== sender?.id) return false
    return live.runtime.respondUserInput(input as AiUserInputResult)
  }

  async setModel(
    sessionId: string,
    providerId: unknown,
    model: unknown,
    sender?: WebContents
  ): Promise<AiChatSessionInfo> {
    const live = this.requireLive(sessionId, sender)
    if (live.runActive) throw new Error('The AI session is busy.')
    const info = await live.runtime.setModel(
      typeof providerId === 'string' ? providerId : '',
      typeof model === 'string' ? model : ''
    )
    this.remember(info)
    this.broadcast(live, { type: 'session-updated', info })
    return info
  }

  async setThinking(
    sessionId: string,
    thinking: unknown,
    thinkingLevel: unknown,
    sender?: WebContents
  ): Promise<AiChatSessionInfo> {
    const live = this.requireLive(sessionId, sender)
    if (live.runActive) throw new Error('The AI session is busy.')
    const value = thinking === true ? true : thinking === false ? false : null
    const level = value === true ? sanitizeThinkingLevel(thinkingLevel) : null
    const info = await live.runtime.setThinking(value, level)
    this.remember(info)
    this.broadcast(live, { type: 'session-updated', info })
    return info
  }

  async applyConfigure(
    sessionId: string,
    configureId: unknown,
    sender?: WebContents
  ): Promise<AiChatSessionInfo> {
    const live = this.requireLive(sessionId, sender)
    if (live.runActive) throw new Error('The AI session is busy.')
    const configure = this.options.configures.get(
      typeof configureId === 'string' ? configureId : ''
    )
    if (!configure) throw new Error('AI configure does not exist.')
    const info = await live.runtime.applyConfigure(
      configureSnapshot(configure),
      configure.id
    )
    this.broadcast(live, { type: 'session-updated', info })
    return info
  }

  /**
   * Names a session from its first completed round with the session's own
   * provider / model. Returns the applied title, or `''` when it is not eligible
   * (already titled, still running, model call failed, or renamed meanwhile).
   */
  async generateTitle(sessionId: string, sender?: WebContents): Promise<string> {
    const live = this.requireLive(sessionId, sender)
    if (live.runActive) return ''
    const seed = live.runtime.titleSeed()
    if (!seed) return ''
    let title = ''
    try {
      title = await generateSessionTitle(this.options.ai, seed)
    } catch {
      return ''
    }
    if (!title) return ''
    // The user may have renamed the session while the model was answering.
    const current = await this.options.sessions.read(live.runtime.path).catch(() => null)
    if (!current || current.envelope.title !== seed.title) return ''
    const renamed = await this.options.sessions.rename(live.runtime.path, title)
    live.runtime.applyTitle(renamed.envelope.title)
    this.broadcast(live, { type: 'title', title: renamed.envelope.title })
    return renamed.envelope.title
  }

  private remember(info: AiChatSessionInfo): void {
    this.options.configures.rememberSelection({
      providerId: info.providerId,
      model: info.model,
      thinking: info.thinking ?? null,
      thinkingLevel: info.thinkingLevel ?? null
    })
  }

  async close(
    sessionId: string,
    sender?: WebContents,
    options?: { force?: boolean }
  ): Promise<void> {
    const live = this.live.get(sessionId)
    if (!live) return
    if (options?.force) {
      this.live.delete(sessionId)
      if (this.activeSessionId === sessionId) this.activeSessionId = null
      this.broadcast(live, { type: 'session-closed' })
      await live.runtime.close()
      return
    }
    if (sender) {
      await this.detach(sessionId, sender.id)
      return
    }
    this.live.delete(sessionId)
    if (this.activeSessionId === sessionId) this.activeSessionId = null
    await live.runtime.close()
  }

  private async detach(sessionId: string, webContentsId: number): Promise<void> {
    const live = this.live.get(sessionId)
    if (!live) return
    if (!live.subscribers.delete(webContentsId)) return
    if (live.controllerId === webContentsId) {
      live.controllerId = live.subscribers.keys().next().value ?? null
      this.broadcastControl(live)
    }
    if (live.subscribers.size > 0) return
    this.live.delete(sessionId)
    if (this.activeSessionId === sessionId) this.activeSessionId = null
    await live.runtime.close().catch(() => undefined)
  }

  async closeAll(): Promise<void> {
    const ids = [...this.live.keys()]
    await Promise.all(ids.map((id) => this.close(id)))
  }

  closeForWindow(webContentsId: number): void {
    for (const [sessionId, live] of [...this.live]) {
      if (live.subscribers.has(webContentsId)) void this.detach(sessionId, webContentsId)
    }
  }
}
