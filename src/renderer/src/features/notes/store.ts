import { computed, reactive, type ComputedRef } from 'vue'
import { flattenFilesEntries } from '@shared/files'
import { listFilesNames } from '@renderer/features/files/repository'
import {
  NOTES_CANVAS_EXTENSION,
  NOTES_TIMELINE_EXTENSION,
  findNotesEntry,
  flattenNotesEntries,
  isNotesCanvasPath,
  isNotesTimelinePath,
  notesDisplayName,
  notesFileExtension,
  notesParentPath,
  notesPathAncestors,
  notesPdfRefIdFromPath,
  normalizeNotesPath,
  notesFileKind,
  type NotesEditorMode,
  type NotesEntry,
  type NotesFile,
  type NotesPdfRef
} from '@shared/notes'
import {
  normalizeNotesTags,
  readNotesJsonTags,
  writeNotesJsonTags
} from '@shared/notes-tags'
import {
  readNotesFrontmatterTags,
  splitNotesFrontmatter,
  writeNotesFrontmatterTags
} from '@shared/notes-frontmatter'
import {
  NOTES_COLLECTION_DEFAULT_MODE,
  NOTES_COLLECTION_MAX_DEPTH,
  sanitizeNotesCollectionMode,
  sanitizeNotesCollectionRails,
  sanitizeNotesCollectionSource,
  type NotesCollectionMode,
  type NotesCollectionSource
} from './collection-model'
import { invalidateNotesCollectionContentCache } from './collection-cache'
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
import { createDefaultTimelineDocument, serializeTimelineDocument } from './timeline'
import { uniqueNotesName, notesDirectoryPaths, notesPdfRefEntry } from './model'
import { remapViewTemplatePaths } from './view-templates'
import type {
  NotesComment,
  NotesCommentInput,
  NotesCommentPatch
} from '@shared/notes-comments'
import {
  addNotesComment,
  addNotesPdfRef,
  createNotesFile,
  createNotesFolder,
  listNotes,
  moveNotesEntry,
  readNotes,
  readNotesComments,
  removeNotesEntry,
  removeNotesComment,
  removeNotesPdfRef,
  renameNotesEntry,
  revealNotesEntry,
  setNotesCollectionFolder,
  setNotesIcon,
  updateNotesComment,
  updateNotesPdfRef,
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
  /** Per-glyph fallback for the code font. */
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

/**
 * One open document. The buffer lives here, not on the tab, so the same file can
 * later be shown in two panes without two competing drafts. PDF documents are
 * read-only views onto a Files blob and carry no buffer.
 */
export type NotesDocumentKind = 'markdown' | 'canvas' | 'timeline' | 'pdf'

export interface NotesDocument {
  /** Stable key: the notes-relative path, or `pdf:<fileId>` for a PDF. */
  id: string
  kind: NotesDocumentKind
  /** Notes-relative path; empty for a PDF document. */
  path: string
  /** Files blob id for PDF documents, null otherwise. */
  fileId: string | null
  /** Display title (notes file name, or the Files file name for a PDF). */
  title: string
  file: NotesFile | null
  draft: string
  savedContent: string
  saveState: NotesSaveState
  conflict: boolean
  missing: boolean
  error: string | null
  /** Markdown annotations loaded from the hidden comment sidecar. */
  comments: NotesComment[]
  /** Whether this note's annotation rail is shown. */
  commentsVisible: boolean
  /** False until the file has been read (restored tabs load lazily). */
  loaded: boolean
}

/**
 * A panel shows exactly one document. Notes can show several panels side by
 * side; there is no tab strip, but the internal record keeps the old field
 * names so the document lifecycle code stays shared.
 */
export type NotesPaneId = 'a' | 'b'
export type NotesLayout = 'single' | 'split'

export interface NotesPanel {
  id: string
  documentId: string | null
  /** Temporary per-panel editor mode; null follows the global default. */
  modeOverride: NotesEditorMode | null
  /** A folder/tag card rail shown inside this panel, or null. */
  collection: NotesCollectionSource | null
  /** A = open child folder rails, B = browse inside the current rail. */
  collectionMode: NotesCollectionMode
  /** Nested folder rails to the right of the root rail (max depth 6). */
  collectionRails: string[]
}

/** Internal storage record for one panel (historically a "tab"). */
export interface NotesTab extends Omit<NotesPanel, 'documentId'> {
  documentId: string
  paneId: NotesPaneId
  /** Kept for migration compatibility; panels never use a preview slot. */
  preview: boolean
}

export interface NotesState {
  entries: NotesEntry[]
  /** Virtual PDF references from the notes metadata, shown in the file tree. */
  pdfRefs: NotesPdfRef[]
  collectionFolders: string[]
  totalFiles: number
  readonly activeDocumentId: string | null
  readonly activePath: string | null
  readonly activeFile: NotesFile | null
  readonly draft: string
  readonly savedContent: string
  loading: boolean
  busy: boolean
  readonly saveState: NotesSaveState
  error: string | null
  readonly conflict: boolean
  readonly missing: boolean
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
  collectionRevision: number
}

interface PersistedNotesPanel {
  /** Notes-relative path for markdown / canvas documents. */
  path?: string
  /** Files blob id for PDF documents. */
  fileId?: string
  /** Collection rail source for this panel. */
  collection?: NotesCollectionSource
  /** A = recursive nested rails, B = current-rail browsing. */
  collectionMode?: NotesCollectionMode
  /** Nested child folder rails. */
  collectionRails?: string[]
}

/** Alias kept for the persistence helpers written against the tab shell. */
type PersistedNotesTab = PersistedNotesPanel

interface PersistedNotesWorkspace {
  version: 4
  panels: PersistedNotesPanel[]
  active: number
}

const LAST_FILE_KEY = 'ditto:notes:last-file'
const WORKSPACE_TABS_KEY = 'ditto:notes:workspace'
const MODE_KEY = 'ditto:notes:mode'
const TREE_WIDTH_KEY = 'ditto:notes:tree-width'
const TREE_COLLAPSED_KEY = 'ditto:notes:tree-collapsed'
const WIDE_MODE_KEY = 'ditto:notes:wide-mode'
const OUTLINE_SIDE_KEY = 'ditto:notes:outline-side'
const OUTLINE_ENABLED_KEY = 'ditto:notes:outline-enabled'
const COMMENTS_VISIBLE_KEY = 'ditto:notes:comments-visible'
const EXPANDED_KEY = 'ditto:notes:expanded'
const EDITOR_KEY = 'ditto:notes:editor'
const AUTOSAVE_DELAY = 800
const TREE_MIN_WIDTH = 220
const TREE_MAX_WIDTH = 440
/** Hard cap on side-by-side panels. Bounds memory and AI context. */
export const NOTES_TAB_LIMIT = 4

const workspace = useWorkspaceStore()

/**
 * The external Notes browser window shares the Notes module store code but must
 * not read or overwrite the main window's open panel layout or last-file pointer.
 * It keeps one panel of its own under a window-only localStorage key.
 */
let scopedToPanelWindow = false

export function configureNotesPanelWindowScope(): void {
  scopedToPanelWindow = true
}

/** Open documents, keyed by `NotesDocument.id`. */
const documents = reactive<Record<string, NotesDocument>>({})
/**
 * Tabs and panes. `layout` decides whether pane B is visible; tab order is the
 * order in `tabs` (per-pane order is that array filtered by `paneId`).
 */
const workspaceTabs = reactive<{
  tabs: NotesTab[]
  panes: Record<NotesPaneId, { activeId: string | null }>
  layout: NotesLayout
  activePaneId: NotesPaneId
  paneWidths: [number, number]
}>({
  tabs: [],
  panes: { a: { activeId: null }, b: { activeId: null } },
  layout: 'single',
  activePaneId: 'a',
  paneWidths: [0.5, 0.5]
})

let tabSeq = 0

function nextTabId(path: string): string {
  tabSeq += 1
  return `${tabSeq}:${path}`
}

export function paneTabs(paneId: NotesPaneId): NotesTab[] {
  return workspaceTabs.tabs.filter((tab) => tab.paneId === paneId)
}

export function paneActiveId(paneId: NotesPaneId): string | null {
  return workspaceTabs.panes[paneId].activeId
}

function paneActiveTab(paneId: NotesPaneId): NotesTab | null {
  const activeId = workspaceTabs.panes[paneId].activeId
  if (!activeId) return null
  return workspaceTabs.tabs.find((tab) => tab.id === activeId && tab.paneId === paneId) ?? null
}

function activeTab(): NotesTab | null {
  return paneActiveTab(workspaceTabs.activePaneId)
}

function activeDocument(): NotesDocument | null {
  const tab = activeTab()
  return tab ? (documents[tab.documentId] ?? null) : null
}

function documentOf(tab: NotesTab): NotesDocument | null {
  return documents[tab.documentId] ?? null
}

function markdownKindOf(path: string): NotesDocumentKind {
  if (isNotesCanvasPath(path)) return 'canvas'
  if (isNotesTimelinePath(path)) return 'timeline'
  return 'markdown'
}

function ensureDocumentShell(path: string): NotesDocument {
  const existing = documents[path]
  if (existing) return existing
  const doc: NotesDocument = {
    id: path,
    kind: markdownKindOf(path),
    path,
    fileId: null,
    title: noteName(path),
    file: null,
    draft: '',
    savedContent: '',
    saveState: 'idle',
    conflict: false,
    missing: false,
    error: null,
    comments: [],
    commentsVisible: false,
    loaded: false
  }
  documents[path] = doc
  return doc
}

/** Document id for a Files-backed PDF tab. */
export function pdfDocumentId(fileId: string): string {
  return `pdf:${fileId}`
}

/** Creates (or returns) the read-only document for a PDF blob. */
function ensurePdfDocument(fileId: string, title: string): NotesDocument {
  const id = pdfDocumentId(fileId)
  const existing = documents[id]
  if (existing) {
    if (title) existing.title = title
    existing.loaded = true
    return existing
  }
  const doc: NotesDocument = {
    id,
    kind: 'pdf',
    path: '',
    fileId,
    title,
    file: null,
    draft: '',
    savedContent: '',
    saveState: 'idle',
    conflict: false,
    missing: false,
    error: null,
    comments: [],
    commentsVisible: false,
    loaded: true
  }
  documents[id] = doc
  return doc
}

function tabsForDocument(documentId: string): NotesTab[] {
  return workspaceTabs.tabs.filter((tab) => tab.documentId === documentId)
}

function dropDocumentIfOrphaned(documentId: string): void {
  if (tabsForDocument(documentId).length > 0) return
  clearSaveTimer(documentId)
  delete documents[documentId]
}

function workspaceTabsKey(): string {
  const key = `${WORKSPACE_TABS_KEY}:${workspace.state.current?.id ?? 'default'}`
  return scopedToPanelWindow ? `${key}:panel` : key
}

function readPersistedEntry(value: unknown): PersistedNotesPanel | null {
  const record = (value ?? {}) as Record<string, unknown>
  const collection = sanitizeNotesCollectionSource(record.collection) ?? undefined
  const collectionMode = sanitizeNotesCollectionMode(record.collectionMode)
  const collectionRails = sanitizeNotesCollectionRails(record.collectionRails)
  const extra = {
    ...(collection ? { collection } : {}),
    ...(collectionMode !== NOTES_COLLECTION_DEFAULT_MODE ? { collectionMode } : {}),
    ...(collectionRails.length ? { collectionRails } : {})
  }
  if (typeof record.fileId === 'string' && record.fileId.trim()) {
    return { fileId: record.fileId, ...extra }
  }
  if (typeof record.path === 'string' && record.path) {
    return { path: record.path, ...extra }
  }
  return null
}

/**
 * Reads the panel list. Version 4 is the panel shell; versions 1–3 stored tabs
 * (v2/v3 optionally in two panes) and are flattened into panels on read.
 */
function readTabsWorkspace(): PersistedNotesWorkspace | null {
  const raw = storage()?.getItem(workspaceTabsKey())
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const version = parsed.version

    if (version === 4) {
      const panels = Array.isArray(parsed.panels)
        ? parsed.panels
            .map(readPersistedEntry)
            .filter((entry): entry is PersistedNotesPanel => entry !== null)
        : []
      const active =
        typeof parsed.active === 'number' && parsed.active >= 0
          ? Math.min(Math.floor(parsed.active), Math.max(0, panels.length - 1))
          : 0
      return { version: 4, panels, active }
    }

    if (version === 3) {
      const panes = (parsed.panes ?? {}) as Record<string, unknown>
      const panels: PersistedNotesPanel[] = []
      for (const key of ['a', 'b']) {
        const pane = (panes[key] ?? {}) as Record<string, unknown>
        if (Array.isArray(pane.tabs)) {
          for (const entry of pane.tabs) {
            const panel = readPersistedEntry(entry)
            if (panel) panels.push(panel)
          }
        }
      }
      const activePane = parsed.activePane === 'b' ? 'b' : 'a'
      const activePanes = (panes[activePane] ?? {}) as Record<string, unknown>
      const activeId =
        typeof activePanes.active === 'string' ? activePanes.active : null
      const active = activeId
        ? Math.max(
            0,
            panels.findIndex((panel) =>
              activeId.startsWith('pdf:')
                ? panel.fileId === activeId.slice(4)
                : panel.path === activeId
            )
          )
        : 0
      return { version: 4, panels, active }
    }

    if ((version === 1 || version === 2) && Array.isArray(parsed.tabs)) {
      const panels = parsed.tabs
        .filter((path): path is string => typeof path === 'string' && Boolean(path))
        .map((path) => ({ path }))
      const activeId = typeof parsed.active === 'string' ? parsed.active : null
      const active = activeId
        ? Math.max(
            0,
            panels.findIndex((panel) => panel.path === activeId)
          )
        : 0
      return { version: 4, panels, active }
    }
    return null
  } catch {
    return null
  }
}

