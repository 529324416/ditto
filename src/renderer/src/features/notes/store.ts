import { computed, reactive, type ComputedRef } from 'vue'
import {
  NOTES_CANVAS_EXTENSION,
  findNotesEntry,
  flattenNotesEntries,
  notesDisplayName,
  notesFileExtension,
  notesPathAncestors,
  type NotesEditorMode,
  type NotesEntry,
  type NotesFile
} from '@shared/notes'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { notify } from '@renderer/stores/notices'
import {
  NOTES_COLOR_BRIGHTNESS_DEFAULT,
  NOTES_FONT_FALLBACK_DEFAULT,
  NOTES_FONT_SIZE_DEFAULT,
  NOTES_THEME_FONT,
  NOTES_TAB_SIZE_DEFAULT,
  NOTES_TEXT_BRIGHTNESS_DEFAULT,
  clampNotesColorBrightness,
  clampNotesFontSize,
  clampNotesTextBrightness,
  normalizeNotesFontFallbacks,
  normalizeNotesFontFamily,
  normalizeNotesTabSize,
  type NotesTabSize
} from './editor-fonts'
import { emptyCanvasDocument, serializeCanvasDocument } from './canvas'
import { uniqueNotesName, notesDirectoryPaths } from './model'
import {
  createNotesFile,
  createNotesFolder,
  listNotes,
  moveNotesEntry,
  readNotes,
  removeNotesEntry,
  renameNotesEntry,
  revealNotesEntry,
  setNotesIcon,
  writeNotes
} from './repository'

export type NotesSaveState = 'idle' | 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'missing'
export type NotesOutlineSide = 'left' | 'right'

export interface NotesEditorPreferences {
  /** Body font family, or an empty string for the theme default. */
  bodyFont: string
  /** Per-glyph fallback for the body font (empty = theme stack only). */
  bodyFontFallback: string
  /** Code font family, or an empty string for the theme default. */
  codeFont: string
  /** Per-glyph fallback for the code font (empty = theme stack only). */
  codeFontFallback: string
  fontSize: number
  /** Editor text opacity percentage (30–100); lower dims note text. */
  textBrightness: number
  /** Text-colour HSL lightness control (0–100); hue is preserved. */
  colorBrightness: number
  /** Spaces inserted by Tab inside a code block. */
  tabSize: NotesTabSize
  lineHeight: number
  /** Show the WYSIWYG formatting toolbar. */
  showToolbar: boolean
  /** Enable the `/` insert menu. */
  slashMenu: boolean
}

export interface NotesState {
  entries: NotesEntry[]
  totalFiles: number
  activePath: string | null
  activeFile: NotesFile | null
  draft: string
  savedContent: string
  loading: boolean
  busy: boolean
  saveState: NotesSaveState
  error: string | null
  conflict: boolean
  missing: boolean
  mode: NotesEditorMode
  editor: NotesEditorPreferences
  treeWidth: number
  treeCollapsed: boolean
  wideMode: boolean
  outlineSide: NotesOutlineSide
  /** Hover outline is enabled per note; short notes can turn it off. */
  outlineEnabled: boolean
  expanded: string[]
  settingsOpen: boolean
  loaded: boolean
}

const LAST_FILE_KEY = 'ditto:notes:last-file'
const MODE_KEY = 'ditto:notes:mode'
const TREE_WIDTH_KEY = 'ditto:notes:tree-width'
const TREE_COLLAPSED_KEY = 'ditto:notes:tree-collapsed'
const WIDE_MODE_KEY = 'ditto:notes:wide-mode'
const OUTLINE_SIDE_KEY = 'ditto:notes:outline-side'
const OUTLINE_ENABLED_KEY = 'ditto:notes:outline-enabled'
const EXPANDED_KEY = 'ditto:notes:expanded'
const EDITOR_KEY = 'ditto:notes:editor'
const AUTOSAVE_DELAY = 800
const TREE_MIN_WIDTH = 220
const TREE_MAX_WIDTH = 440

const workspace = useWorkspaceStore()

export const state = reactive<NotesState>({
  entries: [],
  totalFiles: 0,
  activePath: null,
  activeFile: null,
  draft: '',
  savedContent: '',
  loading: false,
  busy: false,
  saveState: 'idle',
  error: null,
  conflict: false,
  missing: false,
  mode: readMode(),
  editor: readEditorPreferences(),
  treeWidth: readTreeWidth(),
  treeCollapsed: readTreeCollapsed(),
  wideMode: readWideMode(),
  outlineSide: readOutlineSide(),
  outlineEnabled: false,
  expanded: [],
  settingsOpen: false,
  loaded: false
})

