import { isAiProviderId, type AiProviderId } from './ai'
import type { AiToolScope } from './ai-tools'

/**
 * DittoAIConfigure: the saved AI personality a Session starts from.
 *
 * A configure owns the provider / model choice, the system prompt, the tool
 * scope, the permission level and the thinking options. It is machine-level
 * configuration (`<userData>/ai/configures.json`), like provider keys, and never
 * travels inside a `.ditto` workspace export. Sessions keep a snapshot so editing
 * or deleting a configure never rewrites an existing conversation.
 */
export const AI_CONFIGURE_SCHEMA_VERSION = 1
export const AI_CONFIGURE_MAX_COUNT = 50
export const AI_CONFIGURE_NAME_MAX = 60
export const AI_CONFIGURE_PROMPT_MAX = 8000
export const AI_CONFIGURE_MODEL_MAX = 200
export const AI_CONFIGURE_LEVEL_MAX = 40
export const AI_CONFIGURE_TOOL_PATTERN_MAX = 120
export const AI_CONFIGURE_TOOL_SCOPE_MAX = 64
export const AI_CONFIGURE_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

export const AI_CONFIGURE_PERMISSIONS = ['readonly', 'approval', 'full'] as const
export type AiConfigurePermission = (typeof AI_CONFIGURE_PERMISSIONS)[number]

