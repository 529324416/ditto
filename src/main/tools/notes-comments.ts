import { createHash } from 'node:crypto'
import { NOTES_META_DIR_NAME } from '../../shared/notes'
import { NOTES_COMMENTS_DIR_NAME } from '../../shared/notes-comments'

/** Hidden sidecar path for a Markdown note, relative to the notes root. */
export function notesCommentSidecarRelative(notePath: string): string {
  const hash = createHash('sha256').update(notePath).digest('hex')
  return `${NOTES_META_DIR_NAME}/${NOTES_COMMENTS_DIR_NAME}/${hash}.json`
}