function persistTabEntry(tab: NotesTab): PersistedNotesTab {
  const doc = documents[tab.documentId]
  const extra = {
    ...(tab.collection ? { collection: tab.collection } : {}),
    ...(tab.collectionMode !== NOTES_COLLECTION_DEFAULT_MODE
      ? { collectionMode: tab.collectionMode }
      : {}),
    ...(tab.collectionRails.length ? { collectionRails: tab.collectionRails } : {})
  }
  if (doc?.kind === 'pdf' && doc.fileId) {
    return { fileId: doc.fileId, ...extra }
  }
  return {
    path: tab.documentId,
    ...extra
  }
}

function persistTabsWorkspace(): void {
  const panels = paneTabs('a')
  const activeIndex = panels.findIndex((tab) => tab.id === paneActiveId('a'))
  const data: PersistedNotesWorkspace = {
    version: 4,
    panels: panels.map(persistTabEntry),
    active: activeIndex >= 0 ? activeIndex : 0
  }
  storage()?.setItem(workspaceTabsKey(), JSON.stringify(data))
}

export const state = reactive(createState())

function createState(): NotesState {
  return {
    entries: [],
    pdfRefs: [],
    collectionFolders: [],
    totalFiles: 0,
    loading: false,
    busy: false,
    error: null,
    mode: readMode(),
    editor: readEditorPreferences(),
    treeWidth: readTreeWidth(),
    treeCollapsed: readTreeCollapsed(),
    wideMode: readWideMode(),
    outlineSide: readOutlineSide(),
    outlineEnabled: false,
    expanded: [],
    settingsOpen: false,
    loaded: false,
    collectionRevision: 0,
    get activeDocumentId(): string | null {
      return activeTab()?.documentId ?? null
    },
    get activePath(): string | null {
      const current = activeTab()
      if (!current) return null
      const doc = documents[current.documentId]
      return doc?.kind === 'pdf' ? null : current.documentId
    },
    get activeFile(): NotesFile | null {
      return activeDocument()?.file ?? null
    },
    get draft(): string {
      return activeDocument()?.draft ?? ''
    },
    get savedContent(): string {
      return activeDocument()?.savedContent ?? ''
    },
    get saveState(): NotesSaveState {
      return activeDocument()?.saveState ?? 'idle'
    },
    get conflict(): boolean {
      return activeDocument()?.conflict ?? false
    },
    get missing(): boolean {
      return activeDocument()?.missing ?? false
    }
  }
}

let hydrated = false
let saveChain: Promise<boolean> = Promise.resolve(true)
const autosaveTimers = new Map<string, ReturnType<typeof setTimeout>>()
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
  return `${OUTLINE_ENABLED_KEY}:${path}`
}

function readOutlineEnabledMap(): Record<string, boolean> {
  const raw = storage()?.getItem(OUTLINE_ENABLED_KEY)
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const map: Record<string, boolean> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'boolean') map[key] = value
    }
    return map
  } catch {
    return {}
  }
}

function readOutlineEnabled(path: string): boolean {
  return readOutlineEnabledMap()[path] ?? false
}

function persistOutlineEnabled(path: string, enabled: boolean): void {
  if (!path) return
  const map = readOutlineEnabledMap()
  if (enabled) map[path] = true
  else delete map[path]
  storage()?.setItem(OUTLINE_ENABLED_KEY, JSON.stringify(map))
}

function readCommentsVisibleMap(): Record<string, boolean> {
  const raw = storage()?.getItem(COMMENTS_VISIBLE_KEY)
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const map: Record<string, boolean> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'boolean') map[key] = value
    }
    return map
  } catch {
    return {}
  }
}

function commentsVisiblePreference(path: string): boolean | undefined {
  return readCommentsVisibleMap()[path]
}

function readCommentsVisible(path: string, hasComments: boolean): boolean {
  return commentsVisiblePreference(path) ?? hasComments
}

function persistCommentsVisible(path: string, visible: boolean): void {
  if (!path) return
  const map = readCommentsVisibleMap()
  map[path] = visible
  storage()?.setItem(COMMENTS_VISIBLE_KEY, JSON.stringify(map))
}

function remapCommentsVisible(oldPath: string, newPath: string): void {
  const map = readCommentsVisibleMap()
  let changed = false
  for (const [path, visible] of Object.entries(map)) {
    if (path === oldPath) {
      map[newPath] = visible
      delete map[path]
      changed = true
    } else if (path.startsWith(`${oldPath}/`)) {
      map[`${newPath}${path.slice(oldPath.length)}`] = visible
      delete map[path]
      changed = true
    }
  }
  if (changed) storage()?.setItem(COMMENTS_VISIBLE_KEY, JSON.stringify(map))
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
  const key = `${LAST_FILE_KEY}:${workspace.state.current?.id ?? 'default'}`
  return scopedToPanelWindow ? `${key}:panel` : key
}

function readLastFile(): string | null {
  const scoped = storage()?.getItem(lastFileKey()) ?? null
  if (scoped || !scopedToPanelWindow) return scoped
  // First open: start from the note the main Notes view last used.
  return storage()?.getItem(`${LAST_FILE_KEY}:${workspace.state.current?.id ?? 'default'}`) ?? null
}

function persistLastFile(path: string | null): void {
  // A PDF is not part of the notes tree; keep the fallback on real notes.
  if (path && path.startsWith('pdf:')) return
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
  const path = state.activePath
  return path ? findNotesEntry(state.entries, path) : null
}

function isDirty(): boolean {
  const doc = activeDocument()
  return Boolean(doc?.file) && doc!.draft !== doc!.savedContent
}

