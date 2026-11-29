<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
  type CSSProperties
} from 'vue'
import {
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  LayoutDashboard,
  Link2,
  ListTree,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Pencil,
  RefreshCw,
  Search,
  Settings,
  Shapes,
  Trash2
} from '@lucide/vue'
import {
  findNotesEntry,
  normalizeNotesName,
  notesDisplayName,
  notesFileExtension,
  isNotesCanvasPath,
  type NotesEntry
} from '@shared/notes'
import type { AiNotesEditRequest, AiOpenNote } from '@shared/ai-context'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import {
  notesBreadcrumbs,
  notesEntryLabel,
  notesOutline,
  notesWordStats,
  type NotesOutlineItem
} from '@renderer/features/notes/model'
import { notesFontStack } from '@renderer/features/notes/editor-fonts'
import { textLightnessShift, themeTextLightness } from '@renderer/features/notes/editor-colors'
import {
  onAppearanceApplied,
  state as appearanceState
} from '@renderer/stores/appearance'
import {
  closeNotesSettings,
  createCanvas,
  createFolder,
  createNote,
  discardMissingNote,
  flushNotesStore,
  hydrateNotesStore,
  moveEntry,
  noteName,
  state as notesState,
  openNotesSettings,
  overwriteConflictingNote,
  recreateMissingNote,
  refreshNotesStore,
  reloadConflictingNote,
  removeEntry,
  renameEntry,
  revealEntry,
  saveNow,
  setEntryIcon,
  setMode,
  setTreeWidth,
  suggestFolderName,
  suggestNoteName,
  toggleOutlineEnabled,
  toggleTreeCollapsed,
  toggleWideMode,
  updateDraft
} from '@renderer/features/notes/store'
import NotesTree from './NotesTree.vue'
import NotesTreeIcon from './NotesTreeIcon.vue'
import NotesEditor from './NotesEditor.vue'
import NotesSourceEditor from './NotesSourceEditor.vue'
import NotesCanvasView from './NotesCanvasView.vue'
import NotesOutlinePanel from './NotesOutlinePanel.vue'
import NotesSidebar from '@renderer/features/notes/sidebar/NotesSidebar.vue'
import {
  sidebarState,
  toggleNotesSidebar
} from '@renderer/features/notes/sidebar/store'
import NotesSettingsModal from './NotesSettingsModal.vue'
import NotesIconModal from './NotesIconModal.vue'
import NotesPromptModal from './NotesPromptModal.vue'
import NotesConfirmModal from './NotesConfirmModal.vue'
import NotesConflictModal from './NotesConflictModal.vue'
import NotesSearchModal from './NotesSearchModal.vue'
import NotesButton from './NotesButton.vue'
import { bindSurfaceCommands, unbindSurfaceCommands } from '@renderer/tools/commands'
import { notify } from '@renderer/stores/notices'
import { copyDittoLink } from '@renderer/tools/ditto-links/clipboard'
import {
  commandPaletteOpen,
  exitZenMode,
  toggleZenMode,
  zenMode
} from '@renderer/stores/ui'

type PromptKind = 'note' | 'folder' | 'canvas' | 'rename'

const prompt = reactive<{
  open: boolean
  kind: PromptKind
  entryKind: 'file' | 'folder'
  parent: string
  path: string
  initial: string
  error: string | null
}>({
  open: false,
  kind: 'note',
  entryKind: 'file',
  parent: '',
  path: '',
  initial: '',
  error: null
})

const deleteState = reactive<{ open: boolean; entry: NotesEntry | null }>({
  open: false,
  entry: null
})

const iconState = reactive<{ open: boolean; entry: NotesEntry | null }>({
  open: false,
  entry: null
})

const menu = reactive<{ open: boolean; x: number; y: number; entry: NotesEntry | null }>({
  open: false,
  x: 0,
  y: 0,
  entry: null
})

const conflictOpen = ref(false)
const searchOpen = ref(false)
const resolveBusy = ref(false)
const exportingPdf = ref(false)
let stopResize: (() => void) | null = null

const wordStats = computed(() => notesWordStats(notesState.draft))
const outlineItems = computed(() => notesOutline(notesState.draft))
const editorRef = ref<InstanceType<typeof NotesEditor> | null>(null)
const zenTrigger = ref<HTMLButtonElement | null>(null)
const sourceEditor = ref<{
  scrollToLine: (line: number) => void
  focusEditor: (position?: 'end' | 'keep') => void
  applyMarkdownReplacement: (
    oldText: string,
    newText: string
  ) => { ok: boolean; content?: string; error?: string }
  applyMarkdownInsert: (text: string) => { ok: boolean; content?: string; error?: string }
} | null>(null)
const workspaceStore = useWorkspaceStore()
const notesScrollKey = computed(() => {
  const workspaceId = workspaceStore.current.value?.id ?? ''
  const path = notesState.activePath ?? ''
  return workspaceId && path ? `${workspaceId}:${path}` : ''
})
const outlineVisible = ref(false)
let outlineHideTimer: ReturnType<typeof setTimeout> | null = null
const selectingText = ref(false)
let selectionDragStart: { x: number; y: number } | null = null
let selectionScroll: HTMLElement | null = null

/**
 * While the pointer is dragging a text selection, collapse the generated tail
 * space. The tail gives the caret room at the end of a note, but if it stays
 * in the scroll height the browser's selection autoscroll keeps moving the
 * scrollbar through empty space long after the last character. The tail is
 * restored on release. A click (no movement) never collapses it.
 */
