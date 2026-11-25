import { join } from 'node:path'
import { AttachmentFileManager } from 'wireclaw'
import { LocalFileHost } from 'wireclaw/node'

export const ATTACHMENT_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/

export function sessionAttachmentDirectory(rootPath: string, sessionId: string): string {
  if (!ATTACHMENT_SESSION_ID_PATTERN.test(sessionId)) {
    throw new Error('Invalid AI session id for attachment storage.')
  }
  return join(rootPath, sessionId)
}

/**
 * One wireclaw attachment manager per session, backed by
 * `<root>/<sessionId>/<contentHash>` plus `<contentHash>.json`.
 *
 * `sourcePaths` is never passed to `AttachmentFileManager.put`, so the metadata
 * that lands in the Workspace cannot leak an absolute host path.
 */
export function createSessionAttachmentManager(
  rootPath: string,
  sessionId: string
): AttachmentFileManager {
  const host = new LocalFileHost(sessionAttachmentDirectory(rootPath, sessionId))
  return new AttachmentFileManager(host, { verify: true })
}
