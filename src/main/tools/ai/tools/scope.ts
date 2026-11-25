import {
  ToolError,
  ToolErrorType,
  type RegisteredTool,
  type ToolCall,
  type ToolCallResult,
  type ToolInvokeOptions,
  type ToolRegistry
} from 'wireclaw'
import {
  isAiToolAllowed,
  type AiToolScope
} from '../../../../shared/ai-tools'

/**
 * Restricts a wireclaw `ToolRegistry` to one Configure's tool scope.
 *
 * `Session.run({ tools })` only needs `listTools` + `invoke`, so this wrapper
 * hides disallowed tools from the model and rejects direct invocations.
 */
export class ScopedToolSource implements Pick<ToolRegistry, 'listTools' | 'invoke'> {
  private readonly registry: ToolRegistry
  private readonly scope: AiToolScope | null

  constructor(registry: ToolRegistry, scope?: AiToolScope | null) {
    this.registry = registry
    this.scope = scope ?? null
  }

  async listTools(signal?: AbortSignal): Promise<RegisteredTool[]> {
    const tools = await this.registry.listTools(signal)
    return tools.filter((tool) => isAiToolAllowed(tool.name, this.scope))
  }

  async invoke(call: ToolCall, options?: ToolInvokeOptions): Promise<ToolCallResult> {
    if (!isAiToolAllowed(call.name, this.scope)) {
      const error = new ToolError(
        ToolErrorType.Denied,
        false,
        `Tool ${call.name} is not allowed by the active AI Configure.`
      )
      return {
        content: [{ type: 'text', text: error.message }],
        status: { isSuccess: false, duration: 0, error }
      }
    }
    return await this.registry.invoke(call, options)
  }
}
