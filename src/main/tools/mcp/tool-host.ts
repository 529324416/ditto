import { randomUUID } from 'node:crypto'
import type { ToolCallResult, ToolDefinition } from 'wireclaw'
import { DittoAiToolService } from '../ai/tools/service'
import { createNotesToolModule } from '../ai/tools/modules/notes'
import { createWebToolModule } from '../ai/tools/modules/web'
import type { AiContextBroker } from '../ai/context/broker'
import type { AiNotesEditBroker } from '../ai/context/edit-broker'
import type { FilesStore } from '../files-store'
import type { NotesStore } from '../notes-store'
import type { WebSearchService } from '../web-search/service'

export interface McpToolHostOptions {
  userDataPath: string
  getWorkspaceId: () => string | null
  notes: NotesStore
  files: FilesStore
  context: AiContextBroker
  edit: AiNotesEditBroker
  webSearch: WebSearchService
}

/**
 * Workspace-level tool registry for MCP clients.
 *
 * The local AI runtime creates a tool service per Session because Notes diff
 * caches are session-scoped. MCP clients are not Ditto sessions, so this host
 * keeps one service for the current workspace and rebuilds it after a workspace
 * switch. Only tools annotated `readOnlyHint` are exposed in this build.
 */
export class McpToolHost {
  private service: DittoAiToolService | null = null
  private workspaceId: string | null = null

  constructor(private readonly options: McpToolHostOptions) {}

  async listTools(): Promise<ToolDefinition[]> {
    const tools = await this.ensure().provider.fetchTools()
    return tools.filter((tool) => tool.annotations?.readOnlyHint === true)
  }

  async callTool(
    name: string,
    params: Record<string, unknown>
  ): Promise<ToolCallResult> {
    const service = this.ensure()
    const exposed = await service.provider.fetchTools()
    const allowed = exposed.some(
      (tool) => tool.name === name && tool.annotations?.readOnlyHint === true
    )
    if (!allowed) {
      return {
        content: [{ type: 'text', text: `MCP tool is not exposed: ${name}` }],
        status: { isSuccess: false, duration: 0 }
      }
    }
    return service.provider.call({ id: randomUUID(), name, params })
  }

  dispose(): void {
    const service = this.service
    this.service = null
    this.workspaceId = null
    if (service) void service.close()
  }

  private ensure(): DittoAiToolService {
    const workspaceId = this.options.getWorkspaceId()
    if (!workspaceId) throw new Error('No workspace is open in Ditto.')
    if (this.service && this.workspaceId === workspaceId) return this.service

    this.dispose()
    const service = new DittoAiToolService()
    service.registerModule(
      createNotesToolModule({
        sessionId: 'mcp',
        workspaceId,
        userDataPath: this.options.userDataPath,
        notes: this.options.notes,
        files: this.options.files,
        context: {
          listOpenNotes: () => this.options.context.listOpenNotes(),
          findActive: (path) => {
            const target = this.options.context.findActive(path)
            return target ? { context: { draft: target.context.draft } } : null
          }
        },
        edit: {
          apply: async () => ({
            requestId: 'mcp',
            ok: false,
            error: 'MCP tools are read-only; notes_replace is not exposed.'
          }),
          applyCanvas: async () => ({
            requestId: 'mcp',
            ok: false,
            error: 'MCP tools are read-only; Canvas edit tools are not exposed.'
          }),
          applyTimeline: async () => ({
            requestId: 'mcp',
            ok: false,
            error: 'MCP tools are read-only; Timeline add tools are not exposed.'
          })
        }
      })
    )
    service.registerModule(createWebToolModule({ search: this.options.webSearch }))
    this.service = service
    this.workspaceId = workspaceId
    return service
  }
}
