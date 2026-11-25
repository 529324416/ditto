import {
  ToolError,
  ToolErrorType,
  ToolRegistry,
  validateToolParams,
  type RegisteredTool,
  type ToolCall,
  type ToolCallResult,
  type ToolCallOptions,
  type ToolDefinition,
  type ToolProvider,
  type ToolTrust
} from 'wireclaw'
import type { DittoToolHandler, DittoToolModule, DittoToolResult } from './module'

const MODULE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,23}$/
const TOOL_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/
const MAX_BARE_TOOL_NAME = 64

interface ToolEntry {
  module: DittoToolModule
  definition: ToolDefinition
  handle: DittoToolHandler
}

export interface DittoToolProviderOptions {
  id?: string
  name?: string
  description?: string
  defaultTrust?: ToolTrust
  modules?: readonly DittoToolModule[]
}

function toolErrorResult(
  call: ToolCall,
  error: ToolError,
  duration = 0
): ToolCallResult {
  return {
    content: [{ type: 'text', text: error.message || `Tool ${call.name} failed.` }],
    status: { isSuccess: false, duration, error }
  }
}

function abortError(call: ToolCall): ToolCallResult {
  return toolErrorResult(
    call,
    new ToolError(ToolErrorType.AbortError, false, `Tool ${call.name} was aborted.`)
  )
}

function normalizeResult(result: DittoToolResult, duration: number): ToolCallResult {
  const normalized: ToolCallResult = {
    content: result.content,
    status: { isSuccess: true, duration }
  }
  if (result.structuredContent) normalized.structuredContent = result.structuredContent
  if (result.attachments?.length) normalized.attachments = result.attachments
  return normalized
}

/**
 * Aggregates Ditto tool modules into one wireclaw `ToolProvider`.
 *
 * The provider is registered next to any future MCP provider; wireclaw's
 * `ToolRegistry` prefixes every tool with the provider id. Ditto uses one
 * provider (`ditto`) and module-prefixed bare names such as `notes_read`.
 */
export class DittoToolProvider implements ToolProvider {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly defaultTrust: ToolTrust
  private modules: DittoToolModule[] = []
  private entries = new Map<string, ToolEntry>()
  private readonly listeners = new Set<() => void>()

  constructor(options: DittoToolProviderOptions = {}) {
    this.id = options.id ?? 'ditto'
    this.name = options.name ?? 'Ditto'
    this.description =
      options.description ?? 'Ditto workspace tools (notes, files, editor context).'
    this.defaultTrust = options.defaultTrust ?? 'unknown'
    for (const module of options.modules ?? []) this.addModule(module, false)
  }

  registerModule(module: DittoToolModule): void {
    this.addModule(module, true)
  }

  private addModule(module: DittoToolModule, notify: boolean): void {
    if (!MODULE_ID_PATTERN.test(module.id)) {
      throw new Error(`Invalid Ditto tool module id: ${module.id}`)
    }
    if (this.modules.some((entry) => entry.id === module.id)) {
      throw new Error(`Duplicate Ditto tool module: ${module.id}`)
    }
    const names = new Set<string>()
    for (const tool of module.tools) {
      const definition = tool.definition
      const name = definition.name
      if (!TOOL_NAME_PATTERN.test(name)) {
        throw new Error(`Invalid Ditto tool name: ${name}`)
      }
      const bare = this.bareName(module.id, name)
      if (bare.length > MAX_BARE_TOOL_NAME) {
        throw new Error(`Ditto tool name is too long: ${bare}`)
      }
      if (this.entries.has(bare) || names.has(bare)) {
        throw new Error(`Duplicate Ditto tool: ${bare}`)
      }
      names.add(bare)
      if (
        !definition.inputSchema ||
        typeof definition.inputSchema !== 'object' ||
        typeof definition.description !== 'string' ||
        !definition.description
      ) {
        throw new Error(`Ditto tool is missing a description or input schema: ${bare}`)
      }
    }

    this.modules.push(module)
    for (const tool of module.tools) {
      this.entries.set(this.bareName(module.id, tool.definition.name), {
        module,
        definition: tool.definition,
        handle: tool.handle
      })
    }
    if (notify) this.emitToolsChanged()
  }

  private bareName(moduleId: string, toolName: string): string {
    return `${moduleId}_${toolName}`
  }

  private emitToolsChanged(): void {
    for (const listener of this.listeners) {
      try {
        listener()
      } catch (error) {
        console.warn('[ditto] tool change listener failed', error)
      }
    }
  }

  onToolsChanged(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async fetchTools(signal?: AbortSignal): Promise<ToolDefinition[]> {
    if (signal?.aborted) throw new ToolError(ToolErrorType.AbortError, false, 'Tool list aborted.')
    return [...this.entries.values()].map((entry) => ({
      ...entry.definition,
      name: this.bareName(entry.module.id, entry.definition.name)
    }))
  }

  async call(call: ToolCall, options?: ToolCallOptions): Promise<ToolCallResult> {
    if (options?.signal?.aborted) return abortError(call)
    const entry = this.entries.get(call.name)
    if (!entry) {
      return toolErrorResult(
        call,
        new ToolError(ToolErrorType.NotFound, false, `Unknown Ditto tool: ${call.name}`)
      )
    }

    const params = call.params ?? {}
    const issues = validateToolParams(entry.definition.inputSchema, params)
    if (issues.length > 0) {
      return toolErrorResult(
        call,
        new ToolError(
          ToolErrorType.InvalidParams,
          false,
          `${call.name}: ${issues.slice(0, 4).join('; ')}`
        )
      )
    }

    const startedAt = Date.now()
    try {
      const result = await entry.handle(params, {
        call,
        ...(options?.signal ? { signal: options.signal } : {}),
        ...(options?.onProgress ? { onProgress: options.onProgress } : {})
      })
      return normalizeResult(result, Date.now() - startedAt)
    } catch (error) {
      if (options?.signal?.aborted) return abortError(call)
      if (error instanceof ToolError) {
        return toolErrorResult(call, error, Date.now() - startedAt)
      }
      if (error instanceof Error && error.name === 'AbortError') {
        return toolErrorResult(
          call,
          new ToolError(ToolErrorType.AbortError, false, error.message),
          Date.now() - startedAt
        )
      }
      const message = error instanceof Error ? error.message : String(error)
      return toolErrorResult(
        call,
        new ToolError(ToolErrorType.ProviderError, false, message),
        Date.now() - startedAt
      )
    }
  }
}

export interface DittoToolRegistryOptions extends DittoToolProviderOptions {
  onProviderError?: (providerId: string, error: unknown) => void
}

export interface DittoToolRegistry {
  provider: DittoToolProvider
  registry: ToolRegistry
}

/** Creates the Ditto tool provider and registers it in a wireclaw registry. */
export function createDittoToolRegistry(
  options: DittoToolRegistryOptions = {}
): DittoToolRegistry {
  const provider = new DittoToolProvider(options)
  const registry = new ToolRegistry({
    ...(options.onProviderError ? { onProviderError: options.onProviderError } : {})
  })
  registry.registerProvider(provider)
  return { provider, registry }
}

export type { RegisteredTool }