function stopPointerSelection(): void {
  selectionDragStart = null
  selectionScroll = null
  selectingText.value = false
  window.removeEventListener('mousemove', onPointerSelectionMove, true)
  window.removeEventListener('mouseup', stopPointerSelection, true)
  window.removeEventListener('blur', stopPointerSelection)
  window.removeEventListener('mouseleave', stopPointerSelection)
}

function onPointerSelectionMove(event: MouseEvent): void {
  if (!selectionDragStart) return
  if ((event.buttons & 1) === 0) {
    stopPointerSelection()
    return
  }
  if (selectingText.value) return
  const moved =
    Math.hypot(
      event.clientX - selectionDragStart.x,
      event.clientY - selectionDragStart.y
    ) > 3
  if (!moved) return
  const nearBottom =
    selectionScroll !== null &&
    event.clientY >= selectionScroll.getBoundingClientRect().bottom - 64
  if (nearBottom) selectingText.value = true
}

function onPointerSelectionDown(event: MouseEvent): void {
  if (event.button !== 0) return
  const target = event.target as HTMLElement | null
  if (!target?.closest('.notes-prose, .cm-content')) return
  stopPointerSelection()
  selectionDragStart = { x: event.clientX, y: event.clientY }
  selectionScroll = target.closest<HTMLElement>('.notes-editor__scroll, .cm-scroller')
  window.addEventListener('mousemove', onPointerSelectionMove, true)
  window.addEventListener('mouseup', stopPointerSelection, true)
  window.addEventListener('blur', stopPointerSelection)
  window.addEventListener('mouseleave', stopPointerSelection)
}

function showOutline(): void {
  if (outlineHideTimer) {
    clearTimeout(outlineHideTimer)
    outlineHideTimer = null
  }
  outlineVisible.value = true
}

function hideOutline(): void {
  outlineVisible.value = false
}

function scheduleHideOutline(): void {
  if (outlineHideTimer) clearTimeout(outlineHideTimer)
  outlineHideTimer = setTimeout(() => {
    outlineVisible.value = false
    outlineHideTimer = null
  }, 160)
}

watch(
  () => notesState.activePath,
  () => {
    if (outlineHideTimer) clearTimeout(outlineHideTimer)
    outlineHideTimer = null
    outlineVisible.value = false
  }
)

watch(
  () => notesState.outlineEnabled,
  (enabled) => {
    if (enabled) return
    if (outlineHideTimer) clearTimeout(outlineHideTimer)
    outlineHideTimer = null
    outlineVisible.value = false
  }
)

