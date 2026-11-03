import type {
  NotesEntry,
  NotesFile,
  NotesTree,
  NotesWriteResult
} from '@shared/notes'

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

export function revealNotesEntry(path: string): Promise<void> {
  return bridge().reveal(path)
}

export function removeNotesEntry(path: string): Promise<void> {
  return bridge().remove(path)
}