let hydrated = false
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let saveChain: Promise<boolean> = Promise.resolve(true)
let listenersRegistered = false
let loadedWorkspaceId: string | null = null

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function readMode(): NotesEditorMode {
  return storage()?.getItem(MODE_KEY) === 'source' ? 'source' : 'wysiwyg'
}

function readTreeWidth(): number {
  const raw = Number(storage()?.getItem(TREE_WIDTH_KEY))
  if (!Number.isFinite(raw)) return 280
  return Math.min(TREE_MAX_WIDTH, Math.max(TREE_MIN_WIDTH, Math.round(raw)))
}

function readTreeCollapsed(): boolean {
  return storage()?.getItem(TREE_COLLAPSED_KEY) === '1'
}

function readWideMode(): boolean {
  return storage()?.getItem(WIDE_MODE_KEY) === '1'
}

function readOutlineSide(): NotesOutlineSide {
  return storage()?.getItem(OUTLINE_SIDE_KEY) === 'left' ? 'left' : 'right'
}

function outlinePreferenceKey(path: string): string {
  return `${workspace.state.current?.id ?? 'default'}:${path}`
}

function readOutlineEnabledMap(): Record<string, boolean> {
  const raw = storage()?.getItem(OUTLINE_ENABLED_KEY)
  if (!raw) return {}
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const result: Record<string, boolean> = {}
    for (const [key, enabled] of Object.entries(value)) {
      if (typeof enabled === 'boolean') result[key] = enabled
    }
    return result
  } catch {
    return {}
  }
}

function readOutlineEnabled(path: string): boolean {
  return readOutlineEnabledMap()[outlinePreferenceKey(path)] !== false
}

function persistOutlineEnabled(path: string, enabled: boolean): void {
  const map = readOutlineEnabledMap()
  map[outlinePreferenceKey(path)] = enabled
  storage()?.setItem(OUTLINE_ENABLED_KEY, JSON.stringify(map))
}

function defaultEditorPreferences(): NotesEditorPreferences {
  return {
    bodyFont: NOTES_THEME_FONT,
    bodyFontFallback: NOTES_FONT_FALLBACK_DEFAULT,
    codeFont: NOTES_THEME_FONT,
    codeFontFallback: NOTES_FONT_FALLBACK_DEFAULT,
    fontSize: NOTES_FONT_SIZE_DEFAULT,
    textBrightness: NOTES_TEXT_BRIGHTNESS_DEFAULT,
    colorBrightness: NOTES_COLOR_BRIGHTNESS_DEFAULT,
    tabSize: NOTES_TAB_SIZE_DEFAULT,
    lineHeight: 1.78,
    showToolbar: true,
    slashMenu: true
  }
}

function readEditorPreferences(): NotesEditorPreferences {
  const fallback = defaultEditorPreferences()
  const raw = storage()?.getItem(EDITOR_KEY)
  if (!raw) return fallback
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return fallback
    const record = value as Record<string, unknown>
    return {
      bodyFont: normalizeNotesFontFamily(record.bodyFont),
      bodyFontFallback: readFontFallback(
        record,
        'bodyFontFallback',
        normalizeNotesFontFallbacks(record.fontFallbacks),
        fallback.bodyFontFallback
      ),
      codeFont: normalizeNotesFontFamily(record.codeFont),
      codeFontFallback: readFontFallback(
        record,
        'codeFontFallback',
        normalizeNotesFontFallbacks(record.fontFallbacks),
        fallback.codeFontFallback,
        1
      ),
      fontSize: clampNotesFontSize(record.fontSize),
      textBrightness: clampNotesTextBrightness(record.textBrightness),
      colorBrightness: clampNotesColorBrightness(record.colorBrightness),
      tabSize: normalizeNotesTabSize(record.tabSize),
      lineHeight: fallback.lineHeight,
      showToolbar: record.showToolbar !== false,
      slashMenu: record.slashMenu !== false
    }
  } catch {
    return fallback
  }
}

/**
 * Reads one per-role fallback slot. A pre-per-role document (the short-lived
 * shared `fontFallbacks` array) is migrated by slot: index 0 → body, index 1 →
 * code. Documents without either field keep the default family; an explicitly
 * cleared slot stays empty.
 */
