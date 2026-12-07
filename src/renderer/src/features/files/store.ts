import { computed, reactive, type ComputedRef } from 'vue'
import {
  type FilesEntry,
  type FilesFile,
  type FilesImportResult,
  type FilesReference,
  type FilesTrashEntry
} from '@shared/files'
import { mediaViewerKind } from '@shared/media'
import { notify } from '@renderer/stores/notices'
import { openMediaViewer } from '@renderer/stores/media-viewer'
import {
  filesBreadcrumbs,
  filesChildrenAt,
  filesFolderOptions,
  filesRefLabel,
  filesSelectionStat,
  findFilesEntry,
  type FilesBreadcrumb,
  type FilesFolderOption,
  type FilesSelectionStat
} from './model'
import {
  createFilesFolder,
  deleteFilesTrashEntry,
  emptyFilesTrash,
  importFiles,
  importFilesPaths,
  listFiles,
  listFilesReferences,
  listFilesTrash,
  moveFilesEntries,
  openFilesEntry,
  removeFilesEntries,
  renameFilesFile,
  renameFilesFolder,
  restoreFilesEntry,
  revealFilesEntry,
  saveFilesAs,
  scanFilesThumbnails,
  searchFiles
} from './repository'

export interface FilesState {
  entries: FilesEntry[]
  trash: FilesTrashEntry[]
  totalFiles: number
  totalBytes: number
  currentFolderId: string | null
  selectedId: string | null
  query: string
  results: FilesEntry[]
  searching: boolean
  loading: boolean
  busy: boolean
  error: string | null
  loaded: boolean
}

export const state = reactive<FilesState>({
  entries: [],
  trash: [],
  totalFiles: 0,
  totalBytes: 0,
  currentFolderId: null,
  selectedId: null,
  query: '',
  results: [],
  searching: false,
  loading: false,
  busy: false,
  error: null,
  loaded: false
})

let hydrated = false
let searchTimer: ReturnType<typeof setTimeout> | null = null

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Files operation failed'
}

function fail(error: unknown, title = 'FILES'): void {
  const message = messageOf(error)
  state.error = message
  notify({ level: 'error', title, message, source: 'FILES' })
}

function fileToEntry(file: FilesFile): FilesEntry {
  const existing = findFilesEntry(state.entries, file.id)
  return {
    id: file.id,
    kind: 'file',
    name: file.name,
    parentId: file.folderId,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
    size: file.size,
    ext: file.ext,
    mime: file.mime,
    hash: file.hash,
    tier: file.tier,
    uploadedAt: file.uploadedAt,
    thumbnail: existing?.thumbnail === true
  }
}

function activeFolder(): FilesEntry | null {
  return state.currentFolderId ? findFilesEntry(state.entries, state.currentFolderId) : null
}

export function currentEntries(): FilesEntry[] {
  return filesChildrenAt(state.entries, state.currentFolderId)
}

export function selectedEntry(): FilesEntry | null {
  return state.selectedId ? findFilesEntry(state.entries, state.selectedId) : null
}

export function visibleEntries(): FilesEntry[] {
  return state.query.trim() ? state.results : currentEntries()
}

export function stats(): FilesSelectionStat {
  return filesSelectionStat(state.entries)
}

export function folderOptions(): FilesFolderOption[] {
  return filesFolderOptions(state.entries)
}

export function breadcrumbs(): FilesBreadcrumb[] {
  return filesBreadcrumbs(state.entries, state.currentFolderId)
}

export function isFilesStoreHydrated(): boolean {
  return hydrated
}

export async function reloadFilesStore(): Promise<void> {
  state.loading = true
  state.error = null
  try {
    // Regenerate missing previews after upload / cloud sync / workspace switch
    // before the tree is rendered, so cards can show thumbnails immediately.
    try {
      await scanFilesThumbnails()
    } catch (error) {
      console.warn('[ditto] files thumbnails could not be scanned', error)
    }
    const [tree, trash] = await Promise.all([listFiles(), listFilesTrash()])
    state.entries = tree.entries
    state.totalFiles = tree.totalFiles
    state.totalBytes = tree.totalBytes
    state.trash = trash
    if (state.currentFolderId && !findFilesEntry(tree.entries, state.currentFolderId)) {
      state.currentFolderId = null
    }
    if (state.selectedId && !findFilesEntry(tree.entries, state.selectedId)) {
      state.selectedId = null
    }
    state.loaded = true
    if (state.query.trim()) await runSearch(state.query)
  } catch (error) {
    fail(error, 'FILES')
  } finally {
    state.loading = false
  }
}

export async function hydrateFilesStore(): Promise<void> {
  if (hydrated) {
    await reloadFilesStore()
    return
  }
  hydrated = true
  await reloadFilesStore()
}

