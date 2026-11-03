import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  GIT_SYNC_CONFIG_SCHEMA_VERSION,
  sanitizeGitSyncBinding,
  sanitizeGitToken,
  type GitSyncBinding
} from '../../../shared/git-sync'
import { GitSyncError } from './errors'

export interface GitTokenCipher {
  available(): boolean
  encrypt(value: string): string
  decrypt(value: string): string
}

interface StoredGitSyncBinding extends GitSyncBinding {
  tokenCipher: string | null
}

interface StoredGitSyncDocument {
  schemaVersion: number
  workspaces: Record<string, StoredGitSyncBinding>
}

/**
 * Application-global git binding configuration, stored under
 * `<userData>/workspaces/git.json`. Tokens are encrypted with the injected
 * cipher and never leave the main process.
 */
export class GitSyncConfigStore {
  private readonly filePath: string
  private readonly cipher: GitTokenCipher
  private document: StoredGitSyncDocument

  constructor(userDataPath: string, cipher: GitTokenCipher) {
    const directory = join(userDataPath, 'workspaces')
    mkdirSync(directory, { recursive: true })
    this.filePath = join(directory, 'git.json')
    this.cipher = cipher
    this.document = this.load()
  }

  get(workspaceId: string): GitSyncBinding | null {
    const stored = this.document.workspaces[workspaceId]
    if (!stored) return null
    return sanitizeGitSyncBinding(stored, workspaceId)
  }

  list(): GitSyncBinding[] {
    return Object.keys(this.document.workspaces)
      .map((workspaceId) => this.get(workspaceId))
      .filter((binding): binding is GitSyncBinding => Boolean(binding))
  }

  findByRepoKey(repoKey: string): GitSyncBinding | null {
    const key = repoKey.trim().toLowerCase()
    if (!key) return null
    return this.list().find((binding) => binding.repoKey === key) ?? null
  }

  hasToken(workspaceId: string): boolean {
    const stored = this.document.workspaces[workspaceId]
    if (!stored?.tokenCipher) return false
    return this.cipher.available()
  }

  getToken(workspaceId: string): string | null {
    const stored = this.document.workspaces[workspaceId]
    if (!stored?.tokenCipher || !this.cipher.available()) return null
    try {
      const token = this.cipher.decrypt(stored.tokenCipher)
      return sanitizeGitToken(token)
    } catch {
      return null
    }
  }

  save(workspaceId: string, binding: GitSyncBinding, token: string | null): GitSyncBinding {
    const sanitized = sanitizeGitSyncBinding({ ...binding, workspaceId }, workspaceId)
    if (!sanitized) throw new GitSyncError('CONFIG', 'Cloud binding is invalid')
    let tokenCipher: string | null = null
    if (sanitized.authStrategyId === 'https-token') {
      if (!this.cipher.available()) {
        throw new GitSyncError(
          'CONFIG',
          'Secure token storage is unavailable on this system, so the token cannot be saved.'
        )
      }
      const cleanToken = sanitizeGitToken(token)
      if (!cleanToken) throw new GitSyncError('CONFIG', 'Access token is invalid')
      tokenCipher = this.cipher.encrypt(cleanToken)
    }
    this.document.workspaces[workspaceId] = {
      ...sanitized,
      tokenCipher
    }
    this.persist()
    return sanitized
  }

  update(workspaceId: string, patch: Partial<GitSyncBinding>): GitSyncBinding | null {
    const stored = this.document.workspaces[workspaceId]
    if (!stored) return null
    const merged = sanitizeGitSyncBinding({ ...stored, ...patch, workspaceId }, workspaceId)
    if (!merged) throw new GitSyncError('CONFIG', 'Cloud binding is invalid')
    this.document.workspaces[workspaceId] = {
      ...merged,
      tokenCipher: stored.tokenCipher
    }
    this.persist()
    return merged
  }

  replaceToken(workspaceId: string, token: string): GitSyncBinding | null {
    const stored = this.document.workspaces[workspaceId]
    if (!stored) return null
    if (!this.cipher.available()) {
      throw new GitSyncError(
        'CONFIG',
        'Secure token storage is unavailable on this system, so the token cannot be saved.'
      )
    }
    const cleanToken = sanitizeGitToken(token)
    if (!cleanToken) throw new GitSyncError('CONFIG', 'Access token is invalid')
    stored.tokenCipher = this.cipher.encrypt(cleanToken)
    this.persist()
    return this.get(workspaceId)
  }

  remove(workspaceId: string): void {
    if (!this.document.workspaces[workspaceId]) return
    delete this.document.workspaces[workspaceId]
    this.persist()
  }

  private load(): StoredGitSyncDocument {
    let raw: string
    try {
      raw = readFileSync(this.filePath, 'utf8')
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      const empty: StoredGitSyncDocument = {
        schemaVersion: GIT_SYNC_CONFIG_SCHEMA_VERSION,
        workspaces: {}
      }
      if (missing) this.write(empty)
      else console.warn('[ditto] git sync config could not be read', error)
      return empty
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
    } catch (error) {
      console.warn('[ditto] git sync config is not valid JSON; ignoring it', error)
      return { schemaVersion: GIT_SYNC_CONFIG_SCHEMA_VERSION, workspaces: {} }
    }

    const document: StoredGitSyncDocument = {
      schemaVersion: GIT_SYNC_CONFIG_SCHEMA_VERSION,
      workspaces: {}
    }
    if (!parsed || typeof parsed !== 'object') return document
    const source = (parsed as { workspaces?: unknown }).workspaces
    if (!source || typeof source !== 'object') return document

    for (const [workspaceId, value] of Object.entries(source as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue
      const binding = sanitizeGitSyncBinding(value, workspaceId)
      if (!binding || binding.workspaceId !== workspaceId) continue
      const rawToken = (value as { tokenCipher?: unknown }).tokenCipher
      document.workspaces[workspaceId] = {
        ...binding,
        tokenCipher:
          typeof rawToken === 'string' && rawToken.length > 0 && rawToken.length < 8192
            ? rawToken
            : null
      }
    }
    return document
  }

  private persist(): void {
    this.write(this.document)
  }

  private write(document: StoredGitSyncDocument): void {
    const serialized = `${JSON.stringify(document, null, 2)}\n`
    const directory = dirname(this.filePath)
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true })
    const tempPath = `${this.filePath}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      writeFileSync(this.filePath, serialized, 'utf8')
    }
  }
}