function readFontFallback(
  record: Record<string, unknown>,
  key: 'bodyFontFallback' | 'codeFontFallback',
  legacy: string[],
  defaultValue: string,
  legacyIndex = 0
): string {
  if (key in record) return normalizeNotesFontFamily(record[key])
  const migrated = legacy[legacyIndex]
  return migrated ?? defaultValue
}

function persistEditorPreferences(): void {
  storage()?.setItem(EDITOR_KEY, JSON.stringify(state.editor))
}

function readExpanded(): string[] | null {
  const raw = storage()?.getItem(EXPANDED_KEY)
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return parsed.filter((value): value is string => typeof value === 'string')
  } catch {
    return null
  }
}

function persistExpanded(): void {
  storage()?.setItem(EXPANDED_KEY, JSON.stringify(state.expanded))
}

function lastFileKey(): string {
  return `${LAST_FILE_KEY}:${workspace.state.current?.id ?? 'default'}`
}

function readLastFile(): string | null {
  return storage()?.getItem(lastFileKey()) ?? null
}

function persistLastFile(path: string | null): void {
  if (path) storage()?.setItem(lastFileKey(), path)
  else storage()?.removeItem(lastFileKey())
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Notes operation failed'
}

function fail(error: unknown): void {
  const message = messageOf(error)
  state.error = message
  notify({ level: 'error', title: 'NOTES', message, source: 'NOTES' })
}

function firstFile(entries: readonly NotesEntry[]): NotesEntry | null {
  return flattenNotesEntries(entries).find((entry) => entry.kind === 'file') ?? null
}

function activeEntry(): NotesEntry | null {
  return state.activePath ? findNotesEntry(state.entries, state.activePath) : null
}

function isDirty(): boolean {
  return Boolean(state.activeFile) && state.draft !== state.savedContent
}

function scheduleSave(): void {
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null
    void saveNow()
  }, AUTOSAVE_DELAY)
}

function clearActive(): void {
  state.activePath = null
  state.activeFile = null
  state.draft = ''
  state.savedContent = ''
  state.saveState = 'idle'
  state.conflict = false
  state.missing = false
  state.outlineEnabled = false
  persistLastFile(null)
}

function setExpanded(paths: string[]): void {
  state.expanded = [...new Set(paths)]
  persistExpanded()
}

function pruneExpanded(entries: readonly NotesEntry[]): void {
  const folders = new Set(notesDirectoryPaths(entries))
  state.expanded = state.expanded.filter((path) => folders.has(path))
  persistExpanded()
}

function remapExpanded(oldPath: string, newPath: string): void {
  state.expanded = state.expanded.map((path) => {
    if (path === oldPath) return newPath
    if (path.startsWith(`${oldPath}/`)) return `${newPath}${path.slice(oldPath.length)}`
    return path
  })
  persistExpanded()
}

function expandAncestors(path: string): void {
  const ancestors = notesPathAncestors(path)
  if (!ancestors.length) return
  const next = new Set(state.expanded)
  for (const ancestor of ancestors) next.add(ancestor)
  state.expanded = [...next]
  persistExpanded()
}

export function isFolderExpanded(path: string): boolean {
  return state.expanded.includes(path)
}

export function toggleFolder(path: string): void {
  if (state.expanded.includes(path)) {
    state.expanded = state.expanded.filter((entry) => entry !== path)
  } else {
    state.expanded = [...state.expanded, path]
  }
  persistExpanded()
}

export function expandFolder(path: string): void {
  if (!path) return
  if (state.expanded.includes(path)) return
  state.expanded = [...state.expanded, path]
  persistExpanded()
}

