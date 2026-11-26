import { computed, ref } from 'vue'
import type {
  CommandBindingOverride,
  CommandGlobalSyncResult,
  CommandScope,
  CommandSystemEntry
} from '@shared/commands'
import { commandMetaLabel, findAcceleratorConflict, resolveBinding } from './model'
import type {
  CommandDefinition,
  CommandRunContext,
  CommandRunSource,
  SurfaceCommandHandler
} from './model'
import {
  acceleratorMatches,
  captureAcceleratorFromEvent,
  formatAccelerator,
  isEditingBinding,
  type CommandPlatform,
  type CommandKeyboardEvent
} from './accelerator'
import { isEditableTarget } from '@renderer/tools/undo'
import { notify } from '@renderer/stores/notices'

export interface CommandProvider {
  id: string
  list(): CommandDefinition[]
}

const definitions = ref<CommandDefinition[]>([])
const overrides = ref<Record<string, CommandBindingOverride>>({})
const surfaceHandlers = ref(new Map<string, SurfaceCommandHandler>())
const globalFailures = ref<CommandGlobalSyncResult['failed']>([])
const globalSkipped = ref(false)
const globalRegistered = ref<string[]>([])
const platform = ref<CommandPlatform>('win32')

const providers = new Map<string, CommandProvider>()
const surfaceOwners = new Map<string, Set<string>>()
let hydrated = false
let captureActive = false
let invokeCleanup: (() => void) | null = null

function rebuildDefinitions(): void {
  definitions.value = [...providers.values()].flatMap((provider) => provider.list())
}

export function setCommandPlatform(value: CommandPlatform): void {
  platform.value = value
}

export function getCommandPlatform(): CommandPlatform {
  return platform.value
}

export function registerCommandProvider(provider: CommandProvider): void {
  providers.set(provider.id, provider)
  rebuildDefinitions()
}

export function unregisterCommandProvider(id: string): void {
  providers.delete(id)
  rebuildDefinitions()
}

export function bindSurfaceCommands(
  owner: string,
  handlers: Record<string, SurfaceCommandHandler>
): void {
  const previous = surfaceOwners.get(owner)
  if (previous) {
    for (const id of previous) surfaceHandlers.value.delete(id)
  }
  const next = new Set<string>()
  const map = new Map(surfaceHandlers.value)
  for (const [id, handler] of Object.entries(handlers)) {
    map.set(id, handler)
    next.add(id)
  }
  surfaceHandlers.value = map
  surfaceOwners.set(owner, next)
}

export function unbindSurfaceCommands(owner: string): void {
  const owned = surfaceOwners.get(owner)
  if (!owned) return
  const map = new Map(surfaceHandlers.value)
  for (const id of owned) map.delete(id)
  surfaceHandlers.value = map
  surfaceOwners.delete(owner)
}

export function isCommandAvailableIn(
  definition: CommandDefinition,
  handlers: ReadonlyMap<string, SurfaceCommandHandler>
): boolean {
  const handler = handlers.get(definition.id)
  if (definition.surface && !handler) return false
  try {
    if (definition.when && definition.when() === false) return false
    if (handler?.when && handler.when() === false) return false
  } catch {
    return false
  }
  return true
}

export const allCommands = computed(() => definitions.value)

export const availableCommands = computed(() =>
  definitions.value.filter((definition) =>
    isCommandAvailableIn(definition, surfaceHandlers.value)
  )
)

export const commandOverrides = computed(() => overrides.value)

export const commandGlobalFailures = computed(() => globalFailures.value)

export const commandGlobalSkipped = computed(() => globalSkipped.value)

export const commandGlobalRegistered = computed(() => globalRegistered.value)

export function getCommandDefinition(id: string): CommandDefinition | undefined {
  return definitions.value.find((definition) => definition.id === id)
}

export function resolveCommandBinding(definition: CommandDefinition): {
  accelerator: string | null
  scope: CommandScope
} {
  return resolveBinding(definition, overrides.value)
}

export function commandBindingLabel(definition: CommandDefinition): string {
  const { accelerator } = resolveCommandBinding(definition)
  return accelerator ? formatAccelerator(accelerator, platform.value) : ''
}

export function commandMetaText(definition: CommandDefinition): string {
  try {
    return commandMetaLabel(definition)
  } catch {
    return ''
  }
}

export function findConflict(
  definition: CommandDefinition,
  accelerator: string
): CommandDefinition | null {
  return findAcceleratorConflict(
    definitions.value,
    overrides.value,
    platform.value,
    definition,
    accelerator
  )
}

export function normalizeRecordedAccelerator(
  event: CommandKeyboardEvent
): string | null {
  return captureAcceleratorFromEvent(event, platform.value)
}

/**
 * IPC uses structured clone, which rejects Vue's reactive Proxy. Overrides are
 * shallow records of primitives, so an explicit plain copy keeps the persisted
 * document cloneable (and no longer throws "An object could not be cloned").
 */
function plainOverrides(): Record<string, CommandBindingOverride> {
  const snapshot: Record<string, CommandBindingOverride> = {}
  for (const [id, binding] of Object.entries(overrides.value)) {
    snapshot[id] = { ...binding }
  }
  return snapshot
}

async function persistOverrides(): Promise<void> {
  try {
    const bridge = window.ditto
    if (!bridge?.commands) return
    const document = await bridge.commands.update(plainOverrides())
    overrides.value = document.bindings
  } catch (error) {
    notify({
      level: 'error',
      title: 'COMMAND CONFIG',
      message: error instanceof Error ? error.message : 'Could not save the keybinding.',
      source: 'COMMANDS'
    })
  }
}

