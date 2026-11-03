import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { sanitizeGitProxyUrl } from '../../../shared/git-proxy'

interface GitProxyDocument {
  proxyUrl: string | null
}

/**
 * Machine-local Git network proxy. It is not part of a workspace, a .ditto
 * export or the Git binding; both HTTPS Git and SSH use it.
 */
export class GitProxyStore {
  private readonly filePath: string

  constructor(userDataPath: string) {
    this.filePath = join(userDataPath, 'workspaces', 'git-proxy.json')
  }

  get(): string | null {
    try {
      const raw = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as { proxyUrl?: unknown }
      return sanitizeGitProxyUrl(parsed.proxyUrl)
    } catch {
      return null
    }
  }

  set(value: unknown): string | null {
    const proxyUrl = sanitizeGitProxyUrl(value)
    const document: GitProxyDocument = { proxyUrl }
    const directory = dirname(this.filePath)
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true })
    const tempPath = `${this.filePath}.tmp`
    const serialized = `${JSON.stringify(document, null, 2)}\n`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, this.filePath)
    } catch {
      writeFileSync(this.filePath, serialized, 'utf8')
    }
    return proxyUrl
  }
}
