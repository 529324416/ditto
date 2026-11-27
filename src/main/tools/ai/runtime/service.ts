import type { WebContents } from 'electron'
import type { AiChatEvent, AiChatSessionInfo, AiUserInputResult } from '../../../../shared/ai-chat'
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
import { DittoAiToolService } from '../tools/service'
import { createNotesToolModule } from '../tools/modules/notes'
import { createWebToolModule } from '../tools/modules/web'
import type { WebSearchService } from '../../web-search/service'
import { AiSessionRuntime } from './session-runtime'

interface LiveSession {
  runtime: AiSessionRuntime
  webContentsId: number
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
  webSearch: WebSearchService
}

function eventChannelPayload(sessionId: string, event: AiChatEvent): {
  sessionId: string
  event: AiChatEvent
} {
  return { sessionId, event }
}

/**
 * Owns live wireclaw Sessions keyed by their workspace session id.
 *
 * A Session is lazy: opening a stored session constructs provider/history/
 * tools/attachments; closing it persists and releases resources. Only one live
 * runtime exists per session id.
 */
export class AiSessionRuntimeService {
  private readonly options: AiSessionRuntimeServiceOptions
  private readonly live = new Map<string, LiveSession>()

  constructor(options: AiSessionRuntimeServiceOptions) {
    this.options = options
  }

  async open(path: string, webContents: WebContents): Promise<AiChatSessionInfo> {
    const workspaceId = this.options.getWorkspaceId()
    if (!workspaceId) throw new Error('No workspace is open.')

    const file = await this.options.sessions.read(path)
    const sessionId = file.envelope.id
    const existing = this.live.get(sessionId)
    if (existing) await this.close(sessionId)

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
    tools.registerModule(createWebToolModule({ search: this.options.webSearch }))

    const runtime = new AiSessionRuntime({
      sessionPath: file.path,
      store: this.options.sessions,
      ai: this.options.ai,
      tools,
      attachments: this.options.attachments,
      configure,
      configureId,
      onEvent: (event) => {
        if (webContents.isDestroyed()) return
        webContents.send(
          IPC_CHANNELS.aiChatEvent,
          eventChannelPayload(sessionId, event)
        )
      }
    })

    try {
      const info = await runtime.open()
      this.live.set(sessionId, { runtime, webContentsId: webContents.id })
      webContents.once('destroyed', () => {
        if (this.live.get(sessionId)?.runtime !== runtime) return
        void this.close(sessionId)
      })
      return info
    } catch (error) {
      await runtime.close().catch(() => undefined)
      throw error
    }
  }

  private require(sessionId: string, sender?: WebContents): AiSessionRuntime {
    const live = this.live.get(sessionId)
    if (!live) throw new Error('The AI session is not open.')
    if (sender && live.webContentsId !== sender.id) {
      throw new Error('The AI session belongs to another window.')
    }
    return live.runtime
  }

  async send(sessionId: string, text: unknown, sender?: WebContents): Promise<void> {
    const runtime = this.require(sessionId, sender)
    await runtime.send(typeof text === 'string' ? text : '')
  }

  abort(sessionId: string, sender?: WebContents): boolean {
    return this.require(sessionId, sender).abort()
  }

  approve(sessionId: string, decision: unknown, sender?: WebContents): boolean {
    if (decision !== 'approve' && decision !== 'deny') return false
    return this.require(sessionId, sender).approve(decision)
  }

  respondUserInput(
    sessionId: string,
    input: unknown,
    sender?: WebContents
  ): boolean {
    if (!input || typeof input !== 'object') return false
    return this.require(sessionId, sender).respondUserInput(input as AiUserInputResult)
  }

  async setModel(
    sessionId: string,
    providerId: unknown,
    model: unknown,
    sender?: WebContents
  ): Promise<AiChatSessionInfo> {
    const runtime = this.require(sessionId, sender)
    const info = await runtime.setModel(
      typeof providerId === 'string' ? providerId : '',
      typeof model === 'string' ? model : ''
    )
    this.remember(info)
    return info
  }

  async setThinking(
    sessionId: string,
    thinking: unknown,
    thinkingLevel: unknown,
    sender?: WebContents
  ): Promise<AiChatSessionInfo> {
    const runtime = this.require(sessionId, sender)
    const value = thinking === true ? true : thinking === false ? false : null
    const level = value === true ? sanitizeThinkingLevel(thinkingLevel) : null
    const info = await runtime.setThinking(value, level)
    this.remember(info)
    return info
  }

  async applyConfigure(
    sessionId: string,
    configureId: unknown,
    sender?: WebContents
  ): Promise<AiChatSessionInfo> {
    const configure = this.options.configures.get(
      typeof configureId === 'string' ? configureId : ''
    )
    if (!configure) throw new Error('AI configure does not exist.')
    return await this.require(sessionId, sender).applyConfigure(
      configureSnapshot(configure),
      configure.id
    )
  }

  private remember(info: AiChatSessionInfo): void {
    this.options.configures.rememberSelection({
      providerId: info.providerId,
      model: info.model,
      thinking: info.thinking ?? null,
      thinkingLevel: info.thinkingLevel ?? null
    })
  }

  async close(sessionId: string): Promise<void> {
    const live = this.live.get(sessionId)
    if (!live) return
    this.live.delete(sessionId)
    await live.runtime.close()
  }

  async closeAll(): Promise<void> {
    const ids = [...this.live.keys()]
    await Promise.all(ids.map((id) => this.close(id)))
  }

  closeForWindow(webContentsId: number): void {
    for (const [sessionId, live] of this.live) {
      if (live.webContentsId !== webContentsId) continue
      void this.close(sessionId)
    }
  }
}