export interface AiConfigure {
  id: string
  name: string
  systemPrompt: string
  /** Null follows the active provider from the provider config. */
  providerId: AiProviderId | null
  model: string | null
  /** Null omits the wireclaw parameter and keeps the provider default. */
  thinking: boolean | null
  /** Only meaningful when `thinking` is true. */
  thinkingLevel: string | number | null
  toolScope: AiToolScope | null
  permission: AiConfigurePermission
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export interface AiConfigureSnapshot {
  name: string
  systemPrompt: string
  providerId: AiProviderId | null
  model: string | null
  thinking: boolean | null
  thinkingLevel: string | number | null
  toolScope: AiToolScope | null
  permission: AiConfigurePermission
}

export interface AiConfigureDocument {
  schemaVersion: number
  configures: AiConfigure[]
}

export interface AiConfigureSelection {
  providerId: AiProviderId
  model: string
  thinking: boolean | null
  thinkingLevel: string | number | null
}

export interface AiConfigureBridge {
  list(): Promise<AiConfigure[]>
  save(input: Partial<AiConfigure> & { id?: string }): Promise<AiConfigure>
  remove(id: string): Promise<void>
  setDefault(id: string): Promise<AiConfigure>
  /** Replaces the whole document (used by `ditto-config` import). */
  replace(input: AiConfigure[]): Promise<AiConfigure[]>
}

export function isAiConfigurePermission(value: unknown): value is AiConfigurePermission {
  return typeof value === 'string' && (AI_CONFIGURE_PERMISSIONS as readonly string[]).includes(value)
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

function cleanString(input: unknown, maxLength: number): string {
  return typeof input === 'string' ? input.trim().slice(0, maxLength) : ''
}

function cleanDate(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const parsed = Date.parse(input)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

function cleanPatterns(input: unknown): string[] | undefined {
  if (!Array.isArray(input)) return undefined
  const patterns: string[] = []
  for (const entry of input.slice(0, AI_CONFIGURE_TOOL_SCOPE_MAX)) {
    const pattern = cleanString(entry, AI_CONFIGURE_TOOL_PATTERN_MAX)
    if (!pattern) continue
    if (!patterns.includes(pattern)) patterns.push(pattern)
  }
  return patterns
}

/** Keeps `undefined` (no restriction) apart from `[]` (nothing allowed). */
export function sanitizeAiToolScope(input: unknown): AiToolScope | null {
  const raw = asRecord(input)
  const providers = cleanPatterns(raw.providers)
  const tools = cleanPatterns(raw.tools)
  const deny = cleanPatterns(raw.deny)
  if (providers === undefined && tools === undefined && deny === undefined) return null
  const scope: AiToolScope = {}
  if (providers !== undefined) scope.providers = providers
  if (tools !== undefined) scope.tools = tools
  if (deny !== undefined) scope.deny = deny
  return scope
}

export function sanitizeThinkingLevel(input: unknown): string | number | null {
  if (typeof input === 'number' && Number.isFinite(input)) return input
  if (typeof input === 'string' && input.trim()) {
    return input.trim().slice(0, AI_CONFIGURE_LEVEL_MAX)
  }
  return null
}

export function sanitizeAiConfigure(input: unknown): AiConfigure | null {
  const raw = asRecord(input)
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!AI_CONFIGURE_ID_PATTERN.test(id)) return null
  const createdAt = cleanDate(raw.createdAt) ?? new Date().toISOString()
  const updatedAt = cleanDate(raw.updatedAt) ?? createdAt
  return {
    id,
    name: cleanString(raw.name, AI_CONFIGURE_NAME_MAX) || 'Configure',
    systemPrompt: cleanString(raw.systemPrompt, AI_CONFIGURE_PROMPT_MAX),
    providerId: isAiProviderId(raw.providerId) ? raw.providerId : null,
    model: cleanString(raw.model, AI_CONFIGURE_MODEL_MAX) || null,
    thinking: typeof raw.thinking === 'boolean' ? raw.thinking : null,
    thinkingLevel:
      raw.thinking === true ? sanitizeThinkingLevel(raw.thinkingLevel) : null,
    toolScope: sanitizeAiToolScope(raw.toolScope),
    permission: isAiConfigurePermission(raw.permission) ? raw.permission : 'approval',
    isDefault: raw.isDefault === true,
    createdAt,
    updatedAt
  }
}

/** Document sanitizer; guarantees at most one default but never seeds one. */
export function sanitizeAiConfigureDocument(input: unknown): AiConfigureDocument {
  const raw = asRecord(input)
  const configures: AiConfigure[] = []
  const seen = new Set<string>()
  if (Array.isArray(raw.configures)) {
    for (const entry of raw.configures.slice(0, AI_CONFIGURE_MAX_COUNT)) {
      const configure = sanitizeAiConfigure(entry)
      if (!configure || seen.has(configure.id)) continue
      seen.add(configure.id)
      configures.push(configure)
    }
  }
  let defaultSeen = false
  for (const configure of configures) {
    if (!configure.isDefault) continue
    if (defaultSeen) configure.isDefault = false
    else defaultSeen = true
  }
  return { schemaVersion: AI_CONFIGURE_SCHEMA_VERSION, configures }
}

export function configureSnapshot(configure: AiConfigure): AiConfigureSnapshot {
  return {
    name: configure.name,
    systemPrompt: configure.systemPrompt,
    providerId: configure.providerId,
    model: configure.model,
    thinking: configure.thinking,
    thinkingLevel: configure.thinking === true ? configure.thinkingLevel : null,
    toolScope: configure.toolScope,
    permission: configure.permission
  }
}

export function sanitizeAiConfigureSnapshot(input: unknown): AiConfigureSnapshot | null {
  if (typeof input !== 'object' || input === null) return null
  const raw = asRecord(input)
  return {
    name: cleanString(raw.name, AI_CONFIGURE_NAME_MAX) || 'Configure',
    systemPrompt: cleanString(raw.systemPrompt, AI_CONFIGURE_PROMPT_MAX),
    providerId: isAiProviderId(raw.providerId) ? raw.providerId : null,
    model: cleanString(raw.model, AI_CONFIGURE_MODEL_MAX) || null,
    thinking: typeof raw.thinking === 'boolean' ? raw.thinking : null,
    thinkingLevel:
      raw.thinking === true ? sanitizeThinkingLevel(raw.thinkingLevel) : null,
    toolScope: sanitizeAiToolScope(raw.toolScope),
    permission: isAiConfigurePermission(raw.permission) ? raw.permission : 'approval'
  }
}
