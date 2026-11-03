import { createHash } from 'node:crypto'
import { join } from 'node:path'

/**
 * Workspace ids are normally UUIDs, but a hand-edited manifest could contain
 * path characters. Every app-managed git path is derived from a hash so the id
 * can never escape `<userData>/workspaces/git`.
 */
export function gitRootPath(userDataPath: string): string {
  return join(userDataPath, 'workspaces', 'git')
}

export function gitDirName(workspaceId: string): string {
  return createHash('sha256').update(workspaceId, 'utf8').digest('hex').slice(0, 32)
}

export function gitDirPath(userDataPath: string, workspaceId: string): string {
  return join(gitRootPath(userDataPath), gitDirName(workspaceId))
}

export function gitJournalPath(userDataPath: string, workspaceId: string): string {
  return join(gitRootPath(userDataPath), `${gitDirName(workspaceId)}.journal.json`)
}

export function gitTempPath(userDataPath: string, prefix: string): string {
  return join(gitRootPath(userDataPath), 'tmp', prefix)
}

export function gitSshDirPath(userDataPath: string): string {
  return join(gitRootPath(userDataPath), 'ssh')
}

export function gitKnownHostsPath(userDataPath: string): string {
  return join(gitSshDirPath(userDataPath), 'known_hosts')
}
