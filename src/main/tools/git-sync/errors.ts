import type { GitSyncErrorCode } from '../../../shared/git-sync'

export class GitSyncError extends Error {
  readonly code: GitSyncErrorCode
  readonly detail: string | null

  constructor(code: GitSyncErrorCode, message: string, detail?: string | null) {
    super(message)
    this.name = 'GitSyncError'
    this.code = code
    this.detail = detail?.trim() || null
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof GitSyncError) return error.message
  if (error instanceof Error) return error.message
  return 'Cloud sync failed'
}

export function errorCode(error: unknown): GitSyncErrorCode {
  return error instanceof GitSyncError ? error.code : 'UNKNOWN'
}
