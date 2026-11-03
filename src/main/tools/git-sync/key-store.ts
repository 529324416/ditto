import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import type { GitSshKeyInfo } from '../../../shared/git-sync'
import { gitRootPath } from './paths'
import type { GitTokenCipher } from './config-store'
import { GitSyncError } from './errors'

interface StoredSshKey {
  publicKey: string
  fingerprint: string
  privateKeyCipher: string
  createdAt: string
}

/**
 * Machine-local generated SSH keys, encrypted with the same safeStorage-backed
 * cipher as HTTPS tokens. The private key never enters the renderer, the
 * workspace, a backup or a .ditto export.
 */
export class GitSshKeyStore {
  private readonly directory: string
  private readonly cipher: GitTokenCipher

  constructor(userDataPath: string, cipher: GitTokenCipher) {
    this.directory = join(gitRootPath(userDataPath), 'keys')
    this.cipher = cipher
  }

  has(workspaceId: string): boolean {
    return existsSync(this.fileFor(workspaceId))
  }

  getInfo(workspaceId: string): GitSshKeyInfo | null {
    const stored = this.read(workspaceId)
    if (!stored) return null
    return {
      providerId: '',
      publicKey: stored.publicKey,
      fingerprint: stored.fingerprint,
      source: 'generated',
      path: null
    }
  }

  getPrivateKey(workspaceId: string): string | null {
    const stored = this.read(workspaceId)
    if (!stored || !this.cipher.available()) return null
    try {
      return this.cipher.decrypt(stored.privateKeyCipher)
    } catch {
      return null
    }
  }

  write(
    workspaceId: string,
    material: { privateKey: string; publicKey: string; fingerprint: string }
  ): GitSshKeyInfo {
    if (!this.cipher.available()) {
      throw new GitSyncError(
        'CONFIG',
        'Secure key storage is unavailable on this system, so SSH keys cannot be saved.'
      )
    }
    this.ensureDirectory()
    const stored: StoredSshKey = {
      publicKey: material.publicKey,
      fingerprint: material.fingerprint,
      privateKeyCipher: this.cipher.encrypt(material.privateKey),
      createdAt: new Date().toISOString()
    }
    const filePath = this.fileFor(workspaceId)
    const tempPath = `${filePath}.tmp`
    const serialized = `${JSON.stringify(stored)}\n`
    try {
      writeFileSync(tempPath, serialized, { encoding: 'utf8', mode: 0o600 })
      renameSync(tempPath, filePath)
    } catch {
      writeFileSync(filePath, serialized, { encoding: 'utf8', mode: 0o600 })
    }
    return {
      providerId: '',
      publicKey: material.publicKey,
      fingerprint: material.fingerprint,
      source: 'generated',
      path: null
    }
  }

  remove(workspaceId: string): void {
    const filePath = this.fileFor(workspaceId)
    try {
      rmSync(filePath, { force: true })
    } catch {
      // Best effort; a stale key file is unusable without its binding.
    }
  }

  private read(workspaceId: string): StoredSshKey | null {
    try {
      const raw = readFileSync(this.fileFor(workspaceId), 'utf8')
      const parsed = JSON.parse(raw) as Partial<StoredSshKey>
      if (
        typeof parsed.publicKey !== 'string' ||
        typeof parsed.fingerprint !== 'string' ||
        typeof parsed.privateKeyCipher !== 'string'
      ) {
        return null
      }
      return {
        publicKey: parsed.publicKey,
        fingerprint: parsed.fingerprint,
        privateKeyCipher: parsed.privateKeyCipher,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : ''
      }
    } catch {
      return null
    }
  }

  private fileFor(workspaceId: string): string {
    const hash = createHash('sha256').update(workspaceId).digest('hex').slice(0, 32)
    return join(this.directory, `${hash}.key.json`)
  }

  private ensureDirectory(): void {
    try {
      mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    } catch (error) {
      throw new GitSyncError('CONFIG', `Cannot create the SSH key directory: ${String(error)}`)
    }
  }
}