function jumpToOutline(item: NotesOutlineItem): void {
  if (notesState.mode === 'source') {
    sourceEditor.value?.scrollToLine(item.line)
    return
  }
  const prose = document.querySelector('.notes-prose')
  if (!prose) return
  const headings = [...prose.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')]
  const sameLevel = headings.filter((heading) => heading.tagName === `H${item.level}`)
  const byText = sameLevel.find(
    (heading) => (heading.textContent ?? '').trim() === item.text
  )
  const target = byText ?? headings[item.index]
  target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

const activeTitle = computed(() =>
  notesState.activeFile ? noteName(notesState.activePath) : 'No note selected'
)

const isCanvas = computed(() => isNotesCanvasPath(notesState.activePath))

const breadcrumb = computed(() =>
  notesBreadcrumbs(notesState.activePath ?? '')
    .map((item) => item.label)
    .join(' / ')
)

const activeParent = computed(() => {
  if (!notesState.activePath) return ''
  const index = notesState.activePath.lastIndexOf('/')
  return index < 0 ? '' : notesState.activePath.slice(0, index)
})

const saveLabel = computed(() => {
  if (notesState.conflict) return 'CONFLICT'
  if (notesState.missing) return 'MISSING'
  switch (notesState.saveState) {
    case 'saving':
      return 'SAVING'
    case 'dirty':
      return 'UNSAVED'
    case 'error':
      return 'SAVE FAILED'
    case 'saved':
      return 'SAVED'
    default:
      return 'READY'
  }
})

const saveStateClass = computed(() => {
  if (notesState.conflict || notesState.missing || notesState.saveState === 'error') {
    return 'is-danger'
  }
  if (notesState.saveState === 'saving') return 'is-busy'
  if (notesState.saveState === 'dirty') return 'is-dirty'
  return 'is-saved'
})

/**
 * Theme base text lightness for the brightness slider. Read only after the
 * theme has actually painted (`onAppearanceApplied`): during a view transition
 * the document still reports the previous theme's colours, which used to bake a
 * wrong shift into the CSS variables until the next theme round-trip.
 */
const themeBaseLightness = ref(themeTextLightness(appearanceState.mode === 'light'))
function refreshThemeBaseLightness(): void {
  themeBaseLightness.value = themeTextLightness(appearanceState.mode === 'light')
}

let stopAppearanceApplied: (() => void) | null = null

const colorLightnessShift = computed(() => {
  // Touch the appearance state so a theme / mode switch recomputes the shift.
  void appearanceState.themeId
  void appearanceState.mode
  return textLightnessShift(
    notesState.editor.colorBrightness,
    appearanceState.mode === 'light',
    themeBaseLightness.value
  )
})

const editorStyle = computed<CSSProperties>(() => ({
  '--notes-editor-font': notesFontStack(
    notesState.editor.bodyFont,
    'var(--font-theme-body)',
    notesState.editor.bodyFontFallback
  ),
  '--notes-code-font': notesFontStack(
    notesState.editor.codeFont,
    'var(--font-theme-mono)',
    notesState.editor.codeFontFallback
  ),
  '--notes-editor-size': `${notesState.editor.fontSize}px`,
  '--notes-editor-line-height': String(notesState.editor.lineHeight),
  '--notes-text-brightness': `${notesState.editor.textBrightness}%`,
  '--notes-lightness-shift': String(colorLightnessShift.value)
}))

const promptTitle = computed(() => {
  if (prompt.kind === 'note') return 'New note'
  if (prompt.kind === 'folder') return 'New folder'
  if (prompt.kind === 'canvas') return 'New canvas'
  return 'Rename'
})

const promptKicker = computed(() => {
  if (prompt.kind === 'note') return 'NOTES / NEW NOTE'
  if (prompt.kind === 'folder') return 'NOTES / NEW FOLDER'
  if (prompt.kind === 'canvas') return 'NOTES / NEW CANVAS'
  return 'NOTES / RENAME'
})

const promptLabel = computed(() => {
  if (prompt.kind === 'folder' || (prompt.kind === 'rename' && prompt.entryKind === 'folder')) {
    return 'FOLDER NAME'
  }
  return prompt.kind === 'canvas' ? 'CANVAS NAME' : 'NOTE NAME'
})

const promptSubmit = computed(() => {
  if (prompt.kind === 'note') return 'CREATE NOTE'
  if (prompt.kind === 'folder') return 'CREATE FOLDER'
  if (prompt.kind === 'canvas') return 'CREATE CANVAS'
  return 'RENAME'
})

const menuEntry = computed(() => menu.entry)
const menuParent = computed(() => {
  const entry = menu.entry
  if (!entry) return ''
  return entry.kind === 'folder' ? entry.path : entry.path.split('/').slice(0, -1).join('/')
})

const conflictMode = computed<'conflict' | 'missing'>(() =>
  notesState.missing ? 'missing' : 'conflict'
)

watch(
  () => notesState.conflict || notesState.missing,
  (value) => {
    if (value) conflictOpen.value = true
  },
  { immediate: true }
)

function clearPrompt(): void {
  prompt.open = false
  prompt.error = null
  prompt.path = ''
}

function openNewNote(parent = activeParent.value): void {
  prompt.kind = 'note'
  prompt.entryKind = 'file'
  prompt.parent = parent
  prompt.path = ''
  prompt.initial = suggestNoteName(parent)
  prompt.error = null
  prompt.open = true
  menu.open = false
}

function openNewFolder(parent = activeParent.value): void {
  prompt.kind = 'folder'
  prompt.entryKind = 'folder'
  prompt.parent = parent
  prompt.path = ''
  prompt.initial = suggestFolderName(parent)
  prompt.error = null
  prompt.open = true
  menu.open = false
}

function openNewCanvas(parent = activeParent.value): void {
  prompt.kind = 'canvas'
  prompt.entryKind = 'file'
  prompt.parent = parent
  prompt.path = ''
  prompt.initial = ''
  prompt.error = null
  prompt.open = true
  menu.open = false
}

function openRename(entry: NotesEntry): void {
  prompt.kind = 'rename'
  prompt.entryKind = entry.kind
  prompt.parent = entry.kind === 'folder' ? entry.path : entry.path.split('/').slice(0, -1).join('/')
  prompt.path = entry.path
  prompt.initial = entry.kind === 'file' ? notesDisplayName(entry.name) : entry.name
  prompt.error = null
  prompt.open = true
  menu.open = false
}

function validatePrompt(value: string): string | null {
  const normalized = normalizeNotesName(value)
  if (!normalized) {
    return 'Use a name without / \\ : * ? " < > | and without a trailing dot.'
  }
  const folderTarget =
    prompt.kind === 'folder' || (prompt.kind === 'rename' && prompt.entryKind === 'folder')
  if (folderTarget && notesFileExtension(normalized)) {
    return 'Folder names must not end with a Markdown extension.'
  }
  return null
}

async function submitPrompt(value: string): Promise<void> {
  const error = validatePrompt(value)
  if (error) {
    prompt.error = error
    return
  }
  if (prompt.kind === 'note') {
    const entry = await createNote(prompt.parent, value)
    if (entry) clearPrompt()
    else prompt.error = notesState.error ?? 'Could not create the note.'
    return
  }
  if (prompt.kind === 'folder') {
    const entry = await createFolder(prompt.parent, value)
    if (entry) clearPrompt()
    else prompt.error = notesState.error ?? 'Could not create the folder.'
    return
  }
  if (prompt.kind === 'canvas') {
    const entry = await createCanvas(prompt.parent, value)
    if (entry) clearPrompt()
    else prompt.error = notesState.error ?? 'Could not create the canvas.'
    return
  }
  const entry = await renameEntry(prompt.path, value)
  if (entry) clearPrompt()
  else prompt.error = notesState.error ?? 'Could not rename the entry.'
}

function requestDelete(entry: NotesEntry): void {
  deleteState.entry = entry
  deleteState.open = true
  menu.open = false
}

function renameMenuEntry(): void {
  if (menu.entry) openRename(menu.entry)
}

function deleteMenuEntry(): void {
  if (menu.entry) requestDelete(menu.entry)
}

function revealMenuEntry(): void {
  const entry = menu.entry
  if (!entry) return
  menu.open = false
  void revealEntry(entry.path)
}

function renameActiveEntry(): void {
  if (!notesState.activePath) return
  const entry = findNotesEntry(notesState.entries, notesState.activePath)
  if (entry) openRename(entry)
}

function openIcon(entry: NotesEntry): void {
  iconState.entry = entry
  iconState.open = true
  menu.open = false
}

function openIconMenu(): void {
  if (menu.entry) openIcon(menu.entry)
}

function closeIcon(): void {
  iconState.open = false
  iconState.entry = null
}

async function saveIcon(iconId: string | null): Promise<void> {
  const entry = iconState.entry
  if (!entry) return
  const saved = await setEntryIcon(entry.path, iconId)
  if (saved) closeIcon()
}

async function confirmDelete(): Promise<void> {
  const entry = deleteState.entry
  if (!entry) return
  const removed = await removeEntry(entry.path)
  if (removed) {
    deleteState.open = false
    deleteState.entry = null
  }
}

async function onMove(path: string, targetFolder: string): Promise<void> {
  await moveEntry(path, targetFolder)
}

function openMenu(entry: NotesEntry, x: number, y: number): void {
  const width = 224
  const height = 326
  menu.entry = entry
  menu.x = Math.max(8, Math.min(x, window.innerWidth - width))
  menu.y = Math.max(8, Math.min(y, window.innerHeight - height))
  menu.open = true
}

function onTreeContext(entry: NotesEntry, x: number, y: number): void {
  openMenu(entry, x, y)
}

function copyMenuLink(): void {
  const entry = menu.entry
  menu.open = false
  if (!entry || entry.kind !== 'file') return
  void copyDittoLink({ module: 'notes', kind: 'file', id: entry.path })
}

function startResize(event: PointerEvent): void {
  if (notesState.treeCollapsed) return
  event.preventDefault()
  const startX = event.clientX
  const startWidth = notesState.treeWidth
  const move = (next: PointerEvent): void => {
    setTreeWidth(startWidth + next.clientX - startX)
  }
  const up = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    document.body.classList.remove('notes-resizing')
    stopResize = null
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  document.body.classList.add('notes-resizing')
  stopResize = up
}

async function onRefresh(): Promise<void> {
  await refreshNotesStore()
}

async function resolveReload(): Promise<void> {
  resolveBusy.value = true
  try {
    const ok = await reloadConflictingNote()
    if (ok) conflictOpen.value = false
  } finally {
    resolveBusy.value = false
  }
}

async function resolveOverwrite(): Promise<void> {
  resolveBusy.value = true
  try {
    const ok = await overwriteConflictingNote()
    if (ok) conflictOpen.value = false
  } finally {
    resolveBusy.value = false
  }
}

async function resolveRecreate(): Promise<void> {
  resolveBusy.value = true
  try {
    const ok = await recreateMissingNote()
    if (ok) conflictOpen.value = false
  } finally {
    resolveBusy.value = false
  }
}

async function resolveDiscard(): Promise<void> {
  resolveBusy.value = true
  try {
    await discardMissingNote()
    conflictOpen.value = false
  } finally {
    resolveBusy.value = false
  }
}

function modalOpen(): boolean {
  return (
    prompt.open ||
    deleteState.open ||
    iconState.open ||
    notesState.settingsOpen ||
    conflictOpen.value ||
    searchOpen.value
  )
}

function openSearch(): void {
  searchOpen.value = true
}

function focusActiveEditor(position: 'end' | 'keep' = 'end'): void {
  if (notesState.mode === 'wysiwyg') editorRef.value?.focusEditor(position)
  else sourceEditor.value?.focusEditor(position)
}

function enterZen(): void {
  if (zenMode.value || isCanvas.value || !notesState.activeFile || modalOpen()) return
  outlineVisible.value = false
  toggleZenMode()
  // Keep the caret / selection; the layout change must not move the cursor.
  void nextTick(() => focusActiveEditor('keep'))
}

function exitZen(): void {
  if (!zenMode.value) return
  exitZenMode()
  void nextTick(() => zenTrigger.value?.focus())
}

function toggleZen(): void {
  if (zenMode.value) exitZen()
  else enterZen()
}

// Zen is only for the Markdown editor. Opening a canvas / losing the file
// returns the normal shell instead of leaving an empty full-window surface.
watch(
  [isCanvas, () => notesState.activeFile?.path],
  ([canvas, activeId]) => {
    if (!zenMode.value) return
    if (canvas || !activeId) {
      exitZenMode()
      return
    }
    void nextTick(() => focusActiveEditor())
  }
)

/**
 * printToPDF reads the live DOM, so the note must be in WYSIWYG mode and every
 * image / web font must have settled before the main process prints it. The
 * timeout keeps one broken attachment from blocking the export forever.
 */
async function waitForPrintAssets(): Promise<void> {
  await document.fonts?.ready
  const images = Array.from(document.querySelectorAll<HTMLImageElement>('.notes-prose img'))
  const loaded = Promise.all(
    images.map((image) => {
      if (image.complete) return Promise.resolve()
      return new Promise<void>((resolve) => {
        image.addEventListener('load', () => resolve(), { once: true })
        image.addEventListener('error', () => resolve(), { once: true })
      })
    })
  )
  await Promise.race([
    loaded,
    new Promise<void>((resolve) => window.setTimeout(resolve, 3000))
  ])
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
  })
}

