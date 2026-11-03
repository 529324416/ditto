import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { sanitizeGitBranch } from '../../../shared/git-sync'
import { gitJournalPath, gitRootPath } from './paths'

export const GIT_SYNC_JOURNAL_SCHEMA_VERSION = 1

export interface GitSyncJournal {
  schemaVersion: number
  workspaceId: string
  rootPath: string
  remoteOid: string
  branch: string
  backupDir: string | null
  phase: 'pulling'
  startedAt: string
}

function sanitizeJournal(value: unknown): GitSyncJournal | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.workspaceId !== 'string' || !raw.workspaceId) return null
  if (typeof raw.rootPath !== 'string' || !raw.rootPath) return null
  if (typeof raw.remoteOid !== 'string' || !/^[0-9a-f]{40,64}$/i.test(raw.remoteOid)) return null
  const branch = sanitizeGitBranch(raw.branch)
  if (!branch) return null
  if (raw.phase !== 'pulling') return null
  return {
    schemaVersion: GIT_SYNC_JOURNAL_SCHEMA_VERSION,
    workspaceId: raw.workspaceId,
    rootPath: raw.rootPath,
    remoteOid: raw.remoteOid,
    branch,
    backupDir: typeof raw.backupDir === 'string' && raw.backupDir ? raw.backupDir : null,
    phase: 'pulling',
    startedAt:
      typeof raw.startedAt === 'string' && raw.startedAt
        ? raw.startedAt
        : new Date().toISOString()
  }
}

export class GitSyncJournalStore {
  constructor(private readonly userDataPath: string) {
    mkdirSync(gitRootPath(userDataPath), { recursive: true })
  }

  list(): GitSyncJournal[] {
    const root = gitRootPath(this.userDataPath)
    let names: string[]
    try {
      names = readdirSync(root)
    } catch {
      return []
    }
    const journals: GitSyncJournal[] = []
    for (const name of names) {
      if (!name.endsWith('.journal.json')) continue
      const path = join(root, name)
      try {
        const raw = readFileSync(path, 'utf8')
        const parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
        const journal = sanitizeJournal(parsed)
        if (journal) journals.push(journal)
      } catch {
        // A corrupt journal is ignored; the normal next sync will reconcile.
      }
    }
    return journals
  }

  write(journal: GitSyncJournal): void {
    const path = gitJournalPath(this.userDataPath, journal.workspaceId)
    mkdirSync(dirname(path), { recursive: true })
    const serialized = `${JSON.stringify(journal, null, 2)}\n`
    const tempPath = `${path}.${randomUUID()}.tmp`
    try {
      writeFileSync(tempPath, serialized, 'utf8')
      renameSync(tempPath, path)
    } catch {
      writeFileSync(path, serialized, 'utf8')
    }
  }

  clear(workspaceId: string): void {
    const path = gitJournalPath(this.userDataPath, workspaceId)
    if (existsSync(path)) rmSync(path, { force: true })
  }
}
