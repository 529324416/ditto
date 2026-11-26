import { isAiProviderId, type AiProviderId } from './ai'
import {
  sanitizeAiConfigureSnapshot,
  type AiConfigureSnapshot
} from './ai-configure'

export const AI_DIR = 'ai'
export const AI_SESSIONS_DIR = 'ai/sessions'
export const AI_SESSIONS_META_DIR = '.ditto'
export const AI_SESSIONS_INDEX_FILE = 'sessions.json'
export const AI_SESSION_FORMAT = 'ditto.ai-session'
export const AI_SESSION_SCHEMA_VERSION = 1
export const AI_SESSION_INDEX_SCHEMA_VERSION = 1
export const AI_SESSION_MAX_BYTES = 10 * 1024 * 1024
export const AI_SESSION_MAX_COUNT = 2000
export const AI_SESSION_MAX_FOLDERS = 500
export const AI_SESSION_MAX_DEPTH = 16
export const AI_SESSION_TITLE_MAX = 160
export const AI_SESSION_MODEL_MAX = 200
export const AI_SESSION_CONFIGURE_MAX = 100
export const AI_SESSION_PATH_MAX = 220
export const AI_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

const RESERVED_SEGMENT =
  /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

export interface AiSessionUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface AiSessionEnvelope {
  format: typeof AI_SESSION_FORMAT
  schemaVersion: number
  id: string
  title: string
  createdAt: string
  updatedAt: string
  providerId: AiProviderId | null
  model: string | null
  configureId: string | null
  /** Applied configure values; editing the configure never rewrites this. */
  configureSnapshot: AiConfigureSnapshot | null
  favorite: boolean
  usage: AiSessionUsage
  /** Wireclaw `SessionData`; validated by the main-process serializer. */
  session: unknown
}

export interface AiSessionIndex {
  schemaVersion: number
  folders: string[]
  lastSessionId: string | null
}

export interface AiSessionSummary {
  path: string
  id: string
  title: string
  folder: string
  updatedAt: string
  providerId: AiProviderId | null
  model: string | null
  favorite: boolean
  usage: AiSessionUsage
  mtimeMs: number
}

export interface AiSessionTree {
  folders: string[]
  sessions: AiSessionSummary[]
  lastSessionId: string | null
}

export interface AiSessionFile {
  path: string
  mtimeMs: number
  envelope: AiSessionEnvelope
}

export type AiSessionWriteResult = 'saved' | 'conflict' | 'missing'

export interface AiSessionBridge {
  list(): Promise<AiSessionTree>
  read(path: string): Promise<AiSessionFile>
  create(
    folder: string,
    options?: { title?: string; providerId?: AiProviderId | null; model?: string | null }
  ): Promise<AiSessionFile>
  save(
    path: string,
    envelope: AiSessionEnvelope,
    expectedMtimeMs?: number
  ): Promise<AiSessionWriteResult>
  rename(path: string, title: string): Promise<AiSessionFile>
  setFavorite(path: string, favorite: boolean): Promise<AiSessionFile>
  move(path: string, targetFolder: string): Promise<AiSessionFile>
  remove(path: string): Promise<void>
  createFolder(folder: string): Promise<string>
  moveFolder(from: string, to: string): Promise<string>
  removeFolder(folder: string): Promise<void>
  setLastSession(id: string | null): Promise<void>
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

function cleanCount(input: unknown): number {
  return typeof input === 'number' && Number.isFinite(input)
    ? Math.max(0, Math.round(input))
    : 0
}

export function sanitizeAiSessionUsage(input: unknown): AiSessionUsage {
  const raw = asRecord(input)
  const promptTokens = cleanCount(raw.promptTokens)
  const completionTokens = cleanCount(raw.completionTokens)
  const totalTokens = Math.max(cleanCount(raw.totalTokens), promptTokens + completionTokens)
  return { promptTokens, completionTokens, totalTokens }
}

function isSafeSegment(segment: string): boolean {
  if (!segment || segment === '.' || segment === '..') return false
  if (segment.length > 80) return false
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(segment)) return false
  if (segment.endsWith('.') || segment.endsWith(' ')) return false
  if (RESERVED_SEGMENT.test(segment)) return false
  return true
}

/** Empty string means the sessions root. */
export function normalizeAiSessionFolderPath(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const value = input.trim()
  if (!value) return ''
  const segments = value.split('/')
  if (segments.length > AI_SESSION_MAX_DEPTH) return null
  for (const segment of segments) {
    if (!isSafeSegment(segment) || segment === AI_SESSIONS_META_DIR) return null
  }
  const normalized = segments.join('/')
  if (normalized.length > AI_SESSION_PATH_MAX) return null
  return normalized
}