export function setFolder(folderId: string | null): void {
  state.currentFolderId = folderId
  state.selectedId = null
  state.query = ''
  state.results = []
  state.error = null
}

export function selectEntry(id: string | null): void {
  state.selectedId = id
}

export function setQuery(query: string): void {
  state.query = query
  if (state.selectedId) state.selectedId = null
  if (searchTimer) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
  if (!query.trim()) {
    state.results = []
    state.searching = false
    return
  }
  searchTimer = setTimeout(() => {
    searchTimer = null
    void runSearch(state.query)
  }, 180)
}

export async function runSearch(query: string): Promise<void> {
  const value = query.trim()
  if (!value) {
    state.results = []
    state.searching = false
    return
  }
  state.searching = true
  try {
    const files = await searchFiles(value)
    state.results = files.map(fileToEntry)
  } catch (error) {
    fail(error, 'FILES / SEARCH')
  } finally {
    state.searching = false
  }
}

export async function refreshFiles(): Promise<void> {
  await reloadFilesStore()
  notify({ level: 'info', title: 'FILES REFRESHED', source: 'FILES' })
}

export async function importHere(): Promise<void> {
  if (state.busy) return
  state.busy = true
  state.error = null
  try {
    await applyImportResult(await importFiles(state.currentFolderId))
  } catch (error) {
    fail(error, 'FILES / IMPORT')
  } finally {
    state.busy = false
  }
}

export async function importDropped(
  paths: string[],
  folderId: string | null = state.currentFolderId
): Promise<void> {
  if (state.busy || paths.length === 0) return
  state.busy = true
  state.error = null
  try {
    await applyImportResult(await importFilesPaths(paths, folderId))
  } catch (error) {
    fail(error, 'FILES / DROP')
  } finally {
    state.busy = false
  }
}

async function applyImportResult(result: FilesImportResult): Promise<void> {
  if (result.canceled) return
  await reloadFilesStore()
  if (result.files[0]) selectEntry(result.files[0].id)
  const reused = result.reused ?? 0
  const added = Math.max(0, result.imported - reused)
  if (added > 0) {
    notify({
      level: 'success',
      title: `${added} FILE${added === 1 ? '' : 'S'} ADDED`,
      source: 'FILES'
    })
  } else if (reused > 0) {
    notify({
      level: 'info',
      title: 'ALREADY IN THE LIBRARY',
      message: 'The existing entry was reused instead of storing a duplicate.',
      source: 'FILES'
    })
  }
  if (result.skipped.length > 0) {
    notify({
      level: 'warning',
      title: 'SOME FILES WERE SKIPPED',
      message: result.skipped.slice(0, 3).join('\n'),
      source: 'FILES'
    })
  }
}

export async function createFolder(name: string): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  try {
    const folder = await createFilesFolder(state.currentFolderId, name)
    await reloadFilesStore()
    state.selectedId = folder.id
    notify({ level: 'success', title: 'FOLDER CREATED', source: 'FILES' })
    return true
  } catch (error) {
    fail(error, 'FILES / NEW FOLDER')
    return false
  } finally {
    state.busy = false
  }
}

export async function renameEntry(entry: FilesEntry, name: string): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  try {
    if (entry.kind === 'folder') await renameFilesFolder(entry.id, name)
    else await renameFilesFile(entry.id, name)
    await reloadFilesStore()
    state.selectedId = entry.id
    notify({ level: 'success', title: 'RENAMED', source: 'FILES' })
    return true
  } catch (error) {
    fail(error, 'FILES / RENAME')
    return false
  } finally {
    state.busy = false
  }
}

export async function moveEntries(
  entries: FilesEntry[],
  folderId: string | null
): Promise<boolean> {
  if (state.busy) return false
  const ids = entries
    .filter((entry) => !(entry.kind === 'folder' && entry.id === folderId))
    .filter((entry) => entry.parentId !== folderId)
    .map((entry) => entry.id)
  if (ids.length === 0) return false
  state.busy = true
  state.error = null
  try {
    await moveFilesEntries(ids, folderId)
    await reloadFilesStore()
    state.selectedId = ids[0]
    notify({
      level: 'success',
      title: ids.length === 1 ? 'MOVED' : `${ids.length} ITEMS MOVED`,
      source: 'FILES'
    })
    return true
  } catch (error) {
    fail(error, 'FILES / MOVE')
    return false
  } finally {
    state.busy = false
  }
}

export async function moveEntry(entry: FilesEntry, folderId: string | null): Promise<boolean> {
  if (entry.kind === 'folder' && entry.parentId === folderId) return false
  return moveEntries([entry], folderId)
}