async function exportPdf(): Promise<void> {
  if (exportingPdf.value || isCanvas.value || !notesState.activeFile) return
  if (notesState.conflict || notesState.missing) return
  exportingPdf.value = true
  const previousMode = notesState.mode
  try {
    // SOURCE has no printable prose; switch temporarily and restore afterwards.
    if (previousMode === 'source') {
      setMode('wysiwyg')
      await nextTick()
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
    }
    await waitForPrintAssets()
    const result = await window.ditto?.notes?.exportPdf(noteName(notesState.activePath))
    if (!result) throw new Error('Notes export bridge is unavailable')
    if (result.error) throw new Error(result.error)
    if (!result.canceled) {
      notify({
        level: 'success',
        title: 'PDF EXPORTED',
        message: result.path ?? '',
        source: 'NOTES'
      })
    }
  } catch (error) {
    notify({
      level: 'error',
      title: 'PDF EXPORT FAILED',
      message: error instanceof Error ? error.message : 'Could not export the note as PDF',
      source: 'NOTES'
    })
  } finally {
    if (previousMode === 'source') {
      setMode(previousMode)
      void nextTick(() => focusActiveEditor('keep'))
    }
    exportingPdf.value = false
  }
}

/**
 * The document body is a click-to-focus surface. Clicks inside an editor or on
 * a control keep their native behaviour; a click on the soft margins outside
 * the text column moves focus into the active editor (WYSIWYG or SOURCE)
 * instead of leaving it on the page body.
 */
