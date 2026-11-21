import { reactive } from 'vue'
import type { DittoBridge } from '@shared/ipc'
import {
  findNotesEntry,
  isNotesFilePath,
  joinNotesPath,
  notesBaseName,
  notesDisplayName,
  type NotesEntry,
  type NotesTree
} from '@shared/notes'

declare global {
  interface Window {
    ditto?: DittoBridge
  }
}

export const DRAFT_FOLDER_DEFAULT = 'Drafts'

const SAVE_DEBOUNCE_MS = 450
const LAST_DRAFT_KEY_PREFIX = 'ditto:notes:draft-last:'

export interface DraftSummary {
  path: string
  name: string
  updatedAt: string
  mtimeMs: number
}

export type DraftSaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'conflict' | 'error'

export interface DraftPanelState {
  ready: boolean
  workspaceId: string | null
  folder: string
  drafts: DraftSummary[]
  path: string | null
  content: string
  mtimeMs: number | null
  status: DraftSaveStatus
  message: string
  saving: boolean
}

export const draftState = reactive<DraftPanelState>({
  ready: false,
  workspaceId: null,
  folder: DRAFT_FOLDER_DEFAULT,
  drafts: [],
  path: null,
  content: '',
  mtimeMs: null,
  status: 'idle',
  message: '',
  saving: false
})

let saveTimer: ReturnType<typeof setTimeout> | null = null
let pendingSave = false

function lastKey(workspaceId: string): string {
  return `${LAST_DRAFT_KEY_PREFIX}${workspaceId}`
}

export function readLastDraftPath(workspaceId: string): string | null {
  try {
    const value = localStorage.getItem(lastKey(workspaceId))
    return value && isNotesFilePath(value) ? value : null
  } catch {
    return null
  }
}

function rememberLastDraft(workspaceId: string, path: string | null): void {
  try {
    if (path) localStorage.setItem(lastKey(workspaceId), path)
    else localStorage.removeItem(lastKey(workspaceId))
  } catch {
    // Best-effort; the draft file is still on disk.
  }
}

function rootEntries(tree: NotesTree): NotesEntry[] {
  return tree.entries
}

function flattenFiles(entries: readonly NotesEntry[]): DraftSummary[] {
  const result: DraftSummary[] = []
  const walk = (list: readonly NotesEntry[]): void => {
    for (const entry of list) {
      if (entry.kind === 'folder') {
        if (entry.children) walk(entry.children)
        continue
      }
      if (!isNotesFilePath(entry.path)) continue
      result.push({
        path: entry.path,
        name: notesDisplayName(notesBaseName(entry.path)),
        updatedAt: entry.updatedAt,
        mtimeMs: entry.mtimeMs
      })
    }
  }
  walk(entries)
  return result.sort((left, right) => right.mtimeMs - left.mtimeMs)
}

function filesInFolder(tree: NotesTree, folder: string): DraftSummary[] {
  if (!folder) return flattenFiles(rootEntries(tree))
  const entry = findNotesEntry(tree.entries, folder)
  if (!entry || entry.kind !== 'folder') return []
  return flattenFiles(entry.children ?? [])
}

async function loadTree(): Promise<NotesTree | null> {
  try {
    return await window.ditto?.notes.list() ?? null
  } catch {
    return null
  }
}

export async function refreshDrafts(): Promise<void> {
  const tree = await loadTree()
  draftState.drafts = tree ? filesInFolder(tree, draftState.folder) : []
}

async function ensureFolder(folder: string): Promise<void> {
  if (!folder) return
  let tree = await loadTree()
  if (!tree) return
  if (findNotesEntry(tree.entries, folder)?.kind === 'folder') return

  const segments = folder.split('/')
  let parent = ''
  for (const segment of segments) {
    const path = joinNotesPath(parent, segment)
    tree = await loadTree()
    if (!tree) return
    if (findNotesEntry(tree.entries, path)?.kind === 'folder') {
      parent = path
      continue
    }
    await window.ditto?.notes.createFolder(parent, segment)
    parent = path
  }
}

/** Local wall-clock name; sortable and readable in the history popover. */
export function draftFileName(date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `draft-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}.md`
}