export async function removeEntries(entries: FilesEntry[]): Promise<boolean> {
  if (state.busy || entries.length === 0) return false
  const ids = entries.map((entry) => entry.id)
  state.busy = true
  state.error = null
  try {
    const result = await removeFilesEntries(ids)
    await reloadFilesStore()
    state.selectedId = null
    if (result.hidden > 0 && result.trashed > 0) {
      notify({
        level: 'info',
        title: `${result.trashed} TRASHED · ${result.hidden} KEPT FOR NOTES`,
        message: 'Referenced files stay available to Notes but leave the library.',
        source: 'FILES'
      })
    } else if (result.hidden > 0) {
      notify({
        level: 'info',
        title: `${result.hidden} FILE${result.hidden === 1 ? '' : 'S'} KEPT FOR NOTES`,
        message: 'Still referenced by notes; hidden from the library.',
        source: 'FILES'
      })
    } else {
      notify({
        level: 'info',
        title: ids.length === 1 ? 'MOVED TO TRASH' : `${ids.length} ITEMS MOVED TO TRASH`,
        source: 'FILES'
      })
    }
    return true
  } catch (error) {
    fail(error, 'FILES / DELETE')
    return false
  } finally {
    state.busy = false
  }
}

export async function removeEntry(entry: FilesEntry): Promise<boolean> {
  return removeEntries([entry])
}

export async function restoreTrash(trashId: string): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  try {
    await restoreFilesEntry(trashId)
    await reloadFilesStore()
    notify({ level: 'success', title: 'RESTORED', source: 'FILES' })
    return true
  } catch (error) {
    fail(error, 'FILES / RESTORE')
    return false
  } finally {
    state.busy = false
  }
}

export async function deleteTrash(trashId: string): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  try {
    await deleteFilesTrashEntry(trashId)
    await reloadFilesStore()
    notify({ level: 'info', title: 'DELETED PERMANENTLY', source: 'FILES' })
    return true
  } catch (error) {
    fail(error, 'FILES / TRASH')
    return false
  } finally {
    state.busy = false
  }
}

export async function emptyTrash(): Promise<boolean> {
  if (state.busy) return false
  state.busy = true
  state.error = null
  try {
    await emptyFilesTrash()
    await reloadFilesStore()
    notify({ level: 'info', title: 'TRASH EMPTIED', source: 'FILES' })
    return true
  } catch (error) {
    fail(error, 'FILES / TRASH')
    return false
  } finally {
    state.busy = false
  }
}

export async function openEntry(entry: FilesEntry): Promise<void> {
  if (entry.kind === 'folder') {
    setFolder(entry.id)
    return
  }
  if (mediaViewerKind(entry.mime, entry.ext)) {
    openMediaViewer({
      fileId: entry.id,
      name: entry.name,
      mime: entry.mime,
      ext: entry.ext,
      size: entry.size
    })
    return
  }
  try {
    await openFilesEntry(entry.id)
  } catch (error) {
    fail(error, 'FILES / OPEN')
  }
}

export async function saveAsEntry(entry: FilesEntry): Promise<void> {
  if (entry.kind !== 'file') return
  try {
    const saved = await saveFilesAs(entry.id)
    if (saved) notify({ level: 'success', title: 'FILE SAVED', source: 'FILES' })
  } catch (error) {
    fail(error, 'FILES / SAVE AS')
  }
}

export async function revealEntry(entry: FilesEntry): Promise<void> {
  if (entry.kind !== 'file') return
  try {
    await revealFilesEntry(entry.id)
  } catch (error) {
    fail(error, 'FILES / REVEAL')
  }
}

export async function copyRef(entry: FilesEntry): Promise<void> {
  if (entry.kind !== 'file') return
  const ref = filesRefLabel(entry)
  try {
    await navigator.clipboard.writeText(ref)
    notify({ level: 'success', title: 'REFERENCE COPIED', message: ref, source: 'FILES' })
  } catch (error) {
    fail(error, 'FILES / COPY')
  }
}

export async function referencesFor(entry: FilesEntry): Promise<FilesReference[]> {
  if (entry.kind !== 'file') return []
  try {
    return await listFilesReferences(entry.id)
  } catch (error) {
    fail(error, 'FILES / REFERENCES')
    return []
  }
}

export function activeFolderEntry(): FilesEntry | null {
  return activeFolder()
}

export function useFilesStore(): {
  state: FilesState
  currentEntries: ComputedRef<FilesEntry[]>
  visibleEntries: ComputedRef<FilesEntry[]>
  selectedEntry: ComputedRef<FilesEntry | null>
  breadcrumbs: ComputedRef<FilesBreadcrumb[]>
  folderOptions: ComputedRef<FilesFolderOption[]>
  stats: ComputedRef<FilesSelectionStat>
} {
  return {
    state,
    currentEntries: computed(() => currentEntries()),
    visibleEntries: computed(() => visibleEntries()),
    selectedEntry: computed(() => selectedEntry()),
    breadcrumbs: computed(() => breadcrumbs()),
    folderOptions: computed(() => folderOptions()),
    stats: computed(() => stats())
  }
}
