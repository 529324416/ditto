import type { AiProviderId } from './ai'
import type { AiSessionUsage } from './ai-session'

export type AiChatState = 'idle' | 'running' | 'paused' | 'canceling' | 'error'

export type AiChatUsage = AiSessionUsage

export interface AiChatSessionInfo {
  sessionId: string
  path: string
  providerId: AiProviderId
  model: string
  state: AiChatState
  usage: AiChatUsage
  /** Applied DittoAIConfigure; the snapshot lives in the session envelope. */
  configureId?: string
  configureName?: string
  /** Null means the provider default (no `think` parameter is sent). */
  thinking?: boolean | null
  thinkingLevel?: string | number | null
}

export interface AiUserInputAnswer {
  questionId: string
  selected: string[]
  other?: string
}

export interface AiUserInputResult {
  requestId: string
  answers: AiUserInputAnswer[]
  cancelled?: boolean
}

export type AiChatEvent =
  | { type: 'state'; state: AiChatState }
  | { type: 'token'; token: string; thinking: boolean }
  | { type: 'thinking-over'; thinking: string }
  | {
      type: 'tool-start'
      callId: string
      name: string
      params: Record<string, unknown>
    }
  | {
      type: 'tool-end'
      callId: string
      name: string
      isSuccess: boolean
      duration: number
      error?: string
    }
  | {
      type: 'approval-required'
      callId: string
      name: string
      params: Record<string, unknown>
      description?: string
    }
  | { type: 'user-input-required'; requestId: string; title?: string }
  | {
      type: 'attachment'
      contentHash: string
      name?: string
      mimeType?: string
      /** Present for tool-produced media; attach it to this tool card. */
      callId?: string
      toolName?: string
    }
  | { type: 'usage'; usage: AiChatUsage }
  | { type: 'error'; message: string }
  | {
      type: 'complete'
      status: 'success' | 'error' | 'aborted'
      usage: AiChatUsage
    }

export interface AiChatBridge {
  open(path: string): Promise<AiChatSessionInfo>
  send(sessionId: string, text: string): Promise<void>
  abort(sessionId: string): Promise<boolean>
  approve(sessionId: string, decision: 'approve' | 'deny'): Promise<boolean>
  respondUserInput(sessionId: string, result: AiUserInputResult): Promise<boolean>
  setModel(
    sessionId: string,
    providerId: AiProviderId,
    model: string
  ): Promise<AiChatSessionInfo>
  /** Thinking is re-applied by rebuilding the idle runtime. */
  setThinking(
    sessionId: string,
    thinking: boolean | null,
    thinkingLevel: string | number | null
  ): Promise<AiChatSessionInfo>
  /** Applies a saved configure to an idle session (provider / model / thinking). */
  applyConfigure(sessionId: string, configureId: string): Promise<AiChatSessionInfo>
  close(sessionId: string): Promise<void>
  onEvent(callback: (event: AiChatEvent & { sessionId: string }) => void): () => void
}