function isDocumentDirty(doc: NotesDocument): boolean {
  return Boolean(doc.file) && doc.draft !== doc.savedContent
}

function syncOutlinePreference(): void {
  const path = state.activePath
  state.outlineEnabled = path ? readOutlineEnabled(path) : false
}

function clearSaveTimer(documentId: string): void {
  const timer = autosaveTimers.get(documentId)
  if (timer) {
    clearTimeout(timer)
    autosaveTimers.delete(documentId)
  }
}

function scheduleSave(documentId: string): void {
  clearSaveTimer(documentId)
  autosaveTimers.set(
    documentId,
    setTimeout(() => {
      autosaveTimers.delete(documentId)
      void saveDocumentNow(documentId)
    }, AUTOSAVE_DELAY)
  )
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

async function readDocumentInto(path: string): Promise<boolean> {
  try {
    const file = await readNotes(path)
    const doc = ensureDocumentShell(path)
    doc.kind = markdownKindOf(path)
    doc.title = noteName(path)
    doc.file = file
    doc.draft = file.content
    doc.savedContent = file.content
    doc.saveState = 'saved'
    doc.conflict = false
    doc.missing = false
    doc.error = null
    if (doc.kind === 'markdown') {
      try {
        doc.comments = await readNotesComments(path)
      } catch (error) {
        console.warn('[ditto] notes comments could not be read', error)
        doc.comments = []
      }
      doc.commentsVisible = readCommentsVisible(path, doc.comments.length > 0)
    } else {
      doc.comments = []
      doc.commentsVisible = false
    }
    doc.loaded = true
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

async function ensureDocumentLoaded(documentId: string): Promise<boolean> {
  const doc = documents[documentId]
  if (doc?.loaded) return true
  if (documentId.startsWith('pdf:')) return false
  return readDocumentInto(documentId)
}

async function dismissDocument(documentId: string): Promise<void> {
  const doc = documents[documentId]
  if (doc) {
    doc.draft = ''
    doc.savedContent = ''
    doc.saveState = 'idle'
    doc.conflict = false
    doc.missing = false
    doc.error = null
    doc.loaded = false
  }
}

/** Loads a note into the active preview tab. Kept for callers of the old API. */
export async function loadNote(path: string): Promise<boolean> {
  return openNote(path)
}

export interface OpenNoteOptions {
  /** Open the document in a new side-by-side panel. */
  newPanel?: boolean
  /** Panel index for a new panel; ignored when the focused panel is replaced. */
  insertIndex?: number
  /** Keep the panel's collection rail; normal tree / search opens clear it. */
  keepCollection?: boolean
}

/**
 * Opens a document in the focused panel (replacing its current one) or in a new
 * panel. The previous document is always flushed first, so switching never
 * drops a draft.
 */
async function openDocumentPanel(
  documentId: string,
  options: OpenNoteOptions,
  ensureLoaded: () => Promise<boolean>,
  afterOpen?: () => void
): Promise<boolean> {
  if (!(await flushActiveDocument())) return false
  const current = activeTab()

  if (!options.newPanel && current) {
    if (!(await ensureLoaded())) return false
    const previousId = current.documentId
    if (previousId !== documentId) {
      const previous = documents[previousId]
      if (previous && isDocumentDirty(previous) && !(await saveDocumentIfDirty(previousId))) {
        return false
      }
      current.documentId = documentId
      current.modeOverride = null
      current.preview = false
      if (!options.keepCollection) {
        current.collection = null
        current.collectionRails = []
      }
      dropDocumentIfOrphaned(previousId)
    }
    workspaceTabs.panes.a.activeId = current.id
    workspaceTabs.activePaneId = 'a'
    afterOpen?.()
    persistTabsWorkspace()
    syncOutlinePreference()
    return true
  }

  if (!canAddTab()) {
    notifyTabLimit()
    return false
  }
  if (!(await ensureLoaded())) return false

  const tab: NotesTab = {
    id: nextTabId(documentId),
    documentId,
    paneId: 'a',
    preview: false,
    modeOverride: null,
    collection: null,
    collectionMode: NOTES_COLLECTION_DEFAULT_MODE,
    collectionRails: []
  }
  const requested = options.insertIndex
  const index =
    typeof requested === 'number'
      ? Math.max(0, Math.min(workspaceTabs.tabs.length, requested))
      : workspaceTabs.tabs.length
  workspaceTabs.tabs.splice(index, 0, tab)
  workspaceTabs.panes.a.activeId = tab.id
  workspaceTabs.activePaneId = 'a'
  afterOpen?.()
  persistTabsWorkspace()
  syncOutlinePreference()
  return true
}

/** Opens a note in the focused panel, or in a new panel with `newPanel`. */
export async function openNote(
  path: string,
  options: OpenNoteOptions = {}
): Promise<boolean> {
  const entry = findNotesEntry(state.entries, path)
  if (!entry || entry.kind !== 'file') return false
  return openDocumentPanel(
    path,
    options,
    () => ensureDocumentLoaded(path),
    () => {
      expandAncestors(path)
      persistLastFile(path)
    }
  )
}

/**
 * Opens a Files-backed PDF in a Notes panel. The PDF is read-only and never
 * enters the notes tree; it is addressed by its content-addressed Files id.
 */
export async function openPdf(
  fileId: string,
  title: string,
  options: OpenNoteOptions = {}
): Promise<boolean> {
  if (!fileId) return false
  const name = title || 'PDF'
  ensurePdfDocument(fileId, name)
  return openDocumentPanel(pdfDocumentId(fileId), options, async () => true)
}

/** Marks a folder as a collection / removes the marker. */
export async function setFolderCollection(
  path: string,
  enabled: boolean
): Promise<boolean> {
  state.busy = true
  state.error = null
  try {
    state.collectionFolders = await setNotesCollectionFolder(path, enabled)
    state.collectionRevision += 1
    return true
  } catch (error) {
    fail(error)
    return false
  } finally {
    state.busy = false
  }
}

export function isCollectionFolder(path: string): boolean {
  return state.collectionFolders.includes(path)
}

/**
 * Attaches a collection rail to the focused panel. The current document is
 * kept when one is already open; a rail never replaces documents by itself.
 */
export async function openCollection(
  source: NotesCollectionSource,
  options: { newPanel?: boolean } = {}
): Promise<boolean> {
  const safe = sanitizeNotesCollectionSource(source)
  if (!safe) return false
  if (safe.kind === 'folder' && safe.path) {
    const folder = findNotesEntry(state.entries, safe.path)
    if (!folder || folder.kind !== 'folder') return false
  }

  if (options.newPanel) {
    const current = activeTab()
    if (current) {
      if (!(await flushActiveDocument())) return false
      if (!canAddTab()) {
        notifyTabLimit()
        return false
      }
      if (!(await ensureDocumentLoaded(current.documentId))) return false
      const tab: NotesTab = {
        id: nextTabId(current.documentId),
        documentId: current.documentId,
        paneId: 'a',
        preview: false,
        modeOverride: null,
        collection: safe,
        collectionMode: current.collectionMode,
        collectionRails: []
      }
      workspaceTabs.tabs.push(tab)
      workspaceTabs.panes.a.activeId = tab.id
      workspaceTabs.activePaneId = 'a'
      state.collectionRevision += 1
      persistTabsWorkspace()
      return true
    }
  }

  if (!activeTab()) {
    const fallback = firstFile(state.entries)
    if (!fallback) {
      notify({
        level: 'info',
        title: 'NO DOCUMENTS',
        message: 'Create a note before opening a collection.',
        source: 'NOTES'
      })
      return false
    }
    if (!(await openNote(fallback.path))) return false
  }
  const current = activeTab()
  if (!current) return false
  current.collection = safe
  current.collectionRails = []
  workspaceTabs.activePaneId = 'a'
  state.collectionRevision += 1
  persistTabsWorkspace()
  return true
}

/** Replaces one panel's collection source (subfolder navigation / tag chips). */
export function setPanelCollectionSource(
  panelId: string,
  source: NotesCollectionSource | null
): boolean {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab) return false
  if (source) {
    const safe = sanitizeNotesCollectionSource(source)
    if (!safe) return false
    tab.collection = safe
  } else {
    tab.collection = null
  }
  tab.collectionRails = []
  state.collectionRevision += 1
  persistTabsWorkspace()
  return true
}

export function closePanelCollection(panelId: string): void {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab || !tab.collection) return
  tab.collection = null
  tab.collectionRails = []
  state.collectionRevision += 1
  persistTabsWorkspace()
}

/** Switches one panel between B (replace in current rail) and A (nested rails). */
export function setPanelCollectionMode(
  panelId: string,
  mode: NotesCollectionMode
): boolean {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab) return false
  const next = sanitizeNotesCollectionMode(mode)
  if (tab.collectionMode === next) return false
  tab.collectionMode = next
  tab.collectionRails = []
  state.collectionRevision += 1
  persistTabsWorkspace()
  return true
}

/**
 * Mode A: opens a child folder rail to the right of the rail that was clicked.
 * A new branch replaces rails deeper than that rail; the root rail never moves.
 */
export function openCollectionChildRail(
  panelId: string,
  fromRailIndex: number,
  childPath: string
): boolean {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab?.collection || tab.collectionMode !== 'nest') return false
  const index = Math.floor(fromRailIndex)
  if (!Number.isFinite(index) || index < 0) return false
  if (index >= NOTES_COLLECTION_MAX_DEPTH) return false
  if (index > tab.collectionRails.length) return false
  const normalized = normalizeNotesPath(childPath)
  if (!normalized) return false
  const child = findNotesEntry(state.entries, normalized)
  if (!child || child.kind !== 'folder') return false
  const parentPath =
    index === 0
      ? tab.collection.kind === 'folder'
        ? tab.collection.path
        : null
      : tab.collectionRails[index - 1]
  if (!parentPath || notesParentPath(normalized) !== parentPath) return false
  tab.collectionRails = [...tab.collectionRails.slice(0, index), normalized]
  state.collectionRevision += 1
  persistTabsWorkspace()
  return true
}