async function createDraftFile(): Promise<boolean> {
  const workspaceId = draftState.workspaceId
  if (!workspaceId) return false
  await ensureFolder(draftState.folder)
  const folder = draftState.folder
  const base = draftFileName()
  let name = base
  try {
    // Retry on the rare same-second collision without asking the user.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const created = await window.ditto!.notes.createFile(folder, name)
        const file = await window.ditto!.notes.read(created.path)
        draftState.path = created.path
        draftState.mtimeMs = file.mtimeMs
        rememberLastDraft(workspaceId, created.path)
        return true
      } catch (error) {
        if (attempt === 4) throw error
        name = base.replace(/\.md$/, `-${attempt + 1}.md`)
      }
    }
  } catch {
    draftState.status = 'error'
    draftState.message = 'COULD NOT CREATE DRAFT'
    return false
  }
  return false
}

export async function flushDraft(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (draftState.saving) {
    pendingSave = true
    return
  }
  if (!draftState.ready) return
  if (!draftState.path && !draftState.content.trim()) return
  if (draftState.path && draftState.status !== 'dirty') return

  const contentSnapshot = draftState.content
  draftState.saving = true
  try {
    // Never write a path from a previous workspace into the new workspace.
    const workspace = await window.ditto?.workspace.bootstrap()
    if (workspace && workspace.current.id !== draftState.workspaceId) {
      draftState.status = 'error'
      draftState.message = 'WORKSPACE CHANGED'
      return
    }
    if (!draftState.path && !(await createDraftFile())) return
    const path = draftState.path
    if (!path) return
    const result = await window.ditto!.notes.write(path, contentSnapshot, draftState.mtimeMs)
    if (result.status === 'saved' && result.file) {
      draftState.mtimeMs = result.file.mtimeMs
      draftState.status = draftState.content === contentSnapshot ? 'saved' : 'dirty'
      draftState.message = ''
      if (draftState.workspaceId) rememberLastDraft(draftState.workspaceId, path)
    } else if (result.status === 'conflict') {
      draftState.status = 'conflict'
      draftState.message = 'FILE CHANGED ON DISK'
    } else {
      draftState.status = 'error'
      draftState.message = 'FILE IS GONE'
    }
  } catch (error) {
    draftState.status = 'error'
    draftState.message = error instanceof Error ? error.message.toUpperCase() : 'SAVE FAILED'
  } finally {
    draftState.saving = false
    if (pendingSave) {
      pendingSave = false
      scheduleSave()
    } else if (draftState.status === 'dirty') {
      scheduleSave()
    }
    void refreshDrafts()
  }
}

async function waitForSaving(): Promise<void> {
  while (draftState.saving) {
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void flushDraft()
  }, SAVE_DEBOUNCE_MS)
}

export function setDraftContent(value: string): void {
  if (value === draftState.content) return
  draftState.content = value
  // A conflict must be resolved explicitly; do not let typing hide the banner
  // or silently retry a write against a stale mtime.
  if (draftState.status === 'conflict') return
  draftState.status = 'dirty'
  scheduleSave()
}

async function openDraft(path: string, remember = true): Promise<void> {
  try {
    const file = await window.ditto!.notes.read(path)
    draftState.path = path
    draftState.content = file.content
    draftState.mtimeMs = file.mtimeMs
    draftState.status = 'saved'
    draftState.message = ''
    if (remember && draftState.workspaceId) {
      rememberLastDraft(draftState.workspaceId, path)
    }
  } catch {
    draftState.path = null
    draftState.content = ''
    draftState.mtimeMs = null
    draftState.status = 'error'
    draftState.message = 'DRAFT COULD NOT BE OPENED'
  }
}

export async function switchDraft(path: string): Promise<boolean> {
  if (draftState.path === path) return true
  if (draftState.status === 'conflict') return false
  await flushDraft()
  await waitForSaving()
  await openDraft(path)
  return true
}

export async function newDraft(): Promise<boolean> {
  if (draftState.status === 'conflict') return false
  await flushDraft()
  await waitForSaving()
  draftState.path = null
  draftState.content = ''
  draftState.mtimeMs = null
  draftState.status = 'idle'
  draftState.message = ''
  // An explicit "new draft" creates the empty note immediately, so hiding the
  // panel and reopening restores the same blank draft instead of the previous one.
  if (!(await createDraftFile())) return false
  draftState.status = 'idle'
  return true
}

export async function reloadDraftFromDisk(): Promise<void> {
  if (!draftState.path) return
  await openDraft(draftState.path)
}

