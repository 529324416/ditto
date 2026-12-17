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

export interface AiChatPendingApproval {
  callId: string
  name: string
  params: Record<string, unknown>
  description?: string
}

/** Per-run chat options supplied by the panel; they are not persisted. */
export interface AiChatSendOptions {
  /**
   * When false, the `web_search` / `web_fetch` tools are hidden from the model
   * and direct invocations are rejected for this run.
   */
  webSearch?: boolean
}

/**
 * Full live state for one subscriber. `open` returns this so a second window can
 * attach to an already-running session without missing the current turn.
 */
export interface AiChatSnapshot {
  /** Backward-compatible alias for `info.sessionId` (QA / bridge callers). */
  sessionId: string
  info: AiChatSessionInfo
  title: string
  /** Serialized wireclaw SessionData (committed history + current run messages). */
  session: unknown
  streamingContent: string
  streamingThinking: string
  /** Tool calls already announced in the current run (replayed into mirrors). */
  toolCalls: Array<{ callId: string; name: string; params: Record<string, unknown> }>
  pendingApproval: AiChatPendingApproval | null
  /** True when this subscriber may send / stop / approve right now. */
  controller: boolean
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
  | { type: 'user'; id: string; content: string }
  | { type: 'control'; controller: boolean }
  | { type: 'approval-resolved' }
  | { type: 'session-closed' }
  | { type: 'session-updated'; info: AiChatSessionInfo }
  | { type: 'session-replaced'; snapshot: AiChatSnapshot }
  | { type: 'usage'; usage: AiChatUsage }
  | { type: 'title'; title: string }
  | { type: 'error'; message: string }
  | {
      type: 'complete'
      status: 'success' | 'error' | 'aborted'
      usage: AiChatUsage
    }

export interface AiChatBridge {
  open(path: string): Promise<AiChatSnapshot>
  /**
   * Opens an in-memory session that is never written to the Workspace session
   * tree. Used by tool windows (General Toolbar Explain) so their one-off chat
   * never shows up in the default AI session list.
   */
  openEphemeral(configureId?: string | null): Promise<AiChatSnapshot>
  send(sessionId: string, text: string, options?: AiChatSendOptions): Promise<void>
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
  /**
   * Names the session from its first completed round with the session's own
   * provider / model. Returns `''` when the session is not eligible (already
   * titled, still busy, or the provider failed).
   */
  generateTitle(sessionId: string): Promise<string>
  /** Detaches this window; force closes and notifies every host (deleted session). */
  close(sessionId: string, options?: { force?: boolean }): Promise<void>
  onEvent(callback: (event: AiChatEvent & { sessionId: string }) => void): () => void
}
