/**
 * Pure command-system model: binding resolution, conflict detection and
 * palette search. Kept free of Vue / DOM so the rules are unit-testable.
 */
import type {
  CommandBindingOverride,
  CommandOrigin,
  CommandReveal,
  CommandRuntime,
  CommandScope
} from '@shared/commands'
import { canonicalAccelerator, type CommandPlatform } from './accelerator'

export type CommandSource =
  | 'shell'
  | 'navigation'
  | 'appearance'
  | 'notes'
  | 'tasks'
  | 'files'
  | 'tools'
  | 'workers'
  | 'scripts'

export type CommandPaletteGroup = 'GO' | 'MODULES' | 'TOOLS' | 'THEMES' | 'APPEARANCE'

export type CommandRunSource = 'palette' | 'shortcut' | 'system'

export interface CommandRunContext {
  source: CommandRunSource
}

export interface CommandDefinition {
  id: string
  origin: CommandOrigin
  /** `main` is reserved for future script commands; builtins run in the window. */
  runtime: CommandRuntime
  title: string
  titleZh?: string
  description?: string
  source: CommandSource
  group: CommandPaletteGroup
  /** Palette meta label; a function keeps "CURRENT THEME" style hints live. */
  meta?: string | (() => string)
  icon?: string
  keywords: readonly string[]
  defaultBinding: string | null
  defaultScope: CommandScope
  scopes: readonly CommandScope[]
  reveal?: CommandReveal
  /** Opts a command into text editors even for editing-shaped keys. */
  allowInEditable?: boolean
  /** The handler is supplied by a mounted module view. */
  surface?: boolean
  when?: () => boolean
  run?: (ctx: CommandRunContext) => void | Promise<void>
}

export interface SurfaceCommandHandler {
  run: (ctx: CommandRunContext) => void | Promise<void>
  when?: () => boolean
}

export interface ResolvedBinding {
  accelerator: string | null
  scope: CommandScope
}

export const PALETTE_GROUP_ORDER: readonly CommandPaletteGroup[] = [
  'GO',
  'MODULES',
  'TOOLS',
  'THEMES',
  'APPEARANCE'
]

export function resolveBinding(
  definition: CommandDefinition,
  overrides: Readonly<Record<string, CommandBindingOverride>>
): ResolvedBinding {
  const override = overrides[definition.id]
  const accelerator =
    override && 'accelerator' in override
      ? (override.accelerator ?? null)
      : definition.defaultBinding
  const requested = override?.scope ?? definition.defaultScope
  const scope =
    definition.scopes.includes(requested) && definition.scopes.length > 0
      ? requested
      : definition.scopes[0] ?? 'app'
  return { accelerator, scope }
}

export function commandMetaLabel(definition: CommandDefinition): string {
  if (typeof definition.meta === 'function') return definition.meta()
  return definition.meta ?? ''
}

/**
 * Conflict rule: one accelerator has one owner. Surface commands from different
 * modules may share a key because only the mounted module binds a handler, so
 * `Ctrl+N` can mean "new note" in Notes and "new folder" in Files.
 */
export function findAcceleratorConflict(
  definitions: readonly CommandDefinition[],
  overrides: Readonly<Record<string, CommandBindingOverride>>,
  platform: CommandPlatform,
  candidate: CommandDefinition,
  accelerator: string
): CommandDefinition | null {
  const canonical = canonicalAccelerator(accelerator, platform)
  if (!canonical) return null
  for (const definition of definitions) {
    if (definition.id === candidate.id) continue
    const resolved = resolveBinding(definition, overrides)
    if (!resolved.accelerator) continue
    if (canonicalAccelerator(resolved.accelerator, platform) !== canonical) continue
    if (candidate.surface && definition.surface) continue
    return definition
  }
  return null
}

export function commandSearchText(definition: CommandDefinition): string {
  let meta = ''
  try {
    meta = commandMetaLabel(definition)
  } catch {
    meta = ''
  }
  return [
    definition.id,
    definition.title,
    definition.titleZh ?? '',
    definition.description ?? '',
    definition.keywords.join(' '),
    meta
  ]
    .join(' ')
    .toLowerCase()
}

export function searchCommands(
  definitions: readonly CommandDefinition[],
  query: string
): CommandDefinition[] {
  const term = query.trim().toLowerCase()
  if (!term) return [...definitions]
  return definitions.filter((definition) => commandSearchText(definition).includes(term))
}

export function isCommandAvailable(
  definition: CommandDefinition,
  handler: SurfaceCommandHandler | undefined
): boolean {
  if (definition.surface && !handler) return false
  if (definition.when && !definition.when()) return false
  if (handler?.when && !handler.when()) return false
  return true
}
