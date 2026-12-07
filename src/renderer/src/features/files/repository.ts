import type {
  FilesBridge,
  FilesFile,
  FilesFolder,
  FilesHiddenAttachment,
  FilesImportResult,
  FilesReference,
  FilesRemoveResult,
  FilesScope,
  FilesTree,
  FilesTrashEntry
} from '@shared/files'

function filesBridge(): FilesBridge {
  const bridge = window.ditto?.files
  if (!bridge) throw new Error('Files bridge is unavailable')
  return bridge
}

export function listFiles(): Promise<FilesTree> {
  return filesBridge().list()
}

export function listFilesTrash(): Promise<FilesTrashEntry[]> {
  return filesBridge().listTrash()
}

export function listFilesHidden(): Promise<FilesHiddenAttachment[]> {
  return filesBridge().listHidden()
}

export function listFilesNames(): Promise<Record<string, string>> {
  return filesBridge().names()
}

export function scanFilesThumbnails(): Promise<number> {
  return filesBridge().scanThumbnails()
}

export function importFiles(folderId: string | null): Promise<FilesImportResult> {
  return filesBridge().importFiles(folderId)
}

export function importFilesPaths(
  paths: string[],
  folderId: string | null,
  scope?: FilesScope
): Promise<FilesImportResult> {
  return filesBridge().importPaths(paths, folderId, scope)
}

export function createFilesFolder(parentId: string | null, name: string): Promise<FilesFolder> {
  return filesBridge().createFolder(parentId, name)
}

export function renameFilesFile(id: string, name: string): Promise<FilesFile> {
  return filesBridge().renameFile(id, name)
}

export function renameFilesFolder(id: string, name: string): Promise<FilesFolder> {
  return filesBridge().renameFolder(id, name)
}

export function moveFilesEntries(ids: string[], folderId: string | null): Promise<void> {
  return filesBridge().move(ids, folderId)
}

export function removeFilesEntries(ids: string[]): Promise<FilesRemoveResult> {
  return filesBridge().remove(ids)
}

export function restoreFilesEntry(trashId: string): Promise<void> {
  return filesBridge().restore(trashId)
}

export function deleteFilesTrashEntry(trashId: string): Promise<void> {
  return filesBridge().deletePermanently(trashId)
}

export function emptyFilesTrash(): Promise<void> {
  return filesBridge().emptyTrash()
}

export function searchFiles(query: string): Promise<FilesFile[]> {
  return filesBridge().search(query)
}

export function saveFilesAs(id: string): Promise<boolean> {
  return filesBridge().saveAs(id)
}

export function openFilesEntry(id: string): Promise<void> {
  return filesBridge().open(id)
}

export function revealFilesEntry(id: string): Promise<void> {
  return filesBridge().reveal(id)
}

export function listFilesReferences(id: string): Promise<FilesReference[]> {
  return filesBridge().refs(id)
}
