import type { ToolRegistry } from 'wireclaw'
import type { AiToolScope } from '../../../../shared/ai-tools'
import {
  createDittoToolRegistry,
  type DittoToolProvider,
  type DittoToolRegistryOptions
} from './provider'
import type { DittoToolModule } from './module'
import { ScopedToolSource } from './scope'

/**
 * Composition root for Ditto's local tools.
 *
 * The Session runtime owns one instance: it registers the domain modules
 * (`context`, `notes`, `files`, `tasks`) and passes `scopedSource()` to
 * `Session.run({ tools })`. No MCP server is involved for in-app use.
 */
export class DittoAiToolService {
  readonly provider: DittoToolProvider
  readonly registry: ToolRegistry

  constructor(options: DittoToolRegistryOptions = {}) {
    const created = createDittoToolRegistry(options)
    this.provider = created.provider
    this.registry = created.registry
  }

  registerModule(module: DittoToolModule): void {
    this.provider.registerModule(module)
  }

  scopedSource(scope?: AiToolScope | null): ScopedToolSource {
    return new ScopedToolSource(this.registry, scope)
  }

  async close(): Promise<void> {
    await this.registry.closeAll()
  }
}
