/**
 * Command system contract shared by the renderer, preload and main process.
 *
 * The catalog itself stays in code: modules declare builtin commands, and a
 * future Scripts module will provide user commands through the same registry.
 * Only the user's binding overrides and the resolved global-shortcut table are
 * persisted, in `<userData>/commands.json` (machine-level, never Workspace data).
 */
export const COMMAND_CONFIG_SCHEMA_VERSION = 1

export const COMMAND_SCOPES = ['app', 'system'] as const
export type CommandScope = (typeof COMMAND_SCOPES)[number]

/** `renderer` runs in the window; `main` runs without one (future scripts). */
export type CommandRuntime = 'renderer' | 'main'

export type CommandOrigin = 'builtin' | 'user'

/** Whether a global trigger should reveal the window before it runs. */
export type CommandReveal = 'focus' | 'silent'

export interface CommandBindingOverride {
  accelerator?: string | null
  scope?: CommandScope
}

/** One accelerator the main process registers with `globalShortcut`. */
export interface CommandSystemEntry {
  id: string
  accelerator: string
  runtime: CommandRuntime
  reveal: CommandReveal
}

export interface CommandGlobalSyncResult {
  /** True when global shortcuts are disabled (QA / dev opt-out). */
  skipped: boolean
  registered: string[]
  failed: { id: string; accelerator: string }[]
}

export interface CommandConfigDocument {
  schemaVersion: number
  /** Sparse overrides keyed by command id; absent means "use the code default". */
  bindings: Record<string, CommandBindingOverride>
  /** Mirrors the resolved global shortcuts so main can register them at boot. */
  system: CommandSystemEntry[]
}

export const COMMAND_CONFIG_MAX_BINDINGS = 400
export const COMMAND_CONFIG_MAX_SYSTEM = 256
export const COMMAND_ID_MAX_LENGTH = 120
export const COMMAND_ACCELERATOR_MAX_LENGTH = 80

const COMMAND_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

export function isCommandId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= COMMAND_ID_MAX_LENGTH &&
    COMMAND_ID_PATTERN.test(value)
  )
}

export function isCommandScope(value: unknown): value is CommandScope {
  return value === 'app' || value === 'system'
}

export function isCommandRuntime(value: unknown): value is CommandRuntime {
  return value === 'renderer' || value === 'main'
}

export function isCommandReveal(value: unknown): value is CommandReveal {
  return value === 'focus' || value === 'silent'
}

/**
 * Loose accelerator validation. The canonical form is an Electron accelerator
 * string (`CommandOrControl+Shift+L`); the renderer owns parsing and matching,
 * while this guard only rejects structurally unusable values.
 */
export function isCommandAccelerator(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > COMMAND_ACCELERATOR_MAX_LENGTH ||
    CONTROL_CHARACTERS.test(value)
  ) {
    return false
  }
  const parts = value.split('+')
  return parts.every((part) => part.trim().length > 0)
}

export function emptyCommandConfig(): CommandConfigDocument {
  return { schemaVersion: COMMAND_CONFIG_SCHEMA_VERSION, bindings: {}, system: [] }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/**
 * Never throws: an unreadable / hand-edited file degrades to the entries that
 * can still be understood. Unknown ids are preserved so a command that is
 * temporarily unavailable is not silently unbound.
 */
export function sanitizeCommandConfigDocument(value: unknown): CommandConfigDocument {
  const raw = asRecord(value)
  const bindings: Record<string, CommandBindingOverride> = {}
  let count = 0

  for (const [id, entry] of Object.entries(asRecord(raw.bindings))) {
    if (count >= COMMAND_CONFIG_MAX_BINDINGS) break
    if (!isCommandId(id)) continue
    const record = asRecord(entry)
    const override: CommandBindingOverride = {}
    if (record.accelerator === null) {
      override.accelerator = null
    } else if (isCommandAccelerator(record.accelerator)) {
      override.accelerator = record.accelerator.trim()
    }
    if (isCommandScope(record.scope)) override.scope = record.scope
    if (Object.keys(override).length === 0) continue
    bindings[id] = override
    count += 1
  }

  const system: CommandSystemEntry[] = []
  const seenAccelerators = new Set<string>()
  const seenIds = new Set<string>()
  for (const entry of Array.isArray(raw.system) ? raw.system : []) {
    if (system.length >= COMMAND_CONFIG_MAX_SYSTEM) break
    const record = asRecord(entry)
    if (!isCommandId(record.id)) continue
    if (!isCommandAccelerator(record.accelerator)) continue
    if (!isCommandRuntime(record.runtime)) continue
    if (!isCommandReveal(record.reveal)) continue
    const accelerator = record.accelerator.trim()
    const key = accelerator.toLowerCase()
    if (seenAccelerators.has(key) || seenIds.has(record.id)) continue
    seenAccelerators.add(key)
    seenIds.add(record.id)
    system.push({
      id: record.id,
      accelerator,
      runtime: record.runtime,
      reveal: record.reveal
    })
  }

  return {
    schemaVersion: COMMAND_CONFIG_SCHEMA_VERSION,
    bindings,
    system
  }
}