export async function loadNote(path: string): Promise<boolean> {
  const entry = findNotesEntry(state.entries, path)
  if (!entry || entry.kind !== 'file') return false
  try {
    const file = await readNotes(path)
    state.activePath = path
    state.outlineEnabled = readOutlineEnabled(path)
    state.activeFile = file
    state.draft = file.content
    state.savedContent = file.content
    state.saveState = 'saved'
    state.conflict = false
    state.missing = false
    state.error = null
    persistLastFile(path)
    expandAncestors(path)
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function openNote(path: string): Promise<boolean> {
  if (path === state.activePath) return true
  if (isDirty()) {
    const saved = await saveNow()
    if (!saved) return false
  }
  return loadNote(path)
}

async function refreshEntries(): Promise<void> {
  const tree = await listNotes()
  state.entries = tree.entries
  state.totalFiles = tree.totalFiles
}

/**
 * Reload the tree and the active file from disk. Callers must flush pending
 * edits first; the workspace lifecycle does this before a workspace switch.
 */
export async function reloadNotesStore(): Promise<void> {
  state.loading = true
  state.error = null
  const storedExpanded = readExpanded()
  const currentWorkspaceId = workspace.state.current?.id ?? null
  const workspaceChanged = loadedWorkspaceId !== null && loadedWorkspaceId !== currentWorkspaceId
  try {
    await refreshEntries()
    if (storedExpanded === null) {
      setExpanded(notesDirectoryPaths(state.entries))
    } else {
      const folders = new Set(notesDirectoryPaths(state.entries))
      setExpanded(storedExpanded.filter((path) => folders.has(path)))
    }

    const current =
      !workspaceChanged && state.activePath
        ? findNotesEntry(state.entries, state.activePath)
        : null
    let nextPath: string | null = null
    if (current?.kind === 'file') nextPath = current.path
    else {
      const last = readLastFile()
      const lastEntry = last ? findNotesEntry(state.entries, last) : null
      nextPath = lastEntry?.kind === 'file' ? lastEntry.path : (firstFile(state.entries)?.path ?? null)
    }

    if (nextPath) {
      await loadNote(nextPath)
    } else {
      clearActive()
    }
    loadedWorkspaceId = currentWorkspaceId
    state.loaded = true
  } catch (error) {
    fail(error)
    state.loaded = true
  } finally {
    state.loading = false
  }
}

export async function hydrateNotesStore(): Promise<void> {
  registerListeners()
  if (hydrated) {
    // Do not throw away an unresolved local draft by re-reading the file.
    if (state.conflict || state.missing) return
    // A previous view may have unmounted while its debounced save was pending.
    await flushNotesStore()
    await reloadNotesStore()
    return
  }
  hydrated = true
  await reloadNotesStore()
}

/** Workspace lifecycle uses this so an unused Notes module never touches disk. */
export function isNotesStoreHydrated(): boolean {
  return hydrated
}

/**
 * A conflict/missing draft must be resolved before leaving the workspace;
 * otherwise the local text would be replaced by another workspace's file.
 */
export function hasNotesUnresolvedConflict(): boolean {
  return state.conflict || state.missing
}

export async function refreshNotesStore(): Promise<boolean> {
  if (state.conflict || state.missing) return false
  const flushed = await flushNotesStore()
  if (!flushed) return false
  await reloadNotesStore()
  return true
}

export async function flushNotesStore(): Promise<boolean> {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
  if (!isDirty()) return true
  return saveNow()
}

export function saveNow(): Promise<boolean> {
  if (autosaveTimer) {
    clearTimeout(autosaveTimer)
    autosaveTimer = null
  }
  saveChain = saveChain.then(() => performSave()).catch(() => false)
  return saveChain
}

async function performSave(): Promise<boolean> {
  const path = state.activePath
  const file = state.activeFile
  if (!path || !file) return true
  if (state.conflict || state.missing) return false
  const content = state.draft
  if (content === state.savedContent) {
    state.saveState = 'saved'
    return true
  }

  state.saveState = 'saving'
  state.error = null
  try {
    const result = await writeNotes(path, content, file.mtimeMs)
    if (state.activePath !== path) return result.status === 'saved'

    if (result.status === 'saved' && result.file) {
      state.activeFile = result.file
      state.savedContent = content
      state.conflict = false
      state.missing = false
      if (state.draft === content) {
        state.saveState = 'saved'
      } else {
        state.saveState = 'dirty'
        scheduleSave()
      }
      return true
    }

    if (result.status === 'conflict') {
      state.conflict = true
      state.missing = false
      state.saveState = 'conflict'
      notify({
        level: 'warning',
        title: 'NOTE CHANGED ON DISK',
        message: 'Reload it or overwrite the external change.',
        source: 'NOTES'
      })
      return false
    }

    state.missing = true
    state.conflict = false
    state.saveState = 'missing'
    notify({
      level: 'warning',
      title: 'NOTE NO LONGER EXISTS',
      message: 'The file was removed outside Ditto. Recreate it or discard the draft.',
      source: 'NOTES'
    })
    return false
  } catch (error) {
    state.saveState = 'error'
    fail(error)
    return false
  }
}

export function updateDraft(content: string): void {
  if (!state.activeFile) return
  state.draft = content
  if (content === state.savedContent) {
    state.saveState = 'saved'
    if (autosaveTimer) {
      clearTimeout(autosaveTimer)
      autosaveTimer = null
    }
    return
  }
  if (state.conflict) {
    state.saveState = 'conflict'
    return
  }
  if (state.missing) {
    state.saveState = 'missing'
    return
  }
  state.saveState = 'dirty'
  scheduleSave()
}

export async function reloadConflictingNote(): Promise<boolean> {
  if (!state.activePath) return false
  try {
    const file = await readNotes(state.activePath)
    state.activeFile = file
    state.draft = file.content
    state.savedContent = file.content
    state.conflict = false
    state.missing = false
    state.saveState = 'saved'
    notify({ level: 'info', title: 'NOTE RELOADED', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function overwriteConflictingNote(): Promise<boolean> {
  if (!state.activePath) return false
  try {
    const result = await writeNotes(state.activePath, state.draft, null)
    if (result.status !== 'saved' || !result.file) return false
    state.activeFile = result.file
    state.savedContent = state.draft
    state.conflict = false
    state.missing = false
    state.saveState = 'saved'
    notify({ level: 'success', title: 'NOTE SAVED', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function recreateMissingNote(): Promise<boolean> {
  if (!state.activePath) return false
  try {
    const result = await writeNotes(state.activePath, state.draft, null)
    if (result.status !== 'saved' || !result.file) return false
    state.activeFile = result.file
    state.savedContent = state.draft
    state.missing = false
    state.saveState = 'saved'
    await refreshEntries()
    notify({ level: 'success', title: 'NOTE RECREATED', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function discardMissingNote(): Promise<void> {
  state.missing = false
  state.conflict = false
  clearActive()
  await reloadNotesStore()
}

export async function createNote(parentPath: string, name: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await createNotesFile(parentPath, name)
    await refreshEntries()
    pruneExpanded(state.entries)
    expandFolder(parentPath)
    await openNote(entry.path)
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

function ensureCanvasFileName(name: string): string {
  const trimmed = name.trim()
  if (notesFileExtension(trimmed) === NOTES_CANVAS_EXTENSION) return trimmed
  const base = notesFileExtension(trimmed)
    ? trimmed.slice(0, -notesFileExtension(trimmed)!.length)
    : trimmed
  return `${base}${NOTES_CANVAS_EXTENSION}`
}

/**
 * Creates an empty JSON Canvas document and opens it. The seed is written
 * immediately so a canvas never exists on disk as an unparsable empty file.
 */
export async function createCanvas(parentPath: string, name: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await createNotesFile(parentPath, ensureCanvasFileName(name))
    await refreshEntries()
    pruneExpanded(state.entries)
    expandFolder(parentPath)
    await openNote(entry.path)
    updateDraft(serializeCanvasDocument(emptyCanvasDocument()))
    await saveNow()
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

export async function createFolder(parentPath: string, name: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await createNotesFolder(parentPath, name)
    await refreshEntries()
    pruneExpanded(state.entries)
    expandFolder(parentPath)
    expandFolder(entry.path)
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

export async function renameEntry(path: string, nextName: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await renameNotesEntry(path, nextName)
    const active = state.activePath
    await refreshEntries()
    remapExpanded(path, entry.path)
    pruneExpanded(state.entries)
    if (active === path) {
      await loadNote(entry.path)
    } else if (active?.startsWith(`${path}/`)) {
      await loadNote(`${entry.path}${active.slice(path.length)}`)
    }
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

export async function moveEntry(path: string, targetFolder: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await moveNotesEntry(path, targetFolder)
    const active = state.activePath
    await refreshEntries()
    remapExpanded(path, entry.path)
    pruneExpanded(state.entries)
    expandFolder(targetFolder)
    if (active === path) {
      await loadNote(entry.path)
    } else if (active?.startsWith(`${path}/`)) {
      await loadNote(`${entry.path}${active.slice(path.length)}`)
    }
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

export async function removeEntry(path: string): Promise<boolean> {
  if (!(await flushNotesStore())) return false
  state.busy = true
  state.error = null
  try {
    const active = state.activePath
    const removesActive = active === path || Boolean(active?.startsWith(`${path}/`))
    await removeNotesEntry(path)
    if (removesActive) clearActive()
    await refreshEntries()
    pruneExpanded(state.entries)
    const next = firstFile(state.entries)
    if (!state.activePath && next) await loadNote(next.path)
    notify({ level: 'info', title: 'MOVED TO RECYCLE BIN', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function setEntryIcon(
  path: string,
  iconId: string | null
): Promise<boolean> {
  state.busy = true
  state.error = null
  try {
    const entry = await setNotesIcon(path, iconId)
    const current = findNotesEntry(state.entries, path)
    if (current) current.iconId = entry.iconId
    return true
  } catch (error) {
    fail(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function revealEntry(path: string): Promise<boolean> {
  try {
    await revealNotesEntry(path)
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export function suggestNoteName(parentPath = ''): string {
  return uniqueNotesName(state.entries, parentPath, 'Untitled', 'file')
}

export function suggestFolderName(parentPath = ''): string {
  return uniqueNotesName(state.entries, parentPath, 'New Folder', 'folder')
}

export function noteName(path: string | null): string {
  if (!path) return ''
  return notesDisplayName(path.split('/').pop() ?? path)
}

export function setMode(mode: NotesEditorMode): void {
  state.mode = mode
  storage()?.setItem(MODE_KEY, mode)
}

export function setEditorBodyFont(family: string): void {
  state.editor.bodyFont = normalizeNotesFontFamily(family)
  persistEditorPreferences()
}

export function setEditorBodyFontFallback(family: string): void {
  state.editor.bodyFontFallback = normalizeNotesFontFamily(family)
  persistEditorPreferences()
}

export function setEditorCodeFont(family: string): void {
  state.editor.codeFont = normalizeNotesFontFamily(family)
  persistEditorPreferences()
}

export function setEditorCodeFontFallback(family: string): void {
  state.editor.codeFontFallback = normalizeNotesFontFamily(family)
  persistEditorPreferences()
}

export function setEditorFontSize(size: number): void {
  state.editor.fontSize = clampNotesFontSize(size)
  persistEditorPreferences()
}

export function setEditorTextBrightness(brightness: number): void {
  state.editor.textBrightness = clampNotesTextBrightness(brightness)
  persistEditorPreferences()
}

export function setEditorColorBrightness(brightness: number): void {
  state.editor.colorBrightness = clampNotesColorBrightness(brightness)
  persistEditorPreferences()
}

export function setEditorTabSize(size: number): void {
  state.editor.tabSize = normalizeNotesTabSize(size)
  persistEditorPreferences()
}

export function setEditorShowToolbar(show: boolean): void {
  state.editor.showToolbar = Boolean(show)
  persistEditorPreferences()
}

export function setEditorSlashMenu(enabled: boolean): void {
  state.editor.slashMenu = Boolean(enabled)
  persistEditorPreferences()
}

export function resetEditorPreferences(): void {
  state.editor = defaultEditorPreferences()
  persistEditorPreferences()
}

export function toggleTreeCollapsed(): void {
  state.treeCollapsed = !state.treeCollapsed
  storage()?.setItem(TREE_COLLAPSED_KEY, state.treeCollapsed ? '1' : '0')
}

export function toggleWideMode(): void {
  state.wideMode = !state.wideMode
  storage()?.setItem(WIDE_MODE_KEY, state.wideMode ? '1' : '0')
}

export function setOutlineSide(side: NotesOutlineSide): void {
  if (side !== 'left' && side !== 'right') return
  state.outlineSide = side
  storage()?.setItem(OUTLINE_SIDE_KEY, side)
}

export function toggleOutlineEnabled(): void {
  if (!state.activePath) return
  state.outlineEnabled = !state.outlineEnabled
  persistOutlineEnabled(state.activePath, state.outlineEnabled)
}

export function setTreeWidth(width: number): void {
  state.treeWidth = Math.min(TREE_MAX_WIDTH, Math.max(TREE_MIN_WIDTH, Math.round(width)))
  storage()?.setItem(TREE_WIDTH_KEY, String(state.treeWidth))
}

export function openNotesSettings(): void {
  state.settingsOpen = true
}

export function closeNotesSettings(): void {
  state.settingsOpen = false
}

function registerListeners(): void {
  if (listenersRegistered) return
  listenersRegistered = true
  const flush = (): void => {
    void flushNotesStore()
  }
  window.addEventListener('beforeunload', flush)
  window.addEventListener('blur', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
}

export function useNotesStore(): {
  state: NotesState
  activeEntry: ComputedRef<NotesEntry | null>
  isDirty: ComputedRef<boolean>
} {
  return {
    state,
    activeEntry: computed(() => activeEntry()),
    isDirty: computed(() => isDirty())
  }
}