function onDocumentPaneClick(event: MouseEvent): void {
  if (event.button !== 0 || isCanvas.value || !notesState.activeFile || modalOpen()) return
  // Dragging a selection across blocks dispatches `click` on the common
  // ancestor, often `.notes-prose` itself. Never refocus (which moves the caret
  // to the end) while a live text selection exists.
  const domSelection = window.getSelection()
  if (domSelection && !domSelection.isCollapsed && domSelection.rangeCount > 0) return
  const target = event.target as HTMLElement | null
  if (!target) return
  if (
    target.closest(
      'button, a, input, textarea, select, .notes-media, .notes-toolbar, .notes-link-popover, .notes-outline-hover, .notes-loading, .notes-empty, .notes-menu'
    )
  ) {
    return
  }
  // Clicks on real editor content keep the editor's own caret placement. A
  // click on the ProseMirror root itself lands in its padding / below the last
  // block, so it is treated like the blank margin.
  const prose = target.closest('.notes-prose')
  if (prose && target !== prose) return
  if (target.closest('.cm-content, .cm-line')) return
  focusActiveEditor()
}

function onKeydown(event: KeyboardEvent): void {
  if (
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey &&
    !event.altKey &&
    event.code === 'KeyF'
  ) {
    if (modalOpen()) return
    event.preventDefault()
    searchOpen.value = true
    return
  }
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.code === 'Slash'
  ) {
    if (!notesState.activeFile || isCanvas.value || modalOpen()) return
    event.preventDefault()
    const nextMode = notesState.mode === 'wysiwyg' ? 'source' : 'wysiwyg'
    setMode(nextMode)
    void nextTick(() => {
      requestAnimationFrame(() => {
        const selector =
          nextMode === 'wysiwyg' ? '.notes-prose' : '.notes-source .cm-content'
        document.querySelector<HTMLElement>(selector)?.focus()
      })
    })
    return
  }
  if (event.key === 'Escape') {
    if (searchOpen.value) {
      event.preventDefault()
      searchOpen.value = false
      return
    }
    if (menu.open) {
      event.preventDefault()
      menu.open = false
      return
    }
    if (notesState.settingsOpen) {
      event.preventDefault()
      closeNotesSettings()
      return
    }
    if (deleteState.open) {
      event.preventDefault()
      deleteState.open = false
      return
    }
    if (iconState.open) {
      event.preventDefault()
      closeIcon()
      return
    }
    if (prompt.open) {
      event.preventDefault()
      clearPrompt()
      return
    }
    if (conflictOpen.value) {
      event.preventDefault()
      conflictOpen.value = false
      return
    }
    // Esc leaves Zen only when no other Notes surface owns the key. Tiptap /
    // CodeMirror and the slash / math editors call preventDefault when they
    // consume it; modals and the command palette are still above this page.
    if (
      zenMode.value &&
      !event.defaultPrevented &&
      !commandPaletteOpen.value &&
      !document.querySelector('.ui-modal__overlay')
    ) {
      event.preventDefault()
      exitZen()
    }
  }
}

let aiContextTimer: ReturnType<typeof setTimeout> | null = null
let stopAiEditRequest: (() => void) | null = null

function activeAiOpenNotes(): AiOpenNote[] {
  if (!notesState.activePath || !notesState.activeFile) return []
  return [{ path: notesState.activePath, name: noteName(notesState.activePath) }]
}

function publishAiContext(): void {
  const workspaceId = workspaceStore.current.value?.id
  if (!workspaceId || !window.ditto?.ai) return
  const active =
    notesState.activePath && notesState.activeFile
      ? {
          path: notesState.activePath,
          name: noteName(notesState.activePath),
          mode: isCanvas.value ? ('canvas' as const) : notesState.mode,
          dirty: notesState.draft !== notesState.savedContent,
          draft: notesState.draft
        }
      : null
  void window.ditto.ai
    .updateContext({ workspaceId, active, openNotes: activeAiOpenNotes() })
    .catch(() => undefined)
}

function scheduleAiContext(): void {
  if (aiContextTimer) clearTimeout(aiContextTimer)
  aiContextTimer = setTimeout(() => {
    aiContextTimer = null
    publishAiContext()
  }, 250)
}

function clearAiContext(): void {
  const workspaceId = workspaceStore.current.value?.id
  if (!workspaceId || !window.ditto?.ai) return
  void window.ditto.ai
    .updateContext({ workspaceId, active: null, openNotes: [] })
    .catch(() => undefined)
}