function globalEntries(): CommandSystemEntry[] {
  const entries: CommandSystemEntry[] = []
  for (const definition of definitions.value) {
    const resolved = resolveCommandBinding(definition)
    if (resolved.scope !== 'system' || !resolved.accelerator) continue
    entries.push({
      id: definition.id,
      accelerator: resolved.accelerator,
      runtime: definition.runtime,
      reveal: definition.reveal ?? 'focus'
    })
  }
  return entries
}

export async function syncGlobalCommands(): Promise<CommandGlobalSyncResult | null> {
  const bridge = window.ditto
  if (!bridge?.commands) return null
  try {
    const result = await bridge.commands.syncGlobal(globalEntries())
    globalFailures.value = result.failed
    globalSkipped.value = result.skipped
    globalRegistered.value = result.registered
    return result
  } catch (error) {
    notify({
      level: 'error',
      title: 'GLOBAL SHORTCUTS',
      message: error instanceof Error ? error.message : 'Global shortcuts could not sync.',
      source: 'COMMANDS'
    })
    return null
  }
}

export async function setCommandBinding(
  id: string,
  accelerator: string | null
): Promise<CommandDefinition | null> {
  const definition = getCommandDefinition(id)
  if (!definition) return null
  if (accelerator) {
    const conflict = findConflict(definition, accelerator)
    if (conflict) return conflict
  }
  overrides.value = {
    ...overrides.value,
    [id]: { ...overrides.value[id], accelerator }
  }
  await persistOverrides()
  await syncGlobalCommands()
  return null
}

export async function setCommandScope(
  id: string,
  scope: CommandScope
): Promise<boolean> {
  const definition = getCommandDefinition(id)
  if (!definition || !definition.scopes.includes(scope)) return false
  overrides.value = {
    ...overrides.value,
    [id]: { ...overrides.value[id], scope }
  }
  await persistOverrides()
  await syncGlobalCommands()
  return true
}

export async function resetCommandBinding(id: string): Promise<void> {
  const next = { ...overrides.value }
  delete next[id]
  overrides.value = next
  await persistOverrides()
  await syncGlobalCommands()
}

export function isCommandCapturing(): boolean {
  return captureActive
}

export function setCommandCapturing(value: boolean): void {
  captureActive = value
}

/**
 * One window-level keydown dispatcher for `scope: 'app'` bindings. Editors keep
 * their own keys unless a command opts in (`allowInEditable`) or the binding is
 * a non-editing shortcut such as `Ctrl+S` / `F2`.
 */
export function handleCommandKeydown(event: KeyboardEvent): void {
  if (captureActive || event.defaultPrevented || event.isComposing || event.repeat) return
  const editable = isEditableTarget(event.target)
  const matches: CommandDefinition[] = []

  for (const definition of definitions.value) {
    const resolved = resolveCommandBinding(definition)
    if (resolved.scope !== 'app' || !resolved.accelerator) continue
    if (!isCommandAvailableIn(definition, surfaceHandlers.value)) continue
    if (!acceleratorMatches(resolved.accelerator, event, platform.value)) continue
    if (
      editable &&
      definition.allowInEditable !== true &&
      isEditingBinding(resolved.accelerator, platform.value)
    ) {
      continue
    }
    matches.push(definition)
  }

  const match = matches[0]
  if (!match) return
  event.preventDefault()
  event.stopPropagation()
  void runCommand(match.id, 'shortcut')
}

export async function runCommand(id: string, source: CommandRunSource): Promise<boolean> {
  const definition = getCommandDefinition(id)
  if (!definition) return false
  if (!isCommandAvailableIn(definition, surfaceHandlers.value)) return false
  if (definition.runtime === 'main') {
    const ok = (await window.ditto?.commands?.runMain(id)) ?? false
    if (!ok) {
      notify({
        level: 'error',
        title: 'COMMAND UNAVAILABLE',
        message: definition.title,
        source: 'COMMANDS'
      })
    }
    return ok
  }
  const handler = surfaceHandlers.value.get(id)
  const run = handler?.run ?? definition.run
  if (!run) {
    notify({
      level: 'error',
      title: 'COMMAND UNAVAILABLE',
      message: definition.title,
      source: 'COMMANDS'
    })
    return false
  }
  const context: CommandRunContext = { source }
  try {
    await run(context)
    return true
  } catch (error) {
    notify({
      level: 'error',
      title: 'COMMAND FAILED',
      message: error instanceof Error ? error.message : definition.title,
      source: 'COMMANDS'
    })
    return false
  }
}

/**
 * Loads persisted bindings, installs the dispatcher and wires global invokes.
 * The composition root registers providers first; this function is idempotent.
 */
export async function hydrateCommandSystem(): Promise<void> {
  if (hydrated) return
  hydrated = true

  try {
    const document = await window.ditto?.commands?.get()
    if (document) overrides.value = document.bindings
  } catch {
    overrides.value = {}
  }

  window.addEventListener('keydown', handleCommandKeydown)
  invokeCleanup?.()
  invokeCleanup =
    window.ditto?.commands?.onInvoke((id) => {
      void runCommand(id, 'system')
    }) ?? null

  await syncGlobalCommands()
}

export function disposeCommandSystem(): void {
  window.removeEventListener('keydown', handleCommandKeydown)
  invokeCleanup?.()
  invokeCleanup = null
  hydrated = false
}