/** Closes one nested rail and every rail to its right. */
export function closePanelCollectionRail(panelId: string, railIndex: number): boolean {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab?.collection) return false
  const index = Math.floor(railIndex)
  if (!Number.isFinite(index) || index < 0) return false
  if (index === 0) {
    closePanelCollection(panelId)
    return true
  }
  if (index > tab.collectionRails.length) return false
  tab.collectionRails = tab.collectionRails.slice(0, index - 1)
  state.collectionRevision += 1
  persistTabsWorkspace()
  return true
}

/** Opens a document inside a collection panel without dropping its rail. */
export async function openCollectionNote(panelId: string, path: string): Promise<boolean> {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab) return false
  if (!(await activateTab(panelId))) return false
  return openNote(path, { keepCollection: true })
}

export async function openCollectionPdf(
  panelId: string,
  fileId: string,
  title: string
): Promise<boolean> {
  const tab = workspaceTabs.tabs.find((item) => item.id === panelId)
  if (!tab) return false
  if (!(await activateTab(panelId))) return false
  return openPdf(fileId, title, { keepCollection: true })
}

function tagsFromNotesContent(kind: string, content: string): string[] {
  if (kind === 'markdown') return readNotesFrontmatterTags(content)
  return readNotesJsonTags(content)
}

function contentWithNotesTags(
  kind: string,
  content: string,
  tags: readonly string[]
): string | null {
  if (kind === 'markdown') return writeNotesFrontmatterTags(content, tags)
  try {
    JSON.parse(content)
  } catch {
    return null
  }
  return writeNotesJsonTags(content, tags)
}

/** Reads tags from an open draft first, then from disk / PDF reference metadata. */
export async function readNotesDocumentTags(path: string): Promise<string[]> {
  if (notesPdfRefIdFromPath(path)) {
    const ref = state.pdfRefs.find((item) => notesPdfRefIdFromPath(path) === item.id)
    return normalizeNotesTags(ref?.tags ?? [])
  }
  const doc = documents[path]
  if (doc && doc.loaded && doc.file && doc.kind !== 'pdf') {
    return normalizeNotesTags(tagsFromNotesContent(doc.kind, doc.draft))
  }
  try {
    const file = await readNotes(path)
    return normalizeNotesTags(tagsFromNotesContent(notesFileKind(path), file.content))
  } catch {
    return []
  }
}

/**
 * Writes tags to one document. Open documents go through the shared draft /
 * autosave path; closed documents use an mtime-guarded write. PDF references
 * keep tags in their Notes metadata entry.
 */