/**
 * The main window may have edited the same draft while the panel was hidden.
 * A clean draft reloads from disk; a dirty one turns into the existing conflict
 * banner instead of silently overwriting either side.
 */
export async function refreshDraftFromDisk(): Promise<void> {
  if (!draftState.path || draftState.saving) return
  try {
    const file = await window.ditto!.notes.read(draftState.path)
    if (Math.abs(file.mtimeMs - (draftState.mtimeMs ?? 0)) <= 1) return
    if (draftState.status === 'saved' || draftState.status === 'idle') {
      draftState.content = file.content
      draftState.mtimeMs = file.mtimeMs
      draftState.status = 'saved'
      draftState.message = ''
    } else if (draftState.status === 'dirty') {
      draftState.status = 'conflict'
      draftState.message = 'FILE CHANGED ON DISK'
    }
  } catch {
    // A missing / unreadable file is surfaced by the next save.
  }
}

export async function overwriteDraftOnDisk(): Promise<void> {
  if (!draftState.path) return
  draftState.saving = true
  try {
    const result = await window.ditto!.notes.write(draftState.path, draftState.content, null)
    if (result.status === 'saved' && result.file) {
      draftState.mtimeMs = result.file.mtimeMs
      draftState.status = 'saved'
      draftState.message = ''
    } else {
      draftState.status = 'error'
      draftState.message = 'OVERWRITE FAILED'
    }
  } finally {
    draftState.saving = false
  }
}

export async function hydrateDraftPanel(): Promise<void> {
  if (draftState.ready) return
  try {
    const workspace = await window.ditto?.workspace.bootstrap()
    const workspaceId = workspace?.current.id ?? null
    draftState.workspaceId = workspaceId
    let folder = DRAFT_FOLDER_DEFAULT
    try {
      const config = await window.ditto?.notes.panelConfig()
      if (config?.draftFolder) folder = config.draftFolder
    } catch {
      // Keep the default folder.
    }
    draftState.folder = folder
    const tree = await loadTree()
    draftState.drafts = tree ? filesInFolder(tree, folder) : []

    const last = workspaceId ? readLastDraftPath(workspaceId) : null
    const candidate =
      (last && draftState.drafts.some((draft) => draft.path === last) ? last : null) ??
      draftState.drafts[0]?.path ??
      null
    if (candidate) await openDraft(candidate, false)
    draftState.ready = true
  } catch (error) {
    draftState.ready = true
    draftState.status = 'error'
    draftState.message = error instanceof Error ? error.message.toUpperCase() : 'DRAFT PANEL FAILED'
  }
}

/**
 * The draft folder lives in Notes module data and can be changed while the
 * panel is hidden. Re-read it on every show; a change flushes the old draft and
 * opens the latest draft in the new folder.
 */
export async function syncDraftFolder(): Promise<boolean> {
  try {
    const workspace = await window.ditto?.workspace.bootstrap()
    const workspaceId = workspace?.current.id ?? null
    if (workspaceId !== draftState.workspaceId) {
      // The panel is hidden on workspace switch. Reinitialize against the new
      // workspace instead of reusing the previous folder / draft path.
      draftState.ready = false
      draftState.workspaceId = workspaceId
      draftState.folder = DRAFT_FOLDER_DEFAULT
      draftState.drafts = []
      draftState.path = null
      draftState.content = ''
      draftState.mtimeMs = null
      draftState.status = 'idle'
      draftState.message = ''
      await hydrateDraftPanel()
      return true
    }
    const config = await window.ditto?.notes.panelConfig()
    const folder = config?.draftFolder || DRAFT_FOLDER_DEFAULT
    if (folder === draftState.folder) return false
    if (draftState.status === 'conflict') return false
    await flushDraft()
    await waitForSaving()
    draftState.folder = folder
    draftState.path = null
    draftState.content = ''
    draftState.mtimeMs = null
    draftState.status = 'idle'
    draftState.message = ''
    await refreshDrafts()
    const latest = draftState.drafts[0]
    if (latest) await openDraft(latest.path)
    return true
  } catch {
    return false
  }
}

export function draftWordCount(content: string): number {
  const cjk = (content.match(/[\u4e00-\u9fff]/g) ?? []).length
  const words = content
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word)).length
  return cjk + words
}
