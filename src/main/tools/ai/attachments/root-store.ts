import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

export const ATTACHMENT_ROOT_SCHEMA_VERSION = 1
export const ATTACHMENT_ROOT_MAX_LENGTH = 1024
export const ATTACHMENT_DEFAULT_DIRECTORY = '.wireclaw'

const WORKSPACE_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/

/**
 * Machine-local attachment root overrides, keyed by workspace id.
 *
 * The default root is `<workspace>/.wireclaw`. An override is deliberately not
 * stored in the Workspace: absolute host paths must never travel inside an
 * export or a cloud snapshot.
 */
export interface AttachmentRootDocument {
  schemaVersion: number
  workspaces: Record<string, { root: string }>
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

export function isAbsoluteAttachmentRoot(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > ATTACHMENT_ROOT_MAX_LENGTH) return false
  if (trimmed.includes('\0')) return false
  return isAbsolute(trimmed)
}

export function sanitizeAttachmentRootDocument(input: unknown): AttachmentRootDocument {
  const raw = asRecord(input)
  const rawWorkspaces = asRecord(raw.workspaces)
  const workspaces: Record<string, { root: string }> = {}

  for (const [workspaceId, entry] of Object.entries(rawWorkspaces)) {
    if (!WORKSPACE_ID_PATTERN.test(workspaceId)) continue
    const root = asRecord(entry).root
    if (!isAbsoluteAttachmentRoot(root)) continue
    workspaces[workspaceId] = { root: resolve(root.trim()) }
  }

  return { schemaVersion: ATTACHMENT_ROOT_SCHEMA_VERSION, workspaces }
}

export function defaultAttachmentRoot(workspaceRoot: string): string {
  return join(workspaceRoot, ATTACHMENT_DEFAULT_DIRECTORY)
}

export class AttachmentRootStore {
  private readonly filePath: string
  private document: AttachmentRootDocument

  constructor(userDataPath: string) {
    const directory = join(userDataPath, 'ai')
    mkdirSync(directory, { recursive: true })
    this.filePath = join(directory, 'attachments.json')
    this.document = this.load()
  }

  get(workspaceId: string): string | null {
    return this.document.workspaces[workspaceId]?.root ?? null
  }

  set(workspaceId: string, root: string): void {
    if (!WORKSPACE_ID_PATTERN.test(workspaceId) || !isAbsoluteAttachmentRoot(root)) {
      throw new Error('Invalid attachment root.')
    }
    this.document.workspaces[workspaceId] = { root: resolve(root.trim()) }
    this.persist()
  }

  clear(workspaceId: string): void {
    if (!this.document.workspaces[workspaceId]) return
    delete this.document.workspaces[workspaceId]
    this.persist()
  }

  private load(): AttachmentRootDocument {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      return sanitizeAttachmentRootDocument(JSON.parse(raw) as unknown)
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      if (!missing) {
        console.warn('[ditto] attachment root config could not be read, using defaults', error)
      }
      return sanitizeAttachmentRootDocument(null)
    }
  }

  private persist(): void {
    const serialized = `${JSON.stringify(this.document, null, 2)}\n`
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}
