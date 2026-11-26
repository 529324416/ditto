import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { globalShortcut } from 'electron'
import {
  emptyCommandConfig,
  sanitizeCommandConfigDocument,
  type CommandConfigDocument,
  type CommandGlobalSyncResult,
  type CommandSystemEntry
} from '../../shared/commands'

export interface CommandServiceOptions {
  userDataPath: string
  /** QA / development opt-out: keep the machine's global keys untouched. */
  disabled: boolean
  /** System-level reveal shortcut; returns whether the window ended up shown. */
  toggleWindow: () => boolean
  invokeRenderer: (commandId: string) => void
}

/**
 * Machine-level command configuration and the OS global-shortcut adapter.
 *
 * The renderer owns the command catalog and conflict rules; main only stores
 * binding overrides plus the resolved global table and registers it with
 * Electron. `<userData>/commands.json` is deliberately outside the Workspace:
 * keyboard bindings are a per-machine preference.
 */
export class CommandService {
  private readonly filePath: string
  private config: CommandConfigDocument = emptyCommandConfig()
  private readonly registeredAccelerators = new Set<string>()
  private readonly mainHandlers = new Map<string, () => void | Promise<void>>()
  private readonly mainFallbacks = new Map<string, (commandId: string) => void | Promise<void>>()

  constructor(private readonly options: CommandServiceOptions) {
    this.filePath = join(options.userDataPath, 'commands.json')
  }

  load(): CommandConfigDocument {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      this.config = sanitizeCommandConfigDocument(JSON.parse(raw))
    } catch {
      this.config = emptyCommandConfig()
      this.persist()
    }
    return this.config
  }

  getConfig(): CommandConfigDocument {
    return this.config
  }

  updateBindings(value: unknown): CommandConfigDocument {
    const next = sanitizeCommandConfigDocument({
      bindings: value,
      system: this.config.system
    })
    this.config = next
    this.persist()
    return this.config
  }

  /** Persists the resolved table and (re)registers every system accelerator. */
  syncGlobal(value: unknown): CommandGlobalSyncResult {
    const next = sanitizeCommandConfigDocument({
      bindings: this.config.bindings,
      system: value
    })
    this.config = next
    this.persist()
    return this.registerGlobal()
  }

  /** Registers the shortcut table saved by the previous session at startup. */
  restoreGlobal(): CommandGlobalSyncResult {
    return this.registerGlobal()
  }

  /**
   * A `runtime: 'main'` command executes here (panel windows today, script
   * commands later) without revealing the main window. Registration happens at
   * boot from the owning tool; unknown ids are simply ignored.
   */
  registerMainHandler(id: string, handler: () => void | Promise<void>): void {
    this.mainHandlers.set(id, handler)
  }

  /**
   * Script commands are dynamic: their ids come from the Workspace document, so
   * main registers one prefix handler instead of guessing ids at boot. The
   * handler re-reads the script and re-checks trust before spawning.
   */
  registerMainFallback(
    prefix: string,
    handler: (commandId: string) => void | Promise<void>
  ): void {
    if (!prefix) return
    this.mainFallbacks.set(prefix, handler)
  }

  async runMain(id: string): Promise<boolean> {
    const handler = this.mainHandlers.get(id)
    if (handler) {
      try {
        await handler()
        return true
      } catch (error) {
        console.warn(`[ditto] main command failed: ${id}`, error)
        return false
      }
    }
    for (const [prefix, fallback] of this.mainFallbacks) {
      if (!id.startsWith(prefix)) continue
      try {
        await fallback(id)
        return true
      } catch (error) {
        console.warn(`[ditto] main command failed: ${id}`, error)
        return false
      }
    }
    return false
  }

  dispose(): void {
    this.unregisterGlobal()
    this.mainHandlers.clear()
    this.mainFallbacks.clear()
  }

  private persist(): void {
    try {
      mkdirSync(this.options.userDataPath, { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.config, null, 2), 'utf8')
    } catch (error) {
      console.warn('[ditto] command configuration could not be written', error)
    }
  }

  private unregisterGlobal(): void {
    for (const accelerator of this.registeredAccelerators) {
      try {
        globalShortcut.unregister(accelerator)
      } catch {
        // A shortcut that was never registered is already absent.
      }
    }
    this.registeredAccelerators.clear()
  }

  private registerGlobal(): CommandGlobalSyncResult {
    this.unregisterGlobal()
    if (this.options.disabled) {
      return { skipped: true, registered: [], failed: [] }
    }

    const registered: string[] = []
    const failed: { id: string; accelerator: string }[] = []
    for (const entry of this.config.system) {
      let ok = false
      try {
        ok = globalShortcut.register(entry.accelerator, () => this.trigger(entry))
      } catch {
        ok = false
      }
      if (ok) {
        this.registeredAccelerators.add(entry.accelerator)
        registered.push(entry.id)
      } else {
        failed.push({ id: entry.id, accelerator: entry.accelerator })
      }
    }
    return { skipped: false, registered, failed }
  }

  private trigger(entry: CommandSystemEntry): void {
    if (entry.runtime === 'main') {
      void this.runMain(entry.id)
      return
    }
    if (entry.reveal === 'focus') {
      const visible = this.options.toggleWindow()
      if (!visible) return
      // The window may have been hidden; let it become visible / focused before
      // the renderer runs a command that expects a live surface.
      setTimeout(() => this.options.invokeRenderer(entry.id), 60)
      return
    }
    this.options.invokeRenderer(entry.id)
  }
}
