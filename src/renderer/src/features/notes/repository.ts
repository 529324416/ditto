import type {
  NotesEntry,
  NotesFile,
  NotesPdfRef,
  NotesTree,
  NotesWriteResult
} from '@shared/notes'
import type {
  NotesComment,
  NotesCommentInput,
  NotesCommentMutation,
  NotesCommentPatch
} from '@shared/notes-comments'

function bridge() {
  if (!window.ditto?.notes) throw new Error('Notes bridge is unavailable')
  return window.ditto.notes
}

export function listNotes(): Promise<NotesTree> {
  return bridge().list()
}

export function readNotes(path: string): Promise<NotesFile> {
  return bridge().read(path)
}

export function writeNotes(
  path: string,
  content: string,
  expectedMtimeMs?: number | null
): Promise<NotesWriteResult> {
  return bridge().write(path, content, expectedMtimeMs)
}

export function createNotesFile(parentPath: string, name: string): Promise<NotesEntry> {
  return bridge().createFile(parentPath, name)
}

export function createNotesFolder(parentPath: string, name: string): Promise<NotesEntry> {
  return bridge().createFolder(parentPath, name)
}

export function renameNotesEntry(path: string, nextName: string): Promise<NotesEntry> {
  return bridge().rename(path, nextName)
}

export function moveNotesEntry(path: string, targetFolder: string): Promise<NotesEntry> {
  return bridge().move(path, targetFolder)
}

export function setNotesIcon(path: string, iconId: string | null): Promise<NotesEntry> {
  return bridge().setIcon(path, iconId)
}

export function addNotesPdfRef(
  fileId: string,
  name: string,
  parentPath: string
): Promise<NotesPdfRef> {
  return bridge().addPdfRef(fileId, name, parentPath)
}

export function updateNotesPdfRef(
  id: string,
  patch: { parentPath?: string; iconId?: string | null; tags?: string[] }
): Promise<NotesPdfRef> {
  return bridge().updatePdfRef(id, patch)
}

export function setNotesCollectionFolder(path: string, enabled: boolean): Promise<string[]> {
  return bridge().setCollectionFolder(path, enabled)
}

export function removeNotesPdfRef(id: string): Promise<void> {
  return bridge().removePdfRef(id)
}

export function readNotesComments(path: string): Promise<NotesComment[]> {
  return bridge().readComments(path)
}

export function addNotesComment(
  path: string,
  input: NotesCommentInput
): Promise<NotesCommentMutation> {
  return bridge().addComment(path, input)
}

export function updateNotesComment(
  path: string,
  id: string,
  patch: NotesCommentPatch
): Promise<NotesCommentMutation> {
  return bridge().updateComment(path, id, patch)
}

export function removeNotesComment(
  path: string,
  id: string
): Promise<NotesCommentMutation> {
  return bridge().removeComment(path, id)
}

export function onNotesCommentsChanged(callback: (path: string) => void): () => void {
  return bridge().onCommentsChanged(callback)
}

export function revealNotesEntry(path: string): Promise<void> {
  return bridge().reveal(path)
}

export function removeNotesEntry(path: string): Promise<void> {
  return bridge().remove(path)
}