export function isAiSessionId(value: unknown): value is string {
  return typeof value === 'string' && AI_SESSION_ID_PATTERN.test(value)
}

export function joinAiSessionPath(folder: string, id: string): string {
  if (!isAiSessionId(id)) throw new Error('Invalid AI session id.')
  const normalized = folder ? normalizeAiSessionFolderPath(folder) : ''
  if (normalized === null) throw new Error('Invalid AI session folder.')
  return normalized ? `${normalized}/${id}.json` : `${id}.json`
}

export function normalizeAiSessionPath(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const value = input.trim()
  if (!value || value.length > AI_SESSION_PATH_MAX) return null
  if (value.includes('\\')) return null
  const segments = value.split('/')
  const file = segments.pop() ?? ''
  if (!file.endsWith('.json')) return null
  const id = file.slice(0, -'.json'.length)
  if (!isAiSessionId(id)) return null
  const folder = normalizeAiSessionFolderPath(segments.join('/'))
  if (folder === null) return null
  return folder ? `${folder}/${id}.json` : `${id}.json`
}

export function isAiSessionFilePath(input: unknown): boolean {
  return normalizeAiSessionPath(input) !== null
}

export function aiSessionFolderOf(path: string): string {
  const normalized = normalizeAiSessionPath(path)
  if (!normalized) throw new Error('Invalid AI session path.')
  const index = normalized.lastIndexOf('/')
  return index < 0 ? '' : normalized.slice(0, index)
}

export function aiSessionIdFromPath(path: string): string {
  const normalized = normalizeAiSessionPath(path)
  if (!normalized) throw new Error('Invalid AI session path.')
  const file = normalized.slice(normalized.lastIndexOf('/') + 1)
  return file.slice(0, -'.json'.length)
}

export function createEmptyAiSessionIndex(): AiSessionIndex {
  return {
    schemaVersion: AI_SESSION_INDEX_SCHEMA_VERSION,
    folders: [],
    lastSessionId: null
  }
}

export function sanitizeAiSessionIndex(input: unknown): AiSessionIndex {
  const raw = asRecord(input)
  const folders = new Set<string>()
  if (Array.isArray(raw.folders)) {
    for (const entry of raw.folders) {
      const normalized = normalizeAiSessionFolderPath(entry)
      if (normalized === null || normalized === '') continue
      const segments = normalized.split('/')
      for (let index = 1; index <= segments.length; index += 1) {
        folders.add(segments.slice(0, index).join('/'))
      }
      if (folders.size >= AI_SESSION_MAX_FOLDERS) break
    }
  }
  return {
    schemaVersion: AI_SESSION_INDEX_SCHEMA_VERSION,
    folders: [...folders].sort((a, b) => a.localeCompare(b)),
    lastSessionId: isAiSessionId(raw.lastSessionId) ? raw.lastSessionId : null
  }
}

export function sanitizeAiSessionEnvelope(input: unknown): AiSessionEnvelope | null {
  const raw = asRecord(input)
  if (raw.format !== AI_SESSION_FORMAT) return null
  if (raw.schemaVersion !== AI_SESSION_SCHEMA_VERSION) return null
  if (!isAiSessionId(raw.id)) return null
  const createdAt = cleanDate(raw.createdAt)
  const updatedAt = cleanDate(raw.updatedAt)
  if (!createdAt || !updatedAt) return null
  const session = asRecord(raw.session)
  if (Array.isArray(raw.session) || Object.keys(session).length === 0) return null

  return {
    format: AI_SESSION_FORMAT,
    schemaVersion: AI_SESSION_SCHEMA_VERSION,
    id: raw.id,
    title: cleanString(raw.title, AI_SESSION_TITLE_MAX) || `Session ${raw.id.slice(0, 8)}`,
    createdAt,
    updatedAt,
    providerId: isAiProviderId(raw.providerId) ? raw.providerId : null,
    model: cleanString(raw.model, AI_SESSION_MODEL_MAX) || null,
    configureId: cleanString(raw.configureId, AI_SESSION_CONFIGURE_MAX) || null,
    configureSnapshot: sanitizeAiConfigureSnapshot(raw.configureSnapshot),
    favorite: raw.favorite === true,
    usage: sanitizeAiSessionUsage(raw.usage),
    session: raw.session
  }
}

export function isAiSessionIndexPath(relativePath: string): boolean {
  return relativePath === `${AI_SESSIONS_META_DIR}/${AI_SESSIONS_INDEX_FILE}`
}