export async function setNotesDocumentTags(
  path: string,
  tags: readonly string[]
): Promise<boolean> {
  const normalized = normalizeNotesTags(tags)
  const pdfRefId = notesPdfRefIdFromPath(path)
  if (pdfRefId) {
    const ref = state.pdfRefs.find((item) => item.id === pdfRefId)
    if (!ref) return false
    try {
      const next = await updateNotesPdfRef(pdfRefId, { tags: normalized })
      const current = state.pdfRefs.find((item) => item.id === pdfRefId)
      if (current) current.tags = next.tags ?? normalized
      invalidateNotesCollectionContentCache()
      state.collectionRevision += 1
      return true
    } catch (error) {
      fail(error)
      return false
    }
  }

  const entry = findNotesEntry(state.entries, path)
  if (!entry || entry.kind !== 'file') return false
  const kind = notesFileKind(path)
  try {
    const doc = documents[path]
    if (doc && doc.loaded && doc.file && doc.kind !== 'pdf') {
      const next = contentWithNotesTags(doc.kind, doc.draft, normalized)
      if (next === null) return false
      if (next !== doc.draft) {
        updateDocumentDraft(path, next)
        if (!(await saveDocumentNow(path))) return false
      }
      invalidateNotesCollectionContentCache()
      state.collectionRevision += 1
      return true
    }
    const file = await readNotes(path)
    const next = contentWithNotesTags(kind, file.content, normalized)
    if (next === null) return false
    if (next !== file.content) {
      const result = await writeNotes(path, next, file.mtimeMs)
      if (result.status !== 'saved') return false
    }
    invalidateNotesCollectionContentCache()
    state.collectionRevision += 1
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export interface NotesRestorePanel {
  path?: string
  fileId?: string
  mode?: NotesEditorMode | null
  collection?: NotesCollectionSource | null
  collectionMode?: NotesCollectionMode
  collectionRails?: string[]
}

export type NotesRestoreOutcome =
  | { status: 'applied'; applied: number; missing: number; active: number }
  | { status: 'empty' }
  | { status: 'blocked'; reason: 'conflict' | 'save' }

/**
 * Replaces every open panel with a saved panel list. Every document is
 * validated and loaded first, so a broken view never leaves a half-empty
 * layout: missing notes / PDFs are dropped, and a view with nothing left keeps
 * the current panels. Dirty notes are flushed before the swap.
 */
export async function restoreNotesPanels(
  entries: readonly NotesRestorePanel[],
  active = 0
): Promise<NotesRestoreOutcome> {
  if (hasNotesUnresolvedConflict()) return { status: 'blocked', reason: 'conflict' }
  if (!(await flushNotesStore())) return { status: 'blocked', reason: 'save' }

  const requested = entries.slice(0, NOTES_TAB_LIMIT)
  const pdfIds = new Set(
    requested
      .map((entry) => entry.fileId)
      .filter((fileId): fileId is string => typeof fileId === 'string' && Boolean(fileId))
  )
  const pdfNames = pdfIds.size ? await loadFilesNames() : new Map<string, string>()
  const resolved: Array<{
    documentId: string
    mode: NotesEditorMode | null
    collection: NotesCollectionSource | null
    collectionMode: NotesCollectionMode
    collectionRails: string[]
    source: number
  }> = []
  let missing = 0

  for (let source = 0; source < requested.length; source += 1) {
    const entry = requested[source]
    if (!entry) continue
    if (entry.fileId) {
      const name = pdfNames.get(entry.fileId)
      if (!name) {
        missing += 1
        continue
      }
      resolved.push({
        documentId: ensurePdfDocument(entry.fileId, name).id,
        mode: null,
        collection: sanitizeNotesCollectionSource(entry.collection),
        collectionMode: sanitizeNotesCollectionMode(entry.collectionMode),
        collectionRails: sanitizeNotesCollectionRails(entry.collectionRails),
        source
      })
      continue
    }
    if (!entry.path) {
      missing += 1
      continue
    }
    const found = findNotesEntry(state.entries, entry.path)
    if (!found || found.kind !== 'file') {
      missing += 1
      continue
    }
    ensureDocumentShell(entry.path)
    if (!(await ensureDocumentLoaded(entry.path))) {
      missing += 1
      continue
    }
    resolved.push({
      documentId: entry.path,
      mode: entry.mode ?? null,
      collection: sanitizeNotesCollectionSource(entry.collection),
      collectionMode: sanitizeNotesCollectionMode(entry.collectionMode),
      collectionRails: sanitizeNotesCollectionRails(entry.collectionRails),
      source
    })
  }

  if (!resolved.length) {
    // Loading may have created shells for documents that failed; keep the
    // current layout and drop those orphans.
    for (const documentId of Object.keys(documents)) {
      if (!workspaceTabs.tabs.some((tab) => tab.documentId === documentId)) {
        dropDocumentIfOrphaned(documentId)
      }
    }
    return { status: 'empty' }
  }

  const activeIndex = Math.max(
    0,
    resolved.findIndex((item) => item.source === active)
  )
  const tabs: NotesTab[] = resolved.map((item) => ({
    id: nextTabId(item.documentId),
    documentId: item.documentId,
    paneId: 'a',
    preview: false,
    modeOverride: item.mode && item.mode !== state.mode ? item.mode : null,
    collection: item.collection,
    collectionMode: item.collectionMode,
    collectionRails: item.collectionRails
  }))
  const previousDocuments = Object.keys(documents)

  workspaceTabs.tabs = tabs
  workspaceTabs.panes = { a: { activeId: tabs[activeIndex].id }, b: { activeId: null } }
  workspaceTabs.layout = 'single'
  workspaceTabs.activePaneId = 'a'
  workspaceTabs.paneWidths = [1, 0]

  for (const documentId of previousDocuments) {
    if (!tabs.some((tab) => tab.documentId === documentId)) dropDocumentIfOrphaned(documentId)
  }

  persistTabsWorkspace()
  syncOutlinePreference()
  const activeDocumentId = tabs[activeIndex].documentId
  if (!activeDocumentId.startsWith('pdf:')) persistLastFile(activeDocumentId)
  return { status: 'applied', applied: tabs.length, missing, active: activeIndex }
}

export function canAddTab(): boolean {
  return workspaceTabs.tabs.length < (scopedToPanelWindow ? 1 : NOTES_TAB_LIMIT)
}

function notifyTabLimit(): void {
  notify({
    level: 'warning',
    title: 'PANEL LIMIT REACHED',
    message: scopedToPanelWindow
      ? 'The Notes panel window shows one document at a time.'
      : `Close a panel before opening more than ${NOTES_TAB_LIMIT} Notes documents.`,
    source: 'NOTES'
  })
}

/** Makes a tab active, focuses its pane and loads its document if needed. */
export async function activateTab(
  tabId: string,
  options: { flush?: boolean } = {}
): Promise<boolean> {
  const tab = workspaceTabs.tabs.find((item) => item.id === tabId)
  if (!tab) return false
  const paneId = tab.paneId
  if (
    workspaceTabs.activePaneId === paneId &&
    workspaceTabs.panes[paneId].activeId === tabId
  ) {
    return true
  }
  if (options.flush !== false) {
    if (!(await flushActiveDocument())) return false
  }
  // Load before switching so the view never renders an empty document slot.
  if (!(await ensureDocumentLoaded(tab.documentId))) return false
  if (paneId === 'b') workspaceTabs.layout = 'split'
  workspaceTabs.activePaneId = paneId
  workspaceTabs.panes[paneId].activeId = tab.id
  persistLastFile(tab.documentId)
  persistTabsWorkspace()
  syncOutlinePreference()
  return true
}

function paneNextTab(tab: NotesTab): NotesTab | null {
  const list = paneTabs(tab.paneId)
  const index = list.findIndex((item) => item.id === tab.id)
  if (index < 0) return null
  return list[index + 1] ?? list[index - 1] ?? null
}

/**
 * Closes one tab. A document shared by another tab stays loaded; a conflicted or
 * missing document blocks the close so its draft cannot be dropped silently.
 */
export async function closeTab(tabId: string): Promise<boolean> {
  const tab = workspaceTabs.tabs.find((item) => item.id === tabId)
  if (!tab) return false
  const paneId = tab.paneId
  const doc = documents[tab.documentId]
  if (doc && (doc.conflict || doc.missing)) {
    if (paneActiveId(paneId) !== tab.id) await activateTab(tab.id, { flush: false })
    notify({
      level: 'warning',
      title: 'RESOLVE NOTE CONFLICT',
      message: 'Resolve the conflict or missing file before closing this tab.',
      source: 'NOTES'
    })
    return false
  }
  if (doc && !(await saveDocumentIfDirty(tab.documentId))) return false
  const activeClosing = paneActiveId(paneId) === tab.id
  const next = activeClosing ? paneNextTab(tab) : null
  // Load the replacement first so the switch is one render with content ready.
  if (next) await ensureDocumentLoaded(next.documentId)
  const globalIndex = workspaceTabs.tabs.findIndex((item) => item.id === tab.id)
  if (globalIndex >= 0) workspaceTabs.tabs.splice(globalIndex, 1)
  if (activeClosing) {
    workspaceTabs.panes[paneId].activeId = next?.id ?? null
    if (paneId === workspaceTabs.activePaneId) persistLastFile(next?.documentId ?? null)
  }
  dropDocumentIfOrphaned(tab.documentId)
  if (workspaceTabs.layout === 'split' && (paneTabs('a').length === 0 || paneTabs('b').length === 0)) {
    collapseToSinglePane()
  }
  ensureFocusedTab()
  persistTabsWorkspace()
  syncOutlinePreference()
  return true
}

/** Merges pane B into pane A and collapses to the single-pane layout. */
export function collapseToSinglePane(): void {
  const aDocuments = new Set(paneTabs('a').map((tab) => tab.documentId))
  for (const tab of paneTabs('b')) {
    if (aDocuments.has(tab.documentId)) {
      const index = workspaceTabs.tabs.findIndex((item) => item.id === tab.id)
      if (index >= 0) workspaceTabs.tabs.splice(index, 1)
      dropDocumentIfOrphaned(tab.documentId)
      continue
    }
    tab.paneId = 'a'
    aDocuments.add(tab.documentId)
  }
  const bActive = workspaceTabs.panes.b.activeId
  if (bActive) {
    const moved = workspaceTabs.tabs.find((item) => item.id === bActive)
    if (moved && moved.paneId === 'a') workspaceTabs.panes.a.activeId = bActive
  }
  if (!paneActiveTab('a')) {
    workspaceTabs.panes.a.activeId = paneTabs('a')[0]?.id ?? null
  }
  workspaceTabs.panes.b.activeId = null
  workspaceTabs.layout = 'single'
  workspaceTabs.activePaneId = 'a'
}

/** Collects the visible left/right panes for the view. */
export function visiblePaneIds(): NotesPaneId[] {
  return workspaceTabs.layout === 'split' ? ['a', 'b'] : ['a']
}

export function focusPane(paneId: NotesPaneId): void {
  if (workspaceTabs.layout === 'single' && paneId !== 'a') return
  if (workspaceTabs.panes[paneId].activeId === null) {
    workspaceTabs.panes[paneId].activeId = paneTabs(paneId)[0]?.id ?? null
  }
  if (workspaceTabs.activePaneId === paneId) return
  workspaceTabs.activePaneId = paneId
  const active = paneActiveTab(paneId)
  if (active) void ensureDocumentLoaded(active.documentId)
  persistLastFile(active?.documentId ?? null)
  persistTabsWorkspace()
  syncOutlinePreference()
}

function ensureFocusedTab(): void {
  if (workspaceTabs.activePaneId !== 'a') workspaceTabs.activePaneId = 'a'
  if (paneActiveTab('a')) return
  workspaceTabs.panes.a.activeId = paneTabs('a')[0]?.id ?? null
}

/** Shows pane B, splitting the surface if it is not visible yet. */
export function splitPane(): void {
  if (workspaceTabs.layout === 'split') return
  workspaceTabs.layout = 'split'
  if (!paneActiveTab('b') && paneTabs('b').length) {
    workspaceTabs.panes.b.activeId = paneTabs('b')[0]?.id ?? null
  }
  persistTabsWorkspace()
}

export function isSplitLayout(): boolean {
  return workspaceTabs.layout === 'split'
}

export function mergePanes(): void {
  if (workspaceTabs.layout === 'single') return
  collapseToSinglePane()
  persistTabsWorkspace()
  syncOutlinePreference()
}

/** Shows the same document in the other pane (a second view of one buffer). */
export async function openInOtherPane(tabId: string): Promise<boolean> {
  const tab = workspaceTabs.tabs.find((item) => item.id === tabId)
  if (!tab) return false
  const other: NotesPaneId = tab.paneId === 'a' ? 'b' : 'a'
  workspaceTabs.layout = 'split'
  const existing = workspaceTabs.tabs.find(
    (item) => item.paneId === other && item.documentId === tab.documentId
  )
  if (existing) return activateTab(existing.id)
  if (!canAddTab()) {
    notifyTabLimit()
    return false
  }
  if (!(await ensureDocumentLoaded(tab.documentId))) return false
  const next: NotesTab = {
    id: nextTabId(tab.documentId),
    documentId: tab.documentId,
    paneId: other,
    preview: false,
    modeOverride: tab.modeOverride,
    collection: tab.collection,
    collectionMode: tab.collectionMode,
    collectionRails: [...tab.collectionRails]
  }
  workspaceTabs.tabs.push(next)
  workspaceTabs.panes[other].activeId = next.id
  workspaceTabs.activePaneId = other
  persistTabsWorkspace()
  syncOutlinePreference()
  return true
}

export function setPaneRatio(ratio: number): void {
  const value = Math.min(0.8, Math.max(0.2, ratio))
  workspaceTabs.paneWidths = [value, 1 - value]
  persistTabsWorkspace()
}

async function closeTabsWhere(
  predicate: (tab: NotesTab) => boolean
): Promise<number> {
  let closed = 0
  let blocked = 0
  for (const tab of [...workspaceTabs.tabs]) {
    if (!predicate(tab)) continue
    if (await closeTab(tab.id)) closed += 1
    else blocked += 1
  }
  if (blocked > 0) {
    notify({
      level: 'warning',
      title: 'SOME TABS STAYED OPEN',
      message: 'Conflicted or unsaved notes were kept open.',
      source: 'NOTES'
    })
  }
  persistTabsWorkspace()
  return closed
}

/** Closes every other tab in the same pane. */
export async function closeOtherTabs(tabId: string): Promise<number> {
  const anchor = workspaceTabs.tabs.find((tab) => tab.id === tabId)
  if (!anchor) return 0
  return closeTabsWhere((tab) => tab.paneId === anchor.paneId && tab.id !== tabId)
}

export async function closeTabsToRight(tabId: string): Promise<number> {
  const anchor = workspaceTabs.tabs.find((tab) => tab.id === tabId)
  if (!anchor) return 0
  const list = paneTabs(anchor.paneId)
  const index = list.findIndex((tab) => tab.id === tabId)
  if (index < 0) return 0
  const tail = new Set(list.slice(index + 1).map((tab) => tab.id))
  return closeTabsWhere((tab) => tail.has(tab.id))
}

/** Marks the focused pane's preview tab as permanent. */
export function pinActiveTab(): void {
  const active = paneActiveTab(workspaceTabs.activePaneId)
  if (active) pinTab(active.id)
}

/** Promotes a preview tab to a permanent tab. */
export function pinTab(tabId: string): void {
  const tab = workspaceTabs.tabs.find((item) => item.id === tabId)
  if (!tab || !tab.preview) return
  tab.preview = false
  persistTabsWorkspace()
}

async function flushActiveDocument(): Promise<boolean> {
  const tab = activeTab()
  if (!tab) return true
  return saveDocumentIfDirty(tab.documentId)
}

async function saveDocumentIfDirty(documentId: string): Promise<boolean> {
  const doc = documents[documentId]
  if (!doc?.file) return true
  if (doc.conflict || doc.missing) return false
  if (doc.draft === doc.savedContent) {
    clearSaveTimer(documentId)
    doc.saveState = 'saved'
    return true
  }
  return saveDocumentNow(documentId)
}

function saveDocumentNow(documentId: string): Promise<boolean> {
  clearSaveTimer(documentId)
  saveChain = saveChain.then(() => performSave(documentId)).catch(() => false)
  return saveChain
}

export function saveNow(): Promise<boolean> {
  const tab = activeTab()
  if (!tab) return Promise.resolve(true)
  return saveDocumentNow(tab.documentId)
}

async function performSave(documentId: string): Promise<boolean> {
  const doc = documents[documentId]
  if (!doc?.file) return true
  if (doc.conflict || doc.missing) return false
  if (doc.draft === doc.savedContent) {
    doc.saveState = 'saved'
    return true
  }

  doc.saveState = 'saving'
  doc.error = null
  const content = doc.draft
  try {
    if (scopedToPanelWindow) {
      // The detached window is hidden, not destroyed, when a workspace switch
      // happens. Never resolve a stale relative path against the new Workspace.
      const state = await window.ditto?.workspace?.bootstrap()
      const currentWorkspaceId = state?.current.id ?? null
      if (currentWorkspaceId !== loadedWorkspaceId) {
        doc.saveState = 'error'
        doc.error = 'WORKSPACE CHANGED'
        return false
      }
    }
    const result = await writeNotes(doc.path, content, doc.file.mtimeMs)
    // The tab may have closed while the write was in flight.
    if (documents[documentId] !== doc) return result.status === 'saved'

    if (result.status === 'saved' && result.file) {
      doc.file = result.file
      doc.savedContent = content
      doc.conflict = false
      doc.missing = false
      invalidateNotesCollectionContentCache()
      if (doc.draft === content) {
        doc.saveState = 'saved'
      } else {
        doc.saveState = 'dirty'
        scheduleSave(documentId)
      }
      return true
    }

    if (result.status === 'conflict') {
      doc.conflict = true
      doc.missing = false
      doc.saveState = 'conflict'
      notify({
        level: 'warning',
        title: 'NOTE CHANGED ON DISK',
        message: 'Reload it or overwrite the external change.',
        source: 'NOTES'
      })
      return false
    }

    doc.missing = true
    doc.conflict = false
    doc.saveState = 'missing'
    notify({
      level: 'warning',
      title: 'NOTE NO LONGER EXISTS',
      message: 'The file was removed outside Ditto. Recreate it or discard the draft.',
      source: 'NOTES'
    })
    return false
  } catch (error) {
    doc.saveState = 'error'
    doc.error = messageOf(error)
    fail(error)
    return false
  }
}

/** Applies an editor draft to the focused pane's active document. */
export function updateDraft(content: string): void {
  const tab = activeTab()
  if (tab) updateTabDraft(tab.id, content)
}

/**
 * Applies an editor draft to one tab's document. Both panes bind the same
 * document buffer, so a shared document gets one draft and two views.
 */
export function updateTabDraft(tabId: string, content: string): void {
  const tab = workspaceTabs.tabs.find((item) => item.id === tabId)
  if (!tab) return
  updateDocumentDraft(tab.documentId, content)
}

/** Applies a draft to one document, whichever pane is showing it. */
export function updateDocumentDraft(documentId: string, content: string): void {
  const doc = documents[documentId]
  if (!doc?.file) return
  doc.draft = content
  for (const item of tabsForDocument(documentId)) {
    if (!item.preview) continue
    item.preview = false
    persistTabsWorkspace()
    break
  }
  if (content === doc.savedContent) {
    doc.saveState = 'saved'
    clearSaveTimer(doc.id)
    return
  }
  if (doc.conflict) {
    doc.saveState = 'conflict'
    return
  }
  if (doc.missing) {
    doc.saveState = 'missing'
    return
  }
  doc.saveState = 'dirty'
  scheduleSave(doc.id)
}

/**
 * Appends a Markdown block to an open Markdown document. The leading
 * frontmatter is preserved and the write goes through the normal draft /
 * autosave path; cross-document inserts are not an editor undo step.
 */
export function appendMarkdownToDocument(
  documentId: string,
  markdown: string
): { ok: boolean; error?: string } {
  const doc = documents[documentId]
  if (!doc) return { ok: false, error: 'The note is not open.' }
  if (doc.kind !== 'markdown') {
    return { ok: false, error: 'The target is not a Markdown note.' }
  }
  if (doc.missing) return { ok: false, error: 'The target note is missing.' }
  if (doc.conflict) return { ok: false, error: 'The target note has an unresolved conflict.' }
  if (!markdown.trim()) return { ok: false, error: 'The appended Markdown is empty.' }

  const parts = splitNotesFrontmatter(doc.draft)
  const body = parts.body
  const separator = !body.trim()
    ? ''
    : body.endsWith('\n\n')
      ? ''
      : body.endsWith('\n')
        ? '\n'
        : '\n\n'
  updateDocumentDraft(documentId, `${parts.frontmatter ?? ''}${body}${separator}${markdown}`)
  return { ok: true }
}

export function notesDocumentDraft(documentId: string | null): string {
  return documentId ? (documents[documentId]?.draft ?? '') : ''
}

export interface NotesOpenDocumentSnapshot {
  open: boolean
  content?: string
  conflict?: boolean
  missing?: boolean
}

/**
 * Main-process query for a note currently open in a Notes panel. Only loaded
 * documents count: an unloaded restored panel has no buffer yet and the caller
 * should fall back to the NotesStore on disk.
 */
export function openNotesDocumentSnapshot(path: string): NotesOpenDocumentSnapshot {
  const normalized = normalizeNotesPath(path)
  if (!normalized) return { open: false }
  const doc = documents[normalized]
  if (!doc || doc.kind === 'pdf' || !doc.loaded) return { open: false }
  return {
    open: true,
    content: doc.draft,
    conflict: doc.conflict,
    missing: doc.missing
  }
}

export interface NotesOpenDocumentApplyResult {
  ok: boolean
  reason?: 'not-open' | 'conflict' | 'missing' | 'changed' | 'save-failed'
}

/**
 * Applies a whole-document draft from the CLI to an open Notes document. The
 * caller supplies the content it edited from; a mismatch means the user kept
 * typing, so the edit is rejected instead of overwriting the newer buffer.
 */
export async function applyOpenNotesDocument(
  path: string,
  expected: string,
  content: string
): Promise<NotesOpenDocumentApplyResult> {
  const normalized = normalizeNotesPath(path)
  if (!normalized) return { ok: false, reason: 'not-open' }
  const doc = documents[normalized]
  if (!doc || doc.kind === 'pdf' || !doc.loaded) {
    return { ok: false, reason: 'not-open' }
  }
  if (doc.conflict) return { ok: false, reason: 'conflict' }
  if (doc.missing) return { ok: false, reason: 'missing' }
  if (doc.draft !== expected) return { ok: false, reason: 'changed' }
  updateDocumentDraft(doc.id, content)
  const saved = await saveDocumentNow(doc.id)
  if (saved) return { ok: true }
  if (doc.conflict) return { ok: false, reason: 'conflict' }
  if (doc.missing) return { ok: false, reason: 'missing' }
  return { ok: false, reason: 'save-failed' }
}

export async function reloadConflictingNote(): Promise<boolean> {
  const doc = activeDocument()
  if (!doc || doc.kind === 'pdf') return false
  try {
    const file = await readNotes(doc.path)
    doc.file = file
    doc.draft = file.content
    doc.savedContent = file.content
    doc.conflict = false
    doc.missing = false
    doc.loaded = true
    doc.saveState = 'saved'
    if (doc.kind === 'markdown') {
      try {
        doc.comments = await readNotesComments(doc.path)
        doc.commentsVisible = readCommentsVisible(doc.path, doc.comments.length > 0)
      } catch (error) {
        console.warn('[ditto] notes comments could not be read', error)
      }
    }
    notify({ level: 'info', title: 'NOTE RELOADED', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function overwriteConflictingNote(): Promise<boolean> {
  const doc = activeDocument()
  if (!doc || doc.kind === 'pdf') return false
  try {
    const result = await writeNotes(doc.path, doc.draft, null)
    if (result.status !== 'saved' || !result.file) return false
    doc.file = result.file
    doc.savedContent = doc.draft
    doc.conflict = false
    doc.missing = false
    doc.saveState = 'saved'
    notify({ level: 'success', title: 'NOTE SAVED', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function recreateMissingNote(): Promise<boolean> {
  const doc = activeDocument()
  if (!doc || doc.kind === 'pdf') return false
  try {
    const result = await writeNotes(doc.path, doc.draft, null)
    if (result.status !== 'saved' || !result.file) return false
    doc.file = result.file
    doc.savedContent = doc.draft
    doc.missing = false
    doc.loaded = true
    doc.saveState = 'saved'
    await refreshEntries()
    notify({ level: 'success', title: 'NOTE RECREATED', source: 'NOTES' })
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function discardMissingNote(): Promise<void> {
  const tab = activeTab()
  if (!tab) return
  const doc = documents[tab.documentId]
  if (doc) {
    doc.missing = false
    doc.conflict = false
    doc.saveState = 'idle'
  }
  const index = workspaceTabs.tabs.findIndex((item) => item.id === tab.id)
  const paneId = tab.paneId
  if (index >= 0) {
    const next = paneNextTab(tab)
    if (next) await ensureDocumentLoaded(next.documentId)
    workspaceTabs.tabs.splice(index, 1)
    if (paneActiveId(paneId) === tab.id) {
      workspaceTabs.panes[paneId].activeId = next?.id ?? null
      persistLastFile(next?.documentId ?? null)
    }
  }
  dropDocumentIfOrphaned(tab.documentId)
  if (workspaceTabs.layout === 'split' && paneTabs(paneId).length === 0) {
    collapseToSinglePane()
  }
  ensureFocusedTab()
  if (!activeTab()) {
    const fallback = firstFile(state.entries)
    if (fallback) await openNote(fallback.path)
  }
  persistTabsWorkspace()
  syncOutlinePreference()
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

function ensureTimelineFileName(name: string): string {
  const trimmed = name.trim()
  if (notesFileExtension(trimmed) === NOTES_TIMELINE_EXTENSION) return trimmed
  const base = notesFileExtension(trimmed)
    ? trimmed.slice(0, -notesFileExtension(trimmed)!.length)
    : trimmed
  return `${base}${NOTES_TIMELINE_EXTENSION}`
}

/**
 * Creates a Timeline document with its default "现在" time pin and opens it.
 * Like Canvas, the seed is written immediately so the file is never empty /
 * unparsable.
 */
export async function createTimeline(parentPath: string, name: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await createNotesFile(parentPath, ensureTimelineFileName(name))
    await refreshEntries()
    pruneExpanded(state.entries)
    expandFolder(parentPath)
    await openNote(entry.path)
    updateDraft(serializeTimelineDocument(createDefaultTimelineDocument()))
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

function renameDocumentId(oldId: string, newId: string): void {
  const doc = documents[oldId]
  if (!doc) return
  delete documents[oldId]
  doc.id = newId
  doc.path = newId
  documents[newId] = doc
}

/**
 * Rewrites every open document under a renamed / moved tree path. Tab ids stay
 * stable so the strip does not jump; content is re-read afterwards to refresh
 * the write mtime.
 */
async function remapOpenDocuments(oldPath: string, newPath: string): Promise<void> {
  remapCommentsVisible(oldPath, newPath)
  const affected = workspaceTabs.tabs.filter(
    (tab) => tab.documentId === oldPath || tab.documentId.startsWith(`${oldPath}/`)
  )
  for (const tab of affected) {
    const nextId =
      tab.documentId === oldPath ? newPath : `${newPath}${tab.documentId.slice(oldPath.length)}`
    renameDocumentId(tab.documentId, nextId)
    tab.documentId = nextId
  }
  for (const tab of affected) {
    await readDocumentInto(tab.documentId)
  }
  const active = activeTab()
  if (active) persistLastFile(active.documentId)
  persistTabsWorkspace()
  syncOutlinePreference()
}

export async function renameEntry(path: string, nextName: string): Promise<NotesEntry | null> {
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await renameNotesEntry(path, nextName)
    await refreshEntries()
    remapExpanded(path, entry.path)
    remapViewTemplatePaths(workspace.state.current?.id ?? 'default', path, entry.path)
    pruneExpanded(state.entries)
    await remapOpenDocuments(path, entry.path)
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

export async function moveEntry(path: string, targetFolder: string): Promise<NotesEntry | null> {
  const pdfRef = findPdfRefByPath(path)
  if (pdfRef) {
    const moved = await movePdfReference(pdfRef.id, targetFolder)
    return moved ? notesPdfRefEntry(moved) : null
  }
  if (!(await flushNotesStore())) return null
  state.busy = true
  state.error = null
  try {
    const entry = await moveNotesEntry(path, targetFolder)
    await refreshEntries()
    remapExpanded(path, entry.path)
    remapViewTemplatePaths(workspace.state.current?.id ?? 'default', path, entry.path)
    pruneExpanded(state.entries)
    expandFolder(targetFolder)
    await remapOpenDocuments(path, entry.path)
    return entry
  } catch (error) {
    fail(error)
    return null
  } finally {
    state.busy = false
  }
}

function removeTabSilently(tabId: string): void {
  const index = workspaceTabs.tabs.findIndex((tab) => tab.id === tabId)
  if (index < 0) return
  const [tab] = workspaceTabs.tabs.splice(index, 1)
  const paneId = tab.paneId
  if (paneActiveId(paneId) === tabId) {
    workspaceTabs.panes[paneId].activeId = paneTabs(paneId)[0]?.id ?? null
  }
  dropDocumentIfOrphaned(tab.documentId)
}

/** Removes every tab under a deleted tree path, then picks a fallback note. */
async function dropTabsUnder(path: string): Promise<void> {
  for (const tab of [...workspaceTabs.tabs]) {
    if (tab.documentId === path || tab.documentId.startsWith(`${path}/`)) {
      removeTabSilently(tab.id)
    }
  }
  if (workspaceTabs.layout === 'split' && (paneTabs('a').length === 0 || paneTabs('b').length === 0)) {
    collapseToSinglePane()
  }
  ensureFocusedTab()
  if (!activeTab()) {
    const fallback = firstFile(state.entries)
    if (fallback) await openNote(fallback.path)
    else persistLastFile(null)
  }
  persistTabsWorkspace()
  syncOutlinePreference()
}

export async function removeEntry(path: string): Promise<boolean> {
  const pdfRef = findPdfRefByPath(path)
  if (pdfRef) return removePdfReference(pdfRef.id)
  if (!(await flushNotesStore())) return false
  state.busy = true
  state.error = null
  try {
    await removeNotesEntry(path)
    await refreshEntries()
    pruneExpanded(state.entries)
    await dropTabsUnder(path)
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
  const pdfRef = findPdfRefByPath(path)
  if (pdfRef) return setPdfReferenceIcon(pdfRef.id, iconId)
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

/* ----- PDF tree references ------------------------------------------------ */

/** Finds the reference behind a synthetic tree path (`<parent>/#pdf:<id>`). */
export function findPdfRefByPath(path: string): NotesPdfRef | null {
  const id = notesPdfRefIdFromPath(path)
  if (!id) return null
  return state.pdfRefs.find((ref) => ref.id === id) ?? null
}

/** Adds a reference to a Files PDF; returns the persisted record. */
export async function addPdfReference(
  fileId: string,
  name: string,
  parentPath: string
): Promise<NotesPdfRef | null> {
  state.error = null
  try {
    const ref = await addNotesPdfRef(fileId, name, parentPath)
    const index = state.pdfRefs.findIndex((item) => item.id === ref.id)
    if (index >= 0) state.pdfRefs[index] = ref
    else state.pdfRefs.push(ref)
    expandFolder(parentPath)
    return ref
  } catch (error) {
    fail(error)
    return null
  }
}

export async function movePdfReference(
  id: string,
  targetFolder: string
): Promise<NotesPdfRef | null> {
  if (!(await flushNotesStore())) return null
  try {
    const ref = await updateNotesPdfRef(id, { parentPath: targetFolder })
    const current = state.pdfRefs.find((item) => item.id === id)
    if (current) current.parentPath = ref.parentPath
    expandFolder(targetFolder)
    return ref
  } catch (error) {
    fail(error)
    return null
  }
}

export async function setPdfReferenceIcon(
  id: string,
  iconId: string | null
): Promise<boolean> {
  state.busy = true
  state.error = null
  try {
    const ref = await updateNotesPdfRef(id, { iconId })
    const current = state.pdfRefs.find((item) => item.id === id)
    if (current) current.iconId = ref.iconId
    return true
  } catch (error) {
    fail(error)
    return false
  } finally {
    state.busy = false
  }
}

export async function removePdfReference(id: string): Promise<boolean> {
  state.busy = true
  state.error = null
  try {
    await removeNotesPdfRef(id)
    state.pdfRefs = state.pdfRefs.filter((ref) => ref.id !== id)
    notify({ level: 'info', title: 'PDF REFERENCE REMOVED', source: 'NOTES' })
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

async function refreshEntries(): Promise<void> {
  const tree = await listNotes()
  state.entries = tree.entries
  state.totalFiles = tree.totalFiles
  state.pdfRefs = tree.pdfRefs ?? []
  state.collectionFolders = tree.collectionFolders ?? []
  invalidateNotesCollectionContentCache()
  state.collectionRevision += 1
}

/**
 * Rereads the tree and every open document. Callers flush pending edits first;
 * the workspace lifecycle does this before a workspace switch.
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

    if (workspaceChanged || loadedWorkspaceId === null) {
      resetWorkspaceTabs()
      await restoreWorkspaceTabs()
    } else {
      await reconcileOpenDocuments()
    }

    ensureFocusedTab()
    if (!workspaceTabs.tabs.length) {
      const fallback = pickFallbackPath()
      if (fallback) await openNote(fallback)
    } else {
      // Every panel needs its document before the first paint.
      for (const tab of workspaceTabs.tabs) {
        await ensureDocumentLoaded(tab.documentId)
      }
      syncOutlinePreference()
    }
    persistTabsWorkspace()
    loadedWorkspaceId = currentWorkspaceId
    state.loaded = true
  } catch (error) {
    fail(error)
    state.loaded = true
  } finally {
    state.loading = false
  }
}

function resetWorkspaceTabs(): void {
  for (const documentId of Object.keys(documents)) {
    clearSaveTimer(documentId)
    delete documents[documentId]
  }
  workspaceTabs.tabs = []
  workspaceTabs.panes = { a: { activeId: null }, b: { activeId: null } }
  workspaceTabs.layout = 'single'
  workspaceTabs.activePaneId = 'a'
  workspaceTabs.paneWidths = [0.5, 0.5]
}

/** Files manifest lookup for PDF tabs; a missing manifest drops those tabs. */
async function loadFilesNames(): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  try {
    // The lightweight index includes hidden Notes attachments, which the
    // library tree intentionally omits.
    const index = await listFilesNames()
    for (const [id, name] of Object.entries(index)) names.set(id, name)
    if (names.size > 0) return names
  } catch {
    // Fall back to the tree listing below.
  }
  try {
    const tree = await window.ditto?.files?.list()
    if (tree) {
      // PDFs may live in any Files folder; walking only the root would drop a
      // saved view after the PDF is moved into a folder.
      for (const entry of flattenFilesEntries(tree.entries)) {
        if (entry.kind === 'file') names.set(entry.id, entry.name)
      }
    }
  } catch {
    // Files unavailable: PDF tabs are dropped rather than restored broken.
  }
  return names
}

async function restoreWorkspaceTabs(): Promise<void> {
  const stored = readTabsWorkspace()
  if (!stored) return
  workspaceTabs.layout = 'single'
  workspaceTabs.activePaneId = 'a'
  workspaceTabs.paneWidths = [1, 0]

  // Older tab shells are flattened into the panel list by the reader.
  const entries: PersistedNotesPanel[] = stored.panels.filter(
    (entry) => entry.path || entry.fileId
  )
  const neededPdfIds = new Set(
    entries.filter((entry) => entry.fileId).map((entry) => entry.fileId as string)
  )
  const pdfNames = neededPdfIds.size ? await loadFilesNames() : new Map<string, string>()

  const panelLimit = scopedToPanelWindow ? 1 : NOTES_TAB_LIMIT
  for (const entry of entries) {
    if (workspaceTabs.tabs.length >= panelLimit) break
    let documentId = ''
    if (entry.fileId) {
      const name = pdfNames.get(entry.fileId)
      if (!name) continue
      documentId = ensurePdfDocument(entry.fileId, name).id
    } else if (entry.path) {
      const found = findNotesEntry(state.entries, entry.path)
      if (!found || found.kind !== 'file') continue
      ensureDocumentShell(entry.path)
      documentId = entry.path
    }
    if (!documentId) continue
    if (workspaceTabs.tabs.some((tab) => tab.documentId === documentId)) continue
    workspaceTabs.tabs.push({
      id: nextTabId(documentId),
      documentId,
      paneId: 'a',
      preview: false,
      modeOverride: null,
      collection: entry.collection ?? null,
      collectionMode: sanitizeNotesCollectionMode(entry.collectionMode),
      collectionRails: sanitizeNotesCollectionRails(entry.collectionRails)
    })
  }

  const active = workspaceTabs.tabs[stored.active] ?? workspaceTabs.tabs[0]
  workspaceTabs.panes.a.activeId = active?.id ?? null
  ensureFocusedTab()
}

function pickFallbackPath(): string | null {
  const last = readLastFile()
  const lastEntry = last ? findNotesEntry(state.entries, last) : null
  if (lastEntry?.kind === 'file') return lastEntry.path
  return firstFile(state.entries)?.path ?? null
}

/** Drops tabs whose file vanished and re-reads the rest after a cloud refresh. */
async function reconcileOpenDocuments(): Promise<void> {
  let pdfNames: Map<string, string> | null = null
  for (const tab of [...workspaceTabs.tabs]) {
    const doc = documents[tab.documentId]
    if (doc?.kind === 'pdf') {
      if (!pdfNames) pdfNames = await loadFilesNames()
      if (doc.fileId && pdfNames.has(doc.fileId)) {
        doc.title = pdfNames.get(doc.fileId) ?? doc.title
        doc.missing = false
        continue
      }
      removeTabSilently(tab.id)
      continue
    }
    const entry = findNotesEntry(state.entries, tab.documentId)
    if (!entry || entry.kind !== 'file') {
      removeTabSilently(tab.id)
      continue
    }
    await readDocumentInto(tab.documentId)
  }
  if (workspaceTabs.layout === 'split' && (paneTabs('a').length === 0 || paneTabs('b').length === 0)) {
    collapseToSinglePane()
  }
  ensureFocusedTab()
}

export async function hydrateNotesStore(): Promise<void> {
  registerListeners()
  if (hydrated) {
    // Do not throw away an unresolved local draft by re-reading the file.
    if (hasNotesUnresolvedConflict()) return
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
  return Object.values(documents).some((doc) => doc.conflict || doc.missing)
}

export async function refreshNotesStore(): Promise<boolean> {
  if (hasNotesUnresolvedConflict()) return false
  const flushed = await flushNotesStore()
  if (!flushed) return false
  await reloadNotesStore()
  return true
}

/** Saves every open document; used before workspace switches and snapshots. */
export async function flushNotesStore(): Promise<boolean> {
  for (const documentId of [...autosaveTimers.keys()]) clearSaveTimer(documentId)
  let ok = true
  for (const documentId of Object.keys(documents)) {
    if (!(await saveDocumentIfDirty(documentId))) ok = false
  }
  return ok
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

/** Sets the global editor-mode default used by new tabs. */
export function setMode(mode: NotesEditorMode): void {
  state.mode = mode
  storage()?.setItem(MODE_KEY, mode)
}

/** Effective editor mode for one tab: its temporary override or the global default. */
export function tabMode(tab: NotesTab): NotesEditorMode {
  return tab.modeOverride ?? state.mode
}

/** Effective editor mode of the focused tab. */
export function activeMode(): NotesEditorMode {
  const current = activeTab()
  return current ? tabMode(current) : state.mode
}

/**
 * Overrides the mode for one tab. The override is in-memory only and is cleared
 * when it matches the global default, so a later default change still applies.
 */
export function setTabMode(tabId: string, mode: NotesEditorMode): void {
  const tab = workspaceTabs.tabs.find((item) => item.id === tabId)
  if (!tab) {
    setMode(mode)
    return
  }
  tab.modeOverride = mode === state.mode ? null : mode
}

/**
 * Reorders a tab inside its pane. Cross-pane drops are ignored on purpose: use
 * `openInOtherPane` / drag-to-pane actions instead so a document never ends up
 * twice in one pane.
 */
export function moveTab(tabId: string, targetTabId: string, after: boolean): boolean {
  if (tabId === targetTabId) return false
  const dragged = workspaceTabs.tabs.find((tab) => tab.id === tabId)
  const target = workspaceTabs.tabs.find((tab) => tab.id === targetTabId)
  if (!dragged || !target || dragged.paneId !== target.paneId) return false
  const fromIndex = workspaceTabs.tabs.indexOf(dragged)
  if (fromIndex < 0) return false
  workspaceTabs.tabs.splice(fromIndex, 1)
  let toIndex = workspaceTabs.tabs.indexOf(target)
  if (toIndex < 0) return false
  if (after) toIndex += 1
  workspaceTabs.tabs.splice(toIndex, 0, dragged)
  persistTabsWorkspace()
  return true
}

/** Moves a tab to the end of its pane (drop on the empty strip area). */
export function moveTabToPaneEnd(tabId: string): boolean {
  const dragged = workspaceTabs.tabs.find((tab) => tab.id === tabId)
  if (!dragged) return false
  const list = paneTabs(dragged.paneId).filter((tab) => tab.id !== tabId)
  const last = list[list.length - 1]
  if (!last) return false
  return moveTab(tabId, last.id, true)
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
  const path = state.activePath
  if (!path) return
  state.outlineEnabled = !state.outlineEnabled
  persistOutlineEnabled(path, state.outlineEnabled)
}

export function toggleDocumentCommentsVisible(path = state.activePath): void {
  if (!path) return
  const doc = documents[path]
  if (!doc || doc.kind !== 'markdown') return
  doc.commentsVisible = !doc.commentsVisible
  persistCommentsVisible(path, doc.commentsVisible)
}

export async function addNoteComment(
  path: string,
  input: NotesCommentInput
): Promise<NotesComment | null> {
  const normalized = normalizeNotesPath(path)
  if (!normalized) return null
  try {
    const result = await addNotesComment(normalized, input)
    const doc = documents[normalized]
    if (doc) doc.comments = result.comments
    persistCommentsVisible(normalized, true)
    return result.comment ?? null
  } catch (error) {
    fail(error)
    return null
  }
}

export async function editNoteComment(
  path: string,
  id: string,
  patch: NotesCommentPatch
): Promise<boolean> {
  const normalized = normalizeNotesPath(path)
  if (!normalized) return false
  try {
    const result = await updateNotesComment(normalized, id, patch)
    const doc = documents[normalized]
    if (doc) doc.comments = result.comments
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

export async function deleteNoteComment(path: string, id: string): Promise<boolean> {
  const normalized = normalizeNotesPath(path)
  if (!normalized) return false
  try {
    const result = await removeNotesComment(normalized, id)
    const doc = documents[normalized]
    if (doc) doc.comments = result.comments
    return true
  } catch (error) {
    fail(error)
    return false
  }
}

/** Refresh an open Markdown document after a comment sidecar changed on disk. */
export async function refreshNoteComments(path: string): Promise<void> {
  const normalized = normalizeNotesPath(path)
  if (!normalized) return
  const doc = documents[normalized]
  if (!doc || doc.kind !== 'markdown' || !doc.loaded) return
  try {
    doc.comments = await readNotesComments(normalized)
    if (commentsVisiblePreference(normalized) === undefined && doc.comments.length > 0) {
      doc.commentsVisible = true
    }
  } catch (error) {
    console.warn('[ditto] notes comments could not be refreshed', error)
  }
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

/** Reactive pane layout for the view. */
export const notesLayout = computed(() => workspaceTabs.layout)
export const notesActivePaneId = computed(() => workspaceTabs.activePaneId)
export const notesPaneWidths = computed(() => workspaceTabs.paneWidths)

/**
 * The user-facing list of side-by-side panels. Internally a panel is the same
 * record that used to be a tab; there is no tab strip any more.
 */
export const notesPanels = computed(() => paneTabs('a'))
export const notesActivePanelId = computed(() => paneActiveId('a'))

export function panelDocument(panel: NotesTab): NotesDocument | null {
  return documentOf(panel)
}

export function panelTitle(panel: NotesTab): string {
  return tabTitle(panel)
}

export function isPanelDirty(panel: NotesTab): boolean {
  return isTabDirty(panel)
}

export function focusedTabId(): string | null {
  return paneActiveId(workspaceTabs.activePaneId)
}

export function tabDocument(tab: NotesTab): NotesDocument | null {
  return documentOf(tab)
}

export function tabTitle(tab: NotesTab): string {
  return documentOf(tab)?.title || noteName(tab.documentId)
}

export function isTabDirty(tab: NotesTab): boolean {
  const doc = documentOf(tab)
  return Boolean(doc) && isDocumentDirty(doc!)
}

export function isTabConflict(tab: NotesTab): boolean {
  const doc = documentOf(tab)
  return Boolean(doc?.conflict || doc?.missing)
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