async function handleAiEditRequest(request: AiNotesEditRequest): Promise<void> {
  const bridge = window.ditto?.ai
  if (!bridge) return

  const fail = (error: string): void => {
    void bridge.respondNotesEdit({ requestId: request.requestId, ok: false, error })
  }

  if (!notesState.activeFile || request.path !== notesState.activePath) {
    fail('The note is no longer active.')
    return
  }
  if (isCanvas.value) {
    fail('Canvas files do not support AI text replacement.')
    return
  }

  const editor =
    notesState.mode === 'wysiwyg' ? editorRef.value : sourceEditor.value
  if (!editor?.applyMarkdownReplacement) {
    fail('The note editor is not ready.')
    return
  }

  const result =
    request.kind === 'insert'
      ? editor.applyMarkdownInsert(request.new)
      : editor.applyMarkdownReplacement(request.old, request.new)
  void bridge.respondNotesEdit({
    requestId: request.requestId,
    ok: result.ok,
    ...(result.error ? { error: result.error } : {}),
    ...(result.content !== undefined ? { content: result.content } : {})
  })
}

watch(
  () => [
    notesState.activePath,
    notesState.mode,
    notesState.draft,
    notesState.savedContent,
    workspaceStore.current.value?.id
  ],
  scheduleAiContext
)

watch(
  () => workspaceStore.current.value?.id,
  (workspaceId) => {
    if (!workspaceId || !window.ditto?.ai) return
    publishAiContext()
  }
)

onMounted(() => {
  void hydrateNotesStore()
  stopAiEditRequest =
    window.ditto?.ai?.onNotesEditRequest((request) => {
      void handleAiEditRequest(request)
    }) ?? null
  publishAiContext()
  refreshThemeBaseLightness()
  stopAppearanceApplied = onAppearanceApplied(refreshThemeBaseLightness)
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('mousedown', onPointerSelectionDown, true)
  bindSurfaceCommands('notes', {
    'notes.save': { run: () => void saveNow() },
    'notes.new-note': { run: () => openNewNote(), when: () => !modalOpen() },
    'notes.new-folder': { run: () => openNewFolder(), when: () => !modalOpen() },
    'notes.rename': {
      run: renameActiveEntry,
      when: () => !modalOpen() && Boolean(notesState.activeFile)
    },
    'notes.zen': {
      run: toggleZen,
      when: () => !modalOpen() && Boolean(notesState.activeFile) && !isCanvas.value
    },
    'notes.export-pdf': {
      run: () => void exportPdf(),
      when: () =>
        !modalOpen() &&
        Boolean(notesState.activeFile) &&
        !isCanvas.value &&
        !notesState.conflict &&
        !notesState.missing &&
        !exportingPdf.value
    }
  })
})

onBeforeUnmount(() => {
  stopResize?.()
  stopAiEditRequest?.()
  stopAiEditRequest = null
  stopAppearanceApplied?.()
  stopAppearanceApplied = null
  if (aiContextTimer) clearTimeout(aiContextTimer)
  aiContextTimer = null
  clearAiContext()
  if (outlineHideTimer) clearTimeout(outlineHideTimer)
  outlineHideTimer = null
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('mousedown', onPointerSelectionDown, true)
  stopPointerSelection()
  unbindSurfaceCommands('notes')
  exitZenMode()
  closeNotesSettings()
  deleteState.open = false
  iconState.open = false
  iconState.entry = null
  menu.open = false
  void flushNotesStore()
})
</script>

