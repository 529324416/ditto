import type {
  MessageContent,
  PendingAttachment,
  ToolCall,
  ToolDefinition,
  ToolProgress,
  ToolTrust
} from 'wireclaw'

export interface DittoToolCallContext {
  call: ToolCall
  signal?: AbortSignal
  onProgress?: (progress: ToolProgress) => void
}

export interface DittoToolResult {
  content: MessageContent
  structuredContent?: object
  attachments?: readonly PendingAttachment[]
}

export type DittoToolHandler = (
  params: Record<string, unknown>,
  context: DittoToolCallContext
) => Promise<DittoToolResult> | DittoToolResult

export interface DittoToolSpec {
  definition: ToolDefinition
  handle: DittoToolHandler
}

/**
 * A domain slice of Ditto tools. The provider prefixes every tool with the
 * module id, so the model sees `ditto__notes_read`, `ditto__files_image`, etc.
 */
export interface DittoToolModule {
  id: string
  description: string
  defaultTrust?: ToolTrust
  tools: readonly DittoToolSpec[]
}
