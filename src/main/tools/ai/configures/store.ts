import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  AI_CONFIGURE_MAX_COUNT,
  AI_CONFIGURE_SCHEMA_VERSION,
  configureSnapshot,
  sanitizeAiConfigure,
  sanitizeAiConfigureDocument,
  type AiConfigure,
  type AiConfigureDocument,
  type AiConfigureSelection,
  type AiConfigureSnapshot
} from '../../../../shared/ai-configure'

export interface AiConfigureStoreOptions {
  userDataPath: string
  /**
   * Current provider selection from the machine AI config. Used only to seed the
   * first Default configure; the chat then keeps the default up to date through
   * `rememberSelection`.
   */
  currentSelection: () => AiConfigureSelection
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * Machine-level DittoAIConfigure store.
 *
 * Like provider keys this is not workspace data: one AI identity per machine,
 * shared by every workspace. Sessions copy an `AiConfigureSnapshot`, so editing
 * or deleting a configure here never rewrites an existing conversation.
 */
export class AiConfigureStore {
  private readonly filePath: string
  private readonly options: AiConfigureStoreOptions
  private document: AiConfigureDocument

  constructor(options: AiConfigureStoreOptions) {
    const directory = join(options.userDataPath, 'ai')
    mkdirSync(directory, { recursive: true })
    this.options = options
    this.filePath = join(directory, 'configures.json')
    this.document = this.load()
  }

  list(): AiConfigure[] {
    return clone(this.document.configures)
  }

  get(id: string): AiConfigure | null {
    const configure = this.document.configures.find((entry) => entry.id === id)
    return configure ? clone(configure) : null
  }

  /** Resolves an explicit id, otherwise the default / first configure. */
  resolve(id: string | null | undefined): AiConfigure | null {
    if (id) {
      const exact = this.document.configures.find((entry) => entry.id === id)
      if (exact) return clone(exact)
    }
    const fallback =
      this.document.configures.find((entry) => entry.isDefault) ??
      this.document.configures[0] ??
      null
    return fallback ? clone(fallback) : null
  }

  defaultConfigure(): AiConfigure | null {
    return this.resolve(null)
  }

  save(input: unknown): AiConfigure {
    const existingId =
      typeof input === 'object' && input !== null
        ? String((input as { id?: unknown }).id ?? '')
        : ''
    const existing = this.document.configures.find((entry) => entry.id === existingId) ?? null
    const now = new Date().toISOString()
    const candidate = sanitizeAiConfigure({
      ...(existing ?? {}),
      ...(typeof input === 'object' && input !== null ? input : {}),
      id: existing ? existing.id : randomUUID(),
      isDefault: existing ? existing.isDefault : this.document.configures.length === 0,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    })
    if (!candidate) throw new Error('Invalid AI configure.')

    if (candidate.isDefault) {
      for (const entry of this.document.configures) entry.isDefault = false
    }
    const index = this.document.configures.findIndex((entry) => entry.id === candidate.id)
    if (index >= 0) this.document.configures[index] = candidate
    else {
      if (this.document.configures.length >= AI_CONFIGURE_MAX_COUNT) {
        throw new Error('Too many AI configures.')
      }
      this.document.configures.push(candidate)
    }
    this.ensureDefault()
    this.persist()
    return clone(candidate)
  }

  remove(id: string): void {
    if (this.document.configures.length <= 1) {
      throw new Error('At least one AI configure is required.')
    }
    const index = this.document.configures.findIndex((entry) => entry.id === id)
    if (index < 0) throw new Error('AI configure does not exist.')
    this.document.configures.splice(index, 1)
    this.ensureDefault()
    this.persist()
  }

  setDefault(id: string): AiConfigure {
    const target = this.document.configures.find((entry) => entry.id === id)
    if (!target) throw new Error('AI configure does not exist.')
    for (const entry of this.document.configures) entry.isDefault = entry.id === id
    target.updatedAt = new Date().toISOString()
    this.persist()
    return clone(target)
  }

  /**
   * Replaces the document from a trusted `ditto-config` import. Invalid entries
   * are dropped by the sanitizer and a default is guaranteed afterwards.
   */
  replace(input: unknown): AiConfigure[] {
    this.document = sanitizeAiConfigureDocument({ configures: input })
    this.ensureDefault()
    this.persist()
    return this.list()
  }

  /**
   * Remembers the provider / model / thinking choice made in the chat footer so
   * the next new session starts from the same setup. Only the default configure
   * is updated; named presets keep their own values.
   */
  rememberSelection(selection: AiConfigureSelection): void {
    const target =
      this.document.configures.find((entry) => entry.isDefault) ??
      this.document.configures[0]
    if (!target) return
    const thinking = selection.thinking === true ? true : selection.thinking === false ? false : null
    const level = thinking === true ? selection.thinkingLevel ?? null : null
    if (
      target.providerId === selection.providerId &&
      target.model === selection.model &&
      target.thinking === thinking &&
      target.thinkingLevel === level
    ) {
      return
    }
    target.providerId = selection.providerId
    target.model = selection.model || null
    target.thinking = thinking
    target.thinkingLevel = level
    target.updatedAt = new Date().toISOString()
    this.persist()
  }

  private ensureDefault(): void {
    if (this.document.configures.length === 0) {
      const selection = this.options.currentSelection()
      const now = new Date().toISOString()
      this.document.configures.push({
        id: randomUUID(),
        name: 'Default',
        systemPrompt: '',
        providerId: selection.providerId,
        model: selection.model || null,
        thinking: selection.thinking,
        thinkingLevel: selection.thinking === true ? selection.thinkingLevel : null,
        toolScope: null,
        permission: 'approval',
        isDefault: true,
        createdAt: now,
        updatedAt: now
      })
      return
    }
    const defaultIndex = this.document.configures.findIndex((entry) => entry.isDefault)
    if (defaultIndex >= 0) {
      this.document.configures.forEach((entry, index) => {
        entry.isDefault = index === defaultIndex
      })
      return
    }
    this.document.configures[0].isDefault = true
  }

  private load(): AiConfigureDocument {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as unknown
      const document = sanitizeAiConfigureDocument(parsed)
      const version =
        typeof parsed === 'object' && parsed !== null
          ? (parsed as { schemaVersion?: unknown }).schemaVersion
          : undefined
      this.document = document
      this.ensureDefault()
      if (version !== AI_CONFIGURE_SCHEMA_VERSION) this.persist()
      return this.document
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      if (!missing) {
        console.warn('[ditto] AI configures could not be read, falling back to defaults', error)
      }
      this.document = { schemaVersion: AI_CONFIGURE_SCHEMA_VERSION, configures: [] }
      this.ensureDefault()
      this.persist()
      return this.document
    }
  }

  private persist(): void {
    const serialized = `${JSON.stringify(
      { schemaVersion: AI_CONFIGURE_SCHEMA_VERSION, configures: this.document.configures },
      null,
      2
    )}\n`
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      // Windows can refuse the rename while another handle holds the target.
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}

export function snapshotOf(configure: AiConfigure): AiConfigureSnapshot {
  return configureSnapshot(configure)
}