<template>
  <section
    class="notes-view"
    :class="{
      'is-wide': notesState.wideMode,
      'is-zen': zenMode,
      'is-selecting-text': selectingText
    }"
    :style="editorStyle"
  >
    <header v-if="!zenMode" class="notes-topbar">
      <div class="notes-brand">
        <span class="notes-brand__mark">
          <FileText :size="20" :stroke-width="1.4" />
        </span>
        <div class="notes-brand__copy">
          <span class="notes-brand__kicker">MODULE 03 / NOTES</span>
          <h1>Notes <span>快速笔记</span></h1>
        </div>
      </div>
      <div class="notes-actions">
        <button type="button" class="notes-action" @click="openNewNote()">
          <FilePlus2 :size="15" :stroke-width="1.7" />
          NEW NOTE
        </button>
        <button type="button" class="notes-action" @click="openNewFolder()">
          <FolderPlus :size="15" :stroke-width="1.7" />
          NEW FOLDER
        </button>
        <button
          ref="zenTrigger"
          type="button"
          class="notes-action"
          :disabled="!notesState.activeFile || isCanvas"
          title="Zen mode (F11)"
          @click="enterZen"
        >
          ZEN
        </button>
        <button
          type="button"
          class="notes-icon-button"
          title="Export note as PDF (A4)"
          :disabled="
            !notesState.activeFile ||
            isCanvas ||
            exportingPdf ||
            notesState.conflict ||
            notesState.missing
          "
          @click="exportPdf"
        >
          <Download :size="16" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          class="notes-icon-button"
          title="Search notes (Ctrl+Shift+F)"
          @click="openSearch"
        >
          <Search :size="16" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          class="notes-icon-button"
          title="Refresh file tree"
          :disabled="notesState.loading"
          @click="onRefresh()"
        >
          <RefreshCw :size="16" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          class="notes-icon-button"
          :class="{ 'is-active': sidebarState.open }"
          :title="sidebarState.open ? 'Close side panel' : 'Open side panel'"
          :aria-pressed="sidebarState.open"
          @click="toggleNotesSidebar"
        >
          <PanelRight :size="16" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          class="notes-icon-button"
          title="Notes settings"
          @click="openNotesSettings"
        >
          <Settings :size="16" :stroke-width="1.7" />
        </button>
      </div>
    </header>

    <div v-if="zenMode" class="notes-zen-bar">
      <span class="notes-zen-bar__label">ZEN</span>
      <span class="notes-zen-bar__title">{{ activeTitle }}</span>
      <span class="notes-zen-bar__state" :class="saveStateClass">{{ saveLabel }}</span>
      <button
        type="button"
        class="notes-zen-bar__exit"
        :title="sidebarState.open ? 'Close side panel' : 'Open side panel'"
        :aria-pressed="sidebarState.open"
        @click="toggleNotesSidebar"
      >
        <PanelRight :size="13" :stroke-width="1.7" />
      </button>
      <button
        type="button"
        class="notes-zen-bar__exit"
        title="Exit Zen mode (Esc)"
        @click="exitZen"
      >
        EXIT ZEN
        <kbd>ESC</kbd>
      </button>
    </div>

    <div
      class="notes-surface"
      :class="{
        'is-tree-collapsed': notesState.treeCollapsed,
        'is-sidebar-open': sidebarState.open
      }"
    >
      <aside
        v-if="!zenMode && !notesState.treeCollapsed"
        class="notes-tree-pane"
        :style="{ width: `${notesState.treeWidth}px` }"
      >
        <header class="notes-tree-head">
          <span>FILE TREE</span>
          <span>{{ notesState.totalFiles }} NOTES</span>
        </header>
        <NotesTree
          @context="onTreeContext"
          @move="onMove"
          @create-note="openNewNote"
          @create-folder="openNewFolder"
          @create-canvas="openNewCanvas"
        />
        <div class="notes-tree-resizer" title="Resize file tree" @pointerdown="startResize" />
      </aside>

      <section class="notes-doc">
        <div v-if="notesState.activeFile" class="notes-print-title" aria-hidden="true">
          <span>{{ activeParent ? `NOTES / ${activeParent}` : 'NOTES' }}</span>
          <h1>{{ activeTitle }}</h1>
        </div>
        <header v-if="!zenMode" class="notes-doc-head">
          <button
            v-if="notesState.treeCollapsed"
            type="button"
            class="notes-icon-button"
            title="Show file tree"
            @click="toggleTreeCollapsed"
          >
            <PanelLeftOpen :size="16" :stroke-width="1.7" />
          </button>
          <div class="notes-doc-title">
            <span class="notes-doc-path">{{ breadcrumb || 'NO FILE SELECTED' }}</span>
            <h2>{{ activeTitle }}</h2>
          </div>
          <span class="notes-save-state" :class="saveStateClass">{{ saveLabel }}</span>
          <button
            v-if="!isCanvas"
            type="button"
            class="notes-icon-button"
            :class="{ 'is-active': notesState.wideMode }"
            :title="notesState.wideMode ? 'Normal document width' : 'Wide document width'"
            :aria-pressed="notesState.wideMode"
            @click="toggleWideMode"
          >
            <Minimize2 v-if="notesState.wideMode" :size="16" :stroke-width="1.7" />
            <Maximize2 v-else :size="16" :stroke-width="1.7" />
          </button>
          <button
            v-if="notesState.activeFile && !isCanvas"
            type="button"
            class="notes-icon-button"
            :class="{ 'is-active': notesState.outlineEnabled }"
            :title="
              notesState.outlineEnabled
                ? 'Hide outline for this note'
                : 'Show outline for this note'
            "
            :aria-pressed="notesState.outlineEnabled"
            @click="toggleOutlineEnabled"
          >
            <ListTree :size="16" :stroke-width="1.7" />
          </button>
          <div v-if="!isCanvas" class="notes-mode-switch" role="group" aria-label="Editor mode">
            <button
              type="button"
              :class="{ 'is-active': notesState.mode === 'wysiwyg' }"
              title="WYSIWYG editor (Ctrl+/ toggles SOURCE)"
              @click="setMode('wysiwyg')"
            >
              WYSIWYG
            </button>
            <button
              type="button"
              :class="{ 'is-active': notesState.mode === 'source' }"
              title="SOURCE editor (Ctrl+/ toggles WYSIWYG)"
              @click="setMode('source')"
            >
              SOURCE
            </button>
          </div>
          <button
            v-if="!notesState.treeCollapsed"
            type="button"
            class="notes-icon-button"
            title="Hide file tree"
            @click="toggleTreeCollapsed"
          >
            <PanelLeftClose :size="16" :stroke-width="1.7" />
          </button>
        </header>

        <div v-if="notesState.conflict || notesState.missing" class="notes-inline-warning">
          <span>{{ notesState.conflict ? 'FILE CHANGED ON DISK' : 'FILE MISSING ON DISK' }}</span>
          <button type="button" @click="conflictOpen = true">RESOLVE</button>
        </div>

        <div v-if="notesState.error" class="notes-inline-error">
          <span>{{ notesState.error }}</span>
        </div>

        <div class="notes-doc-body" @click="onDocumentPaneClick">
          <div v-if="notesState.loading && !notesState.loaded" class="notes-loading">
            <span class="notes-loading__pulse" />
            LOADING NOTES…
          </div>
          <template v-else-if="notesState.activeFile">
            <NotesCanvasView v-if="isCanvas" :key="notesState.activePath ?? 'canvas'" />
            <NotesEditor
              v-else-if="notesState.mode === 'wysiwyg'"
              :key="notesState.activePath ?? 'note'"
              ref="editorRef"
              :model-value="notesState.draft"
              :tab-size="notesState.editor.tabSize"
              :show-toolbar="notesState.editor.showToolbar"
              :slash-menu="notesState.editor.slashMenu"
              :scroll-key="notesScrollKey"
              @update:model-value="updateDraft"
            />
            <NotesSourceEditor
              v-else
              ref="sourceEditor"
              :key="notesState.activePath ?? 'source'"
              :model-value="notesState.draft"
              :scroll-key="notesScrollKey"
              @update:model-value="updateDraft"
            />
          </template>
          <div v-else class="notes-empty">
            <FileText :size="36" :stroke-width="1.1" />
            <h2>No note open</h2>
            <p>Create a note or select one from the file tree.</p>
            <NotesButton variant="primary" @click="openNewNote()">
              <FilePlus2 :size="15" :stroke-width="1.7" />
              NEW NOTE
            </NotesButton>
          </div>
          <div
            v-if="!zenMode && notesState.activeFile && notesState.outlineEnabled && !isCanvas"
            class="notes-outline-hover"
            :class="[
              `is-${notesState.outlineSide}`,
              { 'is-visible': outlineVisible }
            ]"
            @mouseenter="showOutline"
            @mouseleave="scheduleHideOutline"
            @focusin="showOutline"
            @focusout="scheduleHideOutline"
          >
            <button
              type="button"
              class="notes-outline-handle"
              title="Show outline"
              aria-label="Show outline"
              @click="showOutline"
            >
              <span v-for="line in 4" :key="line" />
            </button>
            <NotesOutlinePanel
              v-if="outlineVisible"
              :items="outlineItems"
              @jump="jumpToOutline"
            />
          </div>
        </div>

        <footer v-if="!zenMode && notesState.activeFile" class="notes-doc-foot">
          <template v-if="!isCanvas">
            <span>{{ wordStats.words }} WORDS</span>
            <span>{{ wordStats.characters }} CHARS</span>
            <span>{{ wordStats.lines }} LINES</span>
          </template>
          <span v-else>JSON CANVAS</span>
          <span class="notes-doc-foot__path">{{ notesState.activePath }}</span>
          <span>{{ saveLabel }}</span>
        </footer>
      </section>

      <NotesSidebar v-if="sidebarState.open" />
    </div>

    <Teleport to="body">
      <div
        v-if="menu.open"
        class="notes-menu__scrim"
        @click="menu.open = false"
        @contextmenu.prevent
      />
      <div
        v-if="menu.open && menuEntry"
        class="notes-menu"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        role="menu"
        @click.stop
      >
        <div class="notes-menu__head">
          <NotesTreeIcon :kind="menuEntry.kind" :icon-id="menuEntry.iconId" />
          <span>{{ notesEntryLabel(menuEntry) }}</span>
        </div>
        <button type="button" class="notes-menu__item" @click="openNewNote(menuParent)">
          <FilePlus2 :size="14" :stroke-width="1.7" />
          NEW NOTE HERE
        </button>
        <button type="button" class="notes-menu__item" @click="openNewFolder(menuParent)">
          <FolderPlus :size="14" :stroke-width="1.7" />
          NEW FOLDER HERE
        </button>
        <button type="button" class="notes-menu__item" @click="openNewCanvas(menuParent)">
          <LayoutDashboard :size="14" :stroke-width="1.7" />
          NEW CANVAS HERE
        </button>
        <button
          v-if="menuEntry.kind === 'file'"
          type="button"
          class="notes-menu__item"
          @click="copyMenuLink"
        >
          <Link2 :size="14" :stroke-width="1.7" />
          COPY DITTO LINK
        </button>
        <button type="button" class="notes-menu__item" @click="renameMenuEntry">
          <Pencil :size="14" :stroke-width="1.7" />
          RENAME
        </button>
        <button type="button" class="notes-menu__item" @click="revealMenuEntry">
          <FolderOpen :size="14" :stroke-width="1.7" />
          SHOW IN FOLDER
        </button>
        <button type="button" class="notes-menu__item" @click="openIconMenu">
          <Shapes :size="14" :stroke-width="1.7" />
          SET ICON
        </button>
        <button
          type="button"
          class="notes-menu__item is-danger"
          @click="deleteMenuEntry"
        >
          <Trash2 :size="14" :stroke-width="1.7" />
          DELETE
        </button>
      </div>
    </Teleport>

    <NotesPromptModal
      :open="prompt.open"
      :kicker="promptKicker"
      :title="promptTitle"
      :label="promptLabel"
      :initial-value="prompt.initial"
      :submit-label="promptSubmit"
      :busy="notesState.busy"
      :error="prompt.error"
      @submit="submitPrompt"
      @close="clearPrompt"
    />

    <NotesConfirmModal
      :open="deleteState.open"
      kicker="NOTES / DELETE"
      title="Move to recycle bin?"
      :message="
        deleteState.entry
          ? `Move “${notesEntryLabel(deleteState.entry)}” to the recycle bin? ${
              deleteState.entry.kind === 'folder' ? 'Every note inside moves with it.' : ''
            }`
          : ''
      "
      confirm-label="MOVE TO RECYCLE BIN"
      :busy="notesState.busy"
      danger
      @confirm="confirmDelete"
      @close="deleteState.open = false"
    />

    <NotesSettingsModal :open="notesState.settingsOpen" @close="closeNotesSettings" />

    <NotesSearchModal :open="searchOpen" @close="searchOpen = false" />

    <NotesIconModal
      :open="iconState.open"
      :entry="iconState.entry"
      :busy="notesState.busy"
      @save="saveIcon"
      @close="closeIcon"
    />

    <NotesConflictModal
      :open="conflictOpen"
      :mode="conflictMode"
      :path="notesState.activePath ?? ''"
      :busy="resolveBusy"
      @reload="resolveReload"
      @overwrite="resolveOverwrite"
      @recreate="resolveRecreate"
      @discard="resolveDiscard"
      @close="conflictOpen = false"
    />
  </section>
</template>
