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
  AppWindow,
  Columns2,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  Layers,
  LayoutDashboard,
  Link2,
  Milestone,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Pencil,
  Save,
  Shapes,
  Tags,
  Trash2
} from '@lucide/vue'
import { PANEL_IDS } from '@shared/panels'
import {
  findNotesEntry,
  normalizeNotesName,
  notesDisplayName,
  notesFileExtension,
  isNotesCanvasPath,
  isNotesTimelinePath,
  type NotesEntry
} from '@shared/notes'
import type { FilesEntry } from '@shared/files'
import type {
  AiNotesEditRequest,
  AiOpenNote,
  AiOpenPdf,
  AiPdfRequest
} from '@shared/ai-context'
import {
  AI_CONTEXT_MAX_OPEN_PDFS,
  AI_CONTEXT_MAX_PDF_SELECTION_CHARS
} from '@shared/ai-context'
import { readPdfPages, renderPdfPage } from '@renderer/features/notes/pdf-service'
import {
  notesPdfViewRevision,
  notesPdfViews
} from '@renderer/features/notes/pdf-view-state'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { notesEntryLabel } from '@renderer/features/notes/model'
import {
  renderPdfExcerptMarkdown,
  sanitizePdfExcerptData,
  type PdfExcerptData
} from '@shared/notes-pdf-excerpt'
import {
  onPdfExcerptLocate,
  type PdfExcerptLocateEvent
} from '@renderer/features/notes/pdf-excerpt-navigation'
import { NOTES_COLLECTION_DEFAULT_MODE } from '@renderer/features/notes/collection-model'
import { notesFontStack } from '@renderer/features/notes/editor-fonts'
import { textLightnessShift, themeTextLightness } from '@renderer/features/notes/editor-colors'
import {
  onAppearanceApplied,
  state as appearanceState
} from '@renderer/stores/appearance'
import {
  activateTab,
  activeMode,
  addPdfReference,
  appendMarkdownToDocument,
  closeNotesSettings,
  closeTab,
  createCanvas,
  createFolder,
  createNote,
  createTimeline,
  discardMissingNote,
  flushNotesStore,
  focusedTabId,
  hydrateNotesStore,
  moveEntry,
  moveTab,
  noteName,
  notesActivePanelId,
  notesPanels,
  panelDocument,
  panelTitle,
  restoreNotesPanels,
  state as notesState,
  openNote,
  openNotesSettings,
  openPdf,
  overwriteConflictingNote,
  recreateMissingNote,
  refreshNoteComments,
  refreshNotesStore,
  reloadConflictingNote,
  removeEntry,
  renameEntry,
  revealEntry,
  saveNow,
  setEntryIcon,
  isCollectionFolder,
  openCollection,
  setFolderCollection,
  setTabMode,
  setTreeWidth,
  suggestFolderName,
  suggestNoteName,
  tabDocument,
  tabMode,
  toggleTreeCollapsed
} from '@renderer/features/notes/store'
import { onNotesCommentsChanged } from '@renderer/features/notes/repository'
import {
  createViewTemplateId,
  readViewTemplates,
  writeViewTemplates,
  type NotesViewTemplate,
  type NotesViewTemplatePanel
} from '@renderer/features/notes/view-templates'
import NotesTree from './NotesTree.vue'
import NotesTreeMenu from './NotesTreeMenu.vue'
import FilePicker from '@renderer/components/FilePicker.vue'
import NotesDocumentPane from './NotesDocumentPane.vue'
import NotesTreeIcon from './NotesTreeIcon.vue'
import NotesSidebar from '@renderer/features/notes/sidebar/NotesSidebar.vue'
import {
  closeNotesSidebar,
  openNotesSidebar,
  sidebarState,
  toggleNotesSidebar
} from '@renderer/features/notes/sidebar/store'
import NotesSettingsModal from './NotesSettingsModal.vue'
import NotesIconModal from './NotesIconModal.vue'
import NotesPromptModal from './NotesPromptModal.vue'
import NotesConfirmModal from './NotesConfirmModal.vue'
import NotesConflictModal from './NotesConflictModal.vue'
import NotesSearchModal from './NotesSearchModal.vue'
import NotesTagIndexModal from './NotesTagIndexModal.vue'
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

type PromptKind = 'note' | 'folder' | 'canvas' | 'timeline' | 'rename'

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
const tagIndexOpen = ref(false)
const resolveBusy = ref(false)
const exportingPdf = ref(false)
let stopResize: (() => void) | null = null

const workspaceStore = useWorkspaceStore()
const selectingText = ref(false)
let selectionDragStart: { x: number; y: number } | null = null
let selectionScroll: HTMLElement | null = null

/** Panel component handles, used for the AI edit bridge and Zen focus. */
type NotesPanelExpose = {
  focusEditor: (position?: 'end' | 'keep') => void
  applyMarkdownReplacement: (
    oldText: string,
    newText: string
  ) => { ok: boolean; content?: string; error?: string }
  applyMarkdownInsert: (text: string) => { ok: boolean; content?: string; error?: string }
  applyMarkdownContent: (
    expected: string,
    text: string
  ) => { ok: boolean; content?: string; error?: string }
  focusPdfExcerpt: (data: PdfExcerptData) => Promise<boolean>
  applyCanvasDocument: (
    expectedOld: string,
    text: string
  ) => { ok: boolean; content?: string; error?: string }
  applyTimelineDocument: (
    expectedOld: string,
    text: string
  ) => { ok: boolean; content?: string; error?: string }
  preparePdfPrint: () => Promise<{ ok: boolean; error?: string }>
  finishPdfPrint: () => void
  scrollToLine: (line: number) => void
  openFind: () => void
  closeFind: (focusEditor?: boolean) => boolean
}
const panelRefs = new Map<string, NotesPanelExpose>()

function setPanelRef(panelId: string, instance: unknown): void {
  if (instance) panelRefs.set(panelId, instance as NotesPanelExpose)
  else panelRefs.delete(panelId)
}

const paneContainer = ref<HTMLElement | null>(null)
const paneWidth = ref(0)
let paneObserver: ResizeObserver | null = null

const PANEL_MIN_WIDTH = 300
const PANEL_COLLAPSED_WIDTH = 48
const PANEL_GAP = 6

/** How many panels keep a full body; the rest collapse to a title strip. */
const fullPanelCount = computed(() => {
  const count = notesPanels.value.length
  if (!count) return 0
  const width = paneWidth.value || 1200
  for (let full = count; full >= 1; full -= 1) {
    const required =
      full * PANEL_MIN_WIDTH +
      (count - full) * PANEL_COLLAPSED_WIDTH +
      (count - 1) * PANEL_GAP
    if (required <= width) return full
  }
  return 1
})

function isCollapsedPanel(panelId: string): boolean {
  const index = notesPanels.value.findIndex((panel) => panel.id === panelId)
  return index >= fullPanelCount.value
}

/* ----- panel widths ------------------------------------------------------ */

const PANEL_DRAG_MIN = 220
const PANEL_WEIGHTS_KEY = 'ditto:notes:panel-weights'

/**
 * Relative widths of the expanded panels. Stored as pixel-equivalent numbers so
 * a drag only changes the two neighbours; flex-grow normalizes them, so the
 * ratios survive a window resize.
 */
const panelWeights = ref<number[]>([])

function panelWeightsKey(): string {
  return `${PANEL_WEIGHTS_KEY}:${workspaceStore.current.value?.id ?? 'default'}`
}

function readPanelWeights(count: number): number[] {
  if (count <= 0) return []
  try {
    const raw = window.localStorage.getItem(panelWeightsKey())
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (
        Array.isArray(parsed) &&
        parsed.length === count &&
        parsed.every((value) => typeof value === 'number' && Number.isFinite(value) && value > 0)
      ) {
        return parsed as number[]
      }
    }
  } catch {
    // Corrupt or unavailable storage: fall back to equal widths.
  }
  return Array.from({ length: count }, () => 1)
}

function persistPanelWeights(): void {
  try {
    window.localStorage.setItem(panelWeightsKey(), JSON.stringify(panelWeights.value))
  } catch {
    // Losing the ratio is harmless.
  }
}

watch(
  () => [notesPanels.value.length, workspaceStore.current.value?.id] as const,
  ([count]) => {
    panelWeights.value = readPanelWeights(count)
  },
  { immediate: true }
)

function panelStyle(panelId: string): CSSProperties | undefined {
  const index = notesPanels.value.findIndex((panel) => panel.id === panelId)
  if (index < 0 || index >= fullPanelCount.value) return undefined
  return { flexGrow: String(panelWeights.value[index] ?? 1), flexBasis: '0%' }
}

/** Drag the divider between panel `boundary - 1` and panel `boundary`. */
function startPanelResize(event: PointerEvent, boundary: number): void {
  if (event.button !== 0) return
  const container = paneContainer.value
  const full = fullPanelCount.value
  if (!container || boundary <= 0 || boundary >= full) return
  event.preventDefault()

  const panes = [...container.querySelectorAll<HTMLElement>(':scope > .notes-pane')]
  const left = panes[boundary - 1]
  const right = panes[boundary]
  if (!left || !right) return

  // Pixel widths keep the other panels' ratios intact during this drag.
  const weights = panes
    .slice(0, full)
    .map((pane) => pane.getBoundingClientRect().width || 1)
  const total = (weights[boundary - 1] ?? 1) + (weights[boundary] ?? 1)
  const startLeft = weights[boundary - 1] ?? 1
  const startX = event.clientX

  const move = (next: PointerEvent): void => {
    const delta = next.clientX - startX
    const leftWidth = Math.min(total - PANEL_DRAG_MIN, Math.max(PANEL_DRAG_MIN, startLeft + delta))
    weights[boundary - 1] = leftWidth
    weights[boundary] = total - leftWidth
    panelWeights.value = [...weights]
  }
  const up = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    document.body.classList.remove('notes-resizing')
    persistPanelWeights()
    stopResize = null
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  document.body.classList.add('notes-resizing')
  stopResize = up
}

function resetPanelWidths(): void {
  panelWeights.value = Array.from({ length: notesPanels.value.length }, () => 1)
  persistPanelWeights()
}

/* ----- saved views ------------------------------------------------------- */

const viewTemplates = ref<NotesViewTemplate[]>([])

const viewPrompt = reactive<{
  open: boolean
  mode: 'create' | 'rename'
  templateId: string | null
  overwriteId: string | null
  initial: string
  title: string
  label: string
  submitLabel: string
  error: string | null
}>({
  open: false,
  mode: 'create',
  templateId: null,
  overwriteId: null,
  initial: '',
  title: 'Save current view',
  label: 'VIEW TITLE',
  submitLabel: 'SAVE VIEW',
  error: null
})

const viewConfirm = reactive<{
  open: boolean
  kind: 'overwrite' | 'delete'
  template: NotesViewTemplate | null
  pendingTitle: string
}>({
  open: false,
  kind: 'overwrite',
  template: null,
  pendingTitle: ''
})

const viewConfirmTitle = computed(() =>
  viewConfirm.kind === 'delete' ? 'Delete this view?' : 'Overwrite this view?'
)
const viewConfirmMessage = computed(() => {
  const title = viewConfirm.template?.title ?? ''
  if (viewConfirm.kind === 'delete') {
    return `Delete the saved view “${title}”? The notes and PDFs themselves are untouched.`
  }
  return `Replace “${title}” with the current panels, widths, editor modes, Zen and sidebar state?`
})
const viewConfirmLabel = computed(() =>
  viewConfirm.kind === 'delete' ? 'DELETE VIEW' : 'OVERWRITE'
)

function viewTemplatesWorkspaceId(): string {
  return workspaceStore.current.value?.id ?? 'default'
}

function reloadViewTemplates(): void {
  viewTemplates.value = readViewTemplates(viewTemplatesWorkspaceId())
}

watch(() => workspaceStore.current.value?.id, reloadViewTemplates, { immediate: true })

function captureViewPanels(): NotesViewTemplatePanel[] {
  const panels: NotesViewTemplatePanel[] = []
  for (const panel of notesPanels.value) {
    const document = panelDocument(panel)
    if (!document) continue
    const collectionState = panel.collection
      ? {
          collection: panel.collection,
          ...(panel.collectionMode !== NOTES_COLLECTION_DEFAULT_MODE
            ? { collectionMode: panel.collectionMode }
            : {}),
          ...(panel.collectionRails.length ? { collectionRails: panel.collectionRails } : {})
        }
      : {}
    if (document.kind === 'pdf' && document.fileId) {
      panels.push({
        fileId: document.fileId,
        ...collectionState
      })
      continue
    }
    if (document.path) {
      panels.push({
        path: document.path,
        mode: document.kind === 'markdown' ? tabMode(panel) : null,
        ...collectionState
      })
    }
  }
  return panels
}

function activePanelIndex(): number {
  const index = notesPanels.value.findIndex((panel) => panel.id === notesActivePanelId.value)
  return index < 0 ? 0 : index
}

function suggestedViewTitle(): string {
  const titles = notesPanels.value.map((panel) => panelTitle(panel)).filter(Boolean)
  if (!titles.length) return 'Untitled view'
  const joined = titles.slice(0, 2).join(' + ')
  return joined.length > 60 ? `${joined.slice(0, 57)}…` : joined
}

function openSaveViewPrompt(): void {
  if (!notesPanels.value.length) {
    notify({
      level: 'warning',
      title: 'NOTHING TO SAVE',
      message: 'Open at least one note or PDF before saving a view.',
      source: 'NOTES'
    })
    return
  }
  viewPrompt.mode = 'create'
  viewPrompt.templateId = null
  viewPrompt.overwriteId = null
  viewPrompt.initial = suggestedViewTitle()
  viewPrompt.title = 'Save current view'
  viewPrompt.label = 'VIEW TITLE'
  viewPrompt.submitLabel = 'SAVE VIEW'
  viewPrompt.error = null
  viewPrompt.open = true
}

function openRenameViewPrompt(template: NotesViewTemplate): void {
  viewPrompt.mode = 'rename'
  viewPrompt.templateId = template.id
  viewPrompt.overwriteId = null
  viewPrompt.initial = template.title
  viewPrompt.title = 'Rename view'
  viewPrompt.label = 'VIEW TITLE'
  viewPrompt.submitLabel = 'RENAME'
  viewPrompt.error = null
  viewPrompt.open = true
}

function viewTitleTaken(title: string, exceptId: string | null): boolean {
  const normalized = title.toLocaleLowerCase()
  return viewTemplates.value.some(
    (template) => template.id !== exceptId && template.title.toLocaleLowerCase() === normalized
  )
}

const viewPromptSelectOptions = computed(() => {
  if (viewPrompt.mode !== 'create' || !viewTemplates.value.length) return []
  return [
    { value: '', label: 'NEW VIEW' },
    ...viewTemplates.value.map((template) => ({
      value: template.id,
      label: `OVERWRITE · ${template.title}`
    }))
  ]
})

function onViewPromptSelect(value: string): void {
  viewPrompt.overwriteId = value || null
  viewPrompt.error = null
  if (!value) {
    viewPrompt.initial = suggestedViewTitle()
    viewPrompt.submitLabel = 'SAVE VIEW'
    return
  }
  const target = viewTemplates.value.find((template) => template.id === value)
  if (!target) {
    viewPrompt.overwriteId = null
    viewPrompt.submitLabel = 'SAVE VIEW'
    return
  }
  viewPrompt.initial = target.title
  viewPrompt.submitLabel = 'OVERWRITE VIEW'
}

function snapshotViewValues(): {
  panels: NotesViewTemplatePanel[]
  active: number
  weights: number[]
  zen: boolean
  sidebarOpen: boolean
} | null {
  const panels = captureViewPanels()
  if (!panels.length) {
    notify({
      level: 'warning',
      title: 'NOTHING TO SAVE',
      message: 'Open at least one note or PDF before saving a view.',
      source: 'NOTES'
    })
    return null
  }
  const weights = [...panelWeights.value].slice(0, panels.length)
  return {
    panels,
    active: Math.min(activePanelIndex(), panels.length - 1),
    weights: weights.length === panels.length ? weights : [],
    zen: zenMode.value,
    sidebarOpen: sidebarState.open
  }
}

function persistViewTemplates(): boolean {
  if (writeViewTemplates(viewTemplatesWorkspaceId(), viewTemplates.value)) return true
  notify({
    level: 'warning',
    title: 'VIEW NOT SAVED',
    message: 'Local storage is unavailable, so the view could not be saved.',
    source: 'NOTES'
  })
  return false
}

function saveCurrentView(title: string): void {
  const snapshot = snapshotViewValues()
  if (!snapshot) return
  const now = Date.now()
  const template: NotesViewTemplate = {
    id: createViewTemplateId(),
    title,
    ...snapshot,
    createdAt: now,
    updatedAt: now
  }
  viewTemplates.value = [...viewTemplates.value, template]
  if (!persistViewTemplates()) {
    viewTemplates.value = viewTemplates.value.filter((item) => item.id !== template.id)
    return
  }
  notify({ level: 'info', title: 'VIEW SAVED', message: title, source: 'NOTES' })
}

function updateViewFromCurrent(template: NotesViewTemplate, title: string): void {
  const snapshot = snapshotViewValues()
  if (!snapshot) return
  template.title = title
  template.panels = snapshot.panels
  template.active = snapshot.active
  template.weights = snapshot.weights
  template.zen = snapshot.zen
  template.sidebarOpen = snapshot.sidebarOpen
  template.updatedAt = Date.now()
  if (!persistViewTemplates()) return
  notify({ level: 'info', title: 'VIEW UPDATED', message: title, source: 'NOTES' })
}

function submitViewPrompt(value: string): void {
  const title = value.trim()
  if (!title) return
  if (viewPrompt.mode === 'rename') {
    const target = viewTemplates.value.find((template) => template.id === viewPrompt.templateId)
    if (!target) {
      viewPrompt.open = false
      return
    }
    if (viewTitleTaken(title, target.id)) {
      viewPrompt.error = 'A view with this title already exists.'
      return
    }
    target.title = title
    target.updatedAt = Date.now()
    viewPrompt.open = false
    persistViewTemplates()
    notify({ level: 'info', title: 'VIEW RENAMED', message: title, source: 'NOTES' })
    return
  }

  const overwriteTarget = viewPrompt.overwriteId
    ? (viewTemplates.value.find((template) => template.id === viewPrompt.overwriteId) ?? null)
    : null
  if (overwriteTarget) {
    if (viewTitleTaken(title, overwriteTarget.id)) {
      viewPrompt.error = 'A view with this title already exists.'
      return
    }
    viewPrompt.open = false
    updateViewFromCurrent(overwriteTarget, title)
    return
  }

  viewPrompt.open = false
  const existing = viewTemplates.value.find(
    (template) => template.title.toLocaleLowerCase() === title.toLocaleLowerCase()
  )
  if (existing) {
    viewConfirm.kind = 'overwrite'
    viewConfirm.template = existing
    viewConfirm.pendingTitle = title
    viewConfirm.open = true
    return
  }
  saveCurrentView(title)
}

function openDeleteViewConfirm(template: NotesViewTemplate): void {
  viewConfirm.kind = 'delete'
  viewConfirm.template = template
  viewConfirm.pendingTitle = ''
  viewConfirm.open = true
}

function confirmViewOverwrite(): void {
  const template = viewConfirm.template
  const title = viewConfirm.pendingTitle.trim()
  viewConfirm.open = false
  viewConfirm.template = null
  viewConfirm.pendingTitle = ''
  if (template) updateViewFromCurrent(template, title || template.title)
}

function confirmViewDelete(): void {
  const template = viewConfirm.template
  viewConfirm.open = false
  viewConfirm.template = null
  if (!template) return
  viewTemplates.value = viewTemplates.value.filter((item) => item.id !== template.id)
  if (!persistViewTemplates()) {
    viewTemplates.value = readViewTemplates(viewTemplatesWorkspaceId())
    return
  }
  notify({ level: 'info', title: 'VIEW DELETED', message: template.title, source: 'NOTES' })
}

function restoreViewWeights(template: NotesViewTemplate, applied: number): number[] {
  if (template.panels.length !== applied || template.weights.length !== applied) {
    return Array.from({ length: applied }, () => 1)
  }
  return template.weights.map((weight) => (Number.isFinite(weight) && weight > 0 ? weight : 1))
}

async function applyViewTemplate(id: string): Promise<void> {
  if (zenMode.value) return
  const template = viewTemplates.value.find((item) => item.id === id)
  if (!template) return
  const outcome = await restoreNotesPanels(template.panels, template.active)
  if (outcome.status === 'blocked') {
    notify({
      level: 'warning',
      title: 'VIEW NOT SWITCHED',
      message:
        outcome.reason === 'conflict'
          ? 'Resolve the open note conflict before switching views.'
          : 'The open notes could not be saved, so the view was not switched.',
      source: 'NOTES'
    })
    return
  }
  if (outcome.status === 'empty') {
    notify({
      level: 'warning',
      title: 'VIEW IS EMPTY',
      message: 'None of the documents in this view are still available.',
      source: 'NOTES'
    })
    return
  }

  await nextTick()
  panelWeights.value = restoreViewWeights(template, outcome.applied)
  persistPanelWeights()
  if (template.sidebarOpen) openNotesSidebar()
  else closeNotesSidebar()
  if (template.zen) {
    await nextTick()
    enterZen()
  }
  notify({
    level: 'info',
    title: 'VIEW RESTORED',
    message: outcome.missing
      ? `${template.title} · ${outcome.missing} document${outcome.missing === 1 ? '' : 's'} missing`
      : template.title,
    source: 'NOTES'
  })
}

// Keep the focused panel visible: if it is one of the collapsed strips, swap it
// with the last full panel.
watch(notesActivePanelId, (panelId) => {
  if (panelId && isCollapsedPanel(panelId)) revealPanel(panelId)
})

const focusedDocument = computed(() => {
  const activeId = notesActivePanelId.value
  if (!activeId) return null
  const panel = notesPanels.value.find((item) => item.id === activeId)
  return panel ? tabDocument(panel) : null
})
const isPdf = computed(() => focusedDocument.value?.kind === 'pdf')

function focusedPane(): NotesPanelExpose | null {
  return panelRefs.get(notesActivePanelId.value ?? '') ?? null
}

const lastMarkdownPanelId = ref<string | null>(null)

watch(
  () => {
    const id = notesActivePanelId.value
    if (!id) return null
    const panel = notesPanels.value.find((item) => item.id === id)
    return panel && panelDocument(panel)?.kind === 'markdown' ? id : null
  },
  (id) => {
    if (id) lastMarkdownPanelId.value = id
  },
  { immediate: true }
)

function resolveExcerptTargetPanel() {
  const panels = notesPanels.value
  const preferred = lastMarkdownPanelId.value
    ? panels.find((panel) => panel.id === lastMarkdownPanelId.value)
    : null
  if (preferred && panelDocument(preferred)?.kind === 'markdown') return preferred
  return panels.find((panel) => panelDocument(panel)?.kind === 'markdown') ?? null
}

function insertPdfExcerpt(data: PdfExcerptData): void {
  const target = resolveExcerptTargetPanel()
  if (!target) {
    notify({
      level: 'warning',
      title: 'NO MARKDOWN NOTE',
      message: 'Open a Markdown note in this Notes window to create an excerpt.',
      source: 'NOTES'
    })
    return
  }
  const markdown = renderPdfExcerptMarkdown(data)
  if (!markdown) {
    notify({
      level: 'warning',
      title: 'PDF EXCERPT FAILED',
      message: 'The selected PDF text could not be converted to an excerpt.',
      source: 'NOTES'
    })
    return
  }
  const result = appendMarkdownToDocument(target.documentId, markdown)
  if (!result.ok) {
    notify({
      level: 'warning',
      title: 'PDF EXCERPT FAILED',
      message: result.error ?? 'The target note could not be updated.',
      source: 'NOTES'
    })
    return
  }
  notify({
    level: 'info',
    title: 'PDF EXCERPT ADDED',
    message: panelTitle(target),
    source: 'NOTES'
  })
}

async function focusPdfExcerptPanel(
  panelId: string,
  data: PdfExcerptData
): Promise<boolean> {
  if (!(await activateTab(panelId))) return false
  const deadline = Date.now() + 1500
  while (Date.now() < deadline) {
    await nextTick()
    const pane = panelRefs.get(panelId)
    if (pane?.focusPdfExcerpt && (await pane.focusPdfExcerpt(data))) return true
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  return false
}

function onPdfExcerptLocateRequest(event: PdfExcerptLocateEvent): void {
  const data = sanitizePdfExcerptData(event.detail)
  if (!data) return
  const panel = notesPanels.value.find((item) => {
    const doc = panelDocument(item)
    return doc?.kind === 'pdf' && doc.fileId === data.fileId
  })
  if (!panel) return
  event.preventDefault()
  void focusPdfExcerptPanel(panel.id, data).then((located) => {
    if (located) return
    notify({
      level: 'warning',
      title: 'PDF NOT FOCUSED',
      message: 'The source PDF could not be focused.',
      source: 'NOTES'
    })
  })
}

/** Expands a collapsed panel by swapping it with the last full one. */
function revealPanel(panelId: string): void {
  const index = notesPanels.value.findIndex((panel) => panel.id === panelId)
  if (index < 0) return
  if (index < fullPanelCount.value) {
    void activateTab(panelId)
    return
  }
  const anchor = notesPanels.value[fullPanelCount.value - 1]
  if (anchor) moveTab(panelId, anchor.id, false)
  void activateTab(panelId)
}

/**
 * Duplicates a panel's document into a new side-by-side panel. The Zen bar
 * omits the id and duplicates the focused document; a panel header passes its
 * own id so the action always targets the panel it sits in.
 */
function addPanel(panelId?: string): void {
  const source = panelId ? notesPanels.value.find((panel) => panel.id === panelId) : null
  const path = source ? source.documentId : notesState.activePath
  const pdf = source ? panelDocument(source) : focusedDocument.value
  if (pdf?.kind === 'pdf' && pdf.fileId) {
    void openPdf(pdf.fileId, pdf.title, { newPanel: true })
    return
  }
  if (path) void openNote(path, { newPanel: true })
}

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

const activeTitle = computed(() => {
  const doc = focusedDocument.value
  if (doc?.kind === 'pdf') return doc.title
  return notesState.activeFile ? noteName(notesState.activePath) : 'No note selected'
})

const isCanvas = computed(() => isNotesCanvasPath(notesState.activePath))
const isTimeline = computed(() => isNotesTimelinePath(notesState.activePath))
const isStructured = computed(() => isCanvas.value || isTimeline.value)

const activeParent = computed(() => {
  if (!notesState.activePath) return ''
  const index = notesState.activePath.lastIndexOf('/')
  return index < 0 ? '' : notesState.activePath.slice(0, index)
})

const saveLabel = computed(() => {
  if (isPdf.value) return 'READ ONLY'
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
  if (prompt.kind === 'timeline') return 'New timeline'
  return 'Rename'
})

const promptKicker = computed(() => {
  if (prompt.kind === 'note') return 'NOTES / NEW NOTE'
  if (prompt.kind === 'folder') return 'NOTES / NEW FOLDER'
  if (prompt.kind === 'canvas') return 'NOTES / NEW CANVAS'
  if (prompt.kind === 'timeline') return 'NOTES / NEW TIMELINE'
  return 'NOTES / RENAME'
})

const promptLabel = computed(() => {
  if (prompt.kind === 'folder' || (prompt.kind === 'rename' && prompt.entryKind === 'folder')) {
    return 'FOLDER NAME'
  }
  if (prompt.kind === 'canvas') return 'CANVAS NAME'
  if (prompt.kind === 'timeline') return 'TIMELINE NAME'
  return 'NOTE NAME'
})

const promptSubmit = computed(() => {
  if (prompt.kind === 'note') return 'CREATE NOTE'
  if (prompt.kind === 'folder') return 'CREATE FOLDER'
  if (prompt.kind === 'canvas') return 'CREATE CANVAS'
  if (prompt.kind === 'timeline') return 'CREATE TIMELINE'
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

function openNewTimeline(parent = activeParent.value): void {
  prompt.kind = 'timeline'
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
  prompt.entryKind = entry.kind === 'folder' ? 'folder' : 'file'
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
  if (prompt.kind === 'timeline') {
    const entry = await createTimeline(prompt.parent, value)
    if (entry) clearPrompt()
    else prompt.error = notesState.error ?? 'Could not create the timeline.'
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

function openMenuInNewPanel(): void {
  const entry = menu.entry
  if (!entry) return
  menu.open = false
  if (entry.kind === 'pdf') {
    if (entry.fileId) void openPdf(entry.fileId, entry.name, { newPanel: true })
    return
  }
  if (entry.kind !== 'file') return
  void openNote(entry.path, { newPanel: true })
}

function toggleMenuCollection(): void {
  const entry = menu.entry
  menu.open = false
  if (!entry || entry.kind !== 'folder') return
  void setFolderCollection(entry.path, !isCollectionFolder(entry.path))
}

async function openTagCollection(source: Parameters<typeof openCollection>[0]): Promise<void> {
  tagIndexOpen.value = false
  await openCollection(source)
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

/* ----- PDF references ---------------------------------------------------- */

const pdfPicker = reactive<{ open: boolean; parent: string }>({ open: false, parent: '' })

/** Target folder for a new reference: the active note's folder, else the root. */
function referenceParent(): string {
  const path = notesState.activePath
  return path ? path.split('/').slice(0, -1).join('/') : ''
}

function openPdfReferencePicker(parentPath = referenceParent()): void {
  pdfPicker.parent = parentPath
  pdfPicker.open = true
  menu.open = false
}

async function onPdfRefPicked(entry: FilesEntry): Promise<void> {
  const parent = pdfPicker.parent
  pdfPicker.open = false
  const ref = await addPdfReference(entry.id, entry.name, parent)
  if (ref) {
    notify({
      level: 'success',
      title: 'PDF REFERENCED',
      message: `${entry.name} now appears in the file tree.`,
      source: 'NOTES'
    })
    void openPdf(entry.id, entry.name)
  }
}

/** OS drop on the tree: import each PDF into Files, then reference it. */
async function onDropPdfFiles(files: File[], parentPath: string): Promise<void> {
  let added = 0
  let first: { id: string; name: string } | null = null
  for (const file of files) {
    try {
      const path = window.ditto?.files?.pathForFile(file)
      if (!path) continue
      const result = await window.ditto!.files.importPaths([path], null, 'hidden')
      const imported = result.files[0]
      if (!imported) continue
      if (await addPdfReference(imported.id, imported.name, parentPath)) {
        added += 1
        first = first ?? { id: imported.id, name: imported.name }
      }
    } catch (error) {
      notify({
        level: 'error',
        title: 'PDF IMPORT FAILED',
        message: error instanceof Error ? error.message : 'Could not import this PDF.',
        source: 'NOTES'
      })
    }
  }
  if (added > 0) {
    notify({
      level: 'success',
      title: 'PDF REFERENCED',
      message:
        added === 1
          ? 'The PDF is now in the file tree.'
          : `${added} PDFs are now in the file tree.`,
      source: 'NOTES'
    })
    if (first) void openPdf(first.id, first.name)
  }
}

function openMenu(entry: NotesEntry, x: number, y: number): void {
  const width = 224
  const height = 424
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
    searchOpen.value ||
    viewPrompt.open ||
    viewConfirm.open
  )
}

function openSearch(): void {
  searchOpen.value = true
}

function openNotesPanel(): void {
  void window.ditto?.panels?.show(PANEL_IDS.notesPanel)
}

function focusActiveEditor(position: 'end' | 'keep' = 'end'): void {
  focusedPane()?.focusEditor(position)
}

function enterZen(): void {
  if (zenMode.value || isStructured.value || (!notesState.activeFile && !isPdf.value)) return
  if (modalOpen()) return
  toggleZenMode()
  // Keep the caret / selection; the layout change must not move the cursor.
  void nextTick(() => focusActiveEditor('keep'))
}

function exitZen(): void {
  if (!zenMode.value) return
  exitZenMode()
  void nextTick(() => focusActiveEditor('keep'))
}

function toggleZen(): void {
  if (zenMode.value) exitZen()
  else enterZen()
}

// Zen is built around the Markdown editor. With one panel, focusing a canvas or
// losing the document returns the normal shell; with several panels the others
// may legitimately hold a canvas or a PDF, so only collapse when the focused
// panel cannot show a document anymore.
watch(
  [isStructured, () => focusedDocument.value?.id ?? '', () => notesPanels.value.length],
  ([structured, documentId]) => {
    if (!zenMode.value) return
    if (!documentId) {
      exitZenMode()
      return
    }
    if (structured) {
      if (notesPanels.value.length <= 1) exitZenMode()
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

async function exportPdf(panelId?: string): Promise<void> {
  if (exportingPdf.value) return
  if (panelId && notesActivePanelId.value !== panelId) {
    const activated = await activateTab(panelId)
    if (!activated) return
  }
  if ((isStructured.value && !isTimeline.value) || !notesState.activeFile) return
  if (notesState.conflict || notesState.missing) return
  exportingPdf.value = true
  const previousMode = activeMode()
  const tabId = focusedTabId()
  const canSwitchSource = !isStructured.value && previousMode === 'source' && Boolean(tabId)
  const timelinePane = isTimeline.value ? focusedPane() : null
  let timelinePrinting = isTimeline.value
  try {
    // SOURCE has no printable prose; switch temporarily and restore afterwards.
    if (isTimeline.value) {
      if (!timelinePane?.preparePdfPrint || !timelinePane.finishPdfPrint) {
        throw new Error('The timeline view is not ready')
      }
      const prepared = await timelinePane.preparePdfPrint()
      if (!prepared.ok) {
        throw new Error(prepared.error ?? 'Could not prepare the Timeline for export')
      }
    } else if (canSwitchSource && tabId) {
      setTabMode(tabId, 'wysiwyg')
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
    if (timelinePrinting) timelinePane?.finishPdfPrint()
    if (canSwitchSource && tabId) {
      setTabMode(tabId, previousMode)
      void nextTick(() => focusActiveEditor('keep'))
    }
    exportingPdf.value = false
  }
}

/** Cycles the focused panel; wraps around. */
function cycleFocusedTab(delta: number): void {
  const panels = notesPanels.value
  if (panels.length < 2) return
  const current = panels.findIndex((panel) => panel.id === notesActivePanelId.value)
  const next = panels[(current + delta + panels.length) % panels.length]
  if (next) void activateTab(next.id)
}

/** Focuses the nth panel (0-based). */
function activateFocusedTabAt(index: number): void {
  const target = notesPanels.value[index]
  if (target) void activateTab(target.id)
}

function closeFocusedTab(): void {
  const panelId = notesActivePanelId.value
  if (panelId) void closeTab(panelId)
}

/* ----- PDF drop --------------------------------------------------------- */

function droppedPdfFiles(event: DragEvent): File[] {
  return [...(event.dataTransfer?.files ?? [])].filter(
    (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  )
}

/**
 * During dragenter / dragover Chromium keeps `dataTransfer.files` empty
 * ("protected mode"), so the drop zone must be accepted from the item types.
 * Only a file whose declared type is `application/pdf` is accepted here; other
 * file drags keep their default handling (image drop into the editor, etc.).
 */
function draggingPdf(event: DragEvent): boolean {
  return [...(event.dataTransfer?.items ?? [])].some(
    (item) => item.kind === 'file' && item.type === 'application/pdf'
  )
}

/** The file tree owns its own PDF drop (import + reference). */
function dropsOnTree(event: DragEvent): boolean {
  const target = event.target as HTMLElement | null
  return Boolean(target?.closest?.('.notes-tree'))
}

function onPdfDragOver(event: DragEvent): void {
  if (dropsOnTree(event)) return
  if (!draggingPdf(event)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

async function onPdfDrop(event: DragEvent): Promise<void> {
  if (dropsOnTree(event)) return
  const files = droppedPdfFiles(event)
  if (!files.length) return
  event.preventDefault()
  event.stopPropagation()
  for (const file of files) {
    try {
      const path = window.ditto?.files?.pathForFile(file)
      if (!path) continue
      const result = await window.ditto!.files.importPaths([path], null, 'hidden')
      const imported = result.files[0]
      if (imported) await openPdf(imported.id, imported.name)
    } catch (error) {
      notify({
        level: 'error',
        title: 'PDF IMPORT FAILED',
        message: error instanceof Error ? error.message : 'Could not import this PDF.',
        source: 'NOTES'
      })
    }
  }
}

/**
 * Ctrl/Cmd+F is handled in the capture phase so CodeMirror's own search keymap
 * cannot open its panel first in SOURCE mode.
 */
function onFindShortcut(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
  if (event.code !== 'KeyF') return
  if (modalOpen() || !notesState.activeFile || isStructured.value || isPdf.value) return
  event.preventDefault()
  event.stopPropagation()
  focusedPane()?.openFind()
}

function onKeydown(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    if (event.code === 'KeyW') {
      if (modalOpen()) return
      event.preventDefault()
      closeFocusedTab()
      return
    }
    if (event.code === 'Tab') {
      if (modalOpen() || event.defaultPrevented) return
      event.preventDefault()
      cycleFocusedTab(event.shiftKey ? -1 : 1)
      return
    }
    if (!event.shiftKey && !event.defaultPrevented) {
      const match = /^Digit([1-9])$/.exec(event.code)
      if (match) {
        if (modalOpen()) return
        event.preventDefault()
        activateFocusedTabAt(Number(match[1]) - 1)
        return
      }
    }
  }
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
    if (!notesState.activeFile || isStructured.value || modalOpen()) return
    event.preventDefault()
    const nextMode = activeMode() === 'wysiwyg' ? 'source' : 'wysiwyg'
    const tabId = focusedTabId()
    if (tabId) setTabMode(tabId, nextMode)
    void nextTick(() => {
      requestAnimationFrame(() => {
        const selector =
          nextMode === 'wysiwyg' ? '.notes-prose' : '.notes-source .cm-content'
        const root =
          document.querySelector<HTMLElement>('.notes-pane.is-focused') ?? document
        root.querySelector<HTMLElement>(selector)?.focus()
      })
    })
    return
  }
  if (event.key === 'Escape') {
    if (focusedPane()?.closeFind()) {
      event.preventDefault()
      return
    }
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
let stopAiPdfRequest: (() => void) | null = null
let stopCommentsChanged: (() => void) | null = null
let stopPdfExcerptLocate: (() => void) | null = null

function activeAiOpenNotes(): AiOpenNote[] {
  const seen = new Set<string>()
  const result: AiOpenNote[] = []
  for (const tab of notesPanels.value) {
    const doc = tabDocument(tab)
    if (!doc || doc.kind === 'pdf') continue
    if (seen.has(tab.documentId)) continue
    seen.add(tab.documentId)
    result.push({ path: tab.documentId, name: noteName(tab.documentId) })
    if (result.length >= 20) return result
  }
  return result
}

/** Changes whenever the set of open panel documents changes, for AI context. */
const openTabSignature = computed(() =>
  notesPanels.value.map((panel) => panel.documentId ?? '').join('|')
)

/** PDF readers currently on screen, deduped by Files id, focused first. */
function activeAiOpenPdfs(): AiOpenPdf[] {
  const seen = new Set<string>()
  const result: AiOpenPdf[] = []
  const views = Object.values(notesPdfViews)
    .filter((view) => view.fileId && view.pageCount > 0)
    .sort(
      (a, b) => Number(b.focused) - Number(a.focused) || b.updatedAt - a.updatedAt
    )
  for (const view of views) {
    if (seen.has(view.fileId)) continue
    seen.add(view.fileId)
    result.push({
      fileId: view.fileId,
      title: view.title,
      page: view.page,
      pageCount: view.pageCount,
      updatedAt: view.updatedAt,
      focused: view.focused,
      selection: view.selection
        ? {
            ...view.selection,
            text: view.selection.text.slice(0, AI_CONTEXT_MAX_PDF_SELECTION_CHARS)
          }
        : null
    })
    if (result.length >= AI_CONTEXT_MAX_OPEN_PDFS) break
  }
  return result
}

function publishAiContext(): void {
  const workspaceId = workspaceStore.current.value?.id
  if (!workspaceId || !window.ditto?.ai) return
  const active =
    notesState.activePath && notesState.activeFile
      ? {
          path: notesState.activePath,
          name: noteName(notesState.activePath),
          mode: isCanvas.value
            ? ('canvas' as const)
            : isTimeline.value
              ? ('timeline' as const)
              : activeMode(),
          dirty: notesState.draft !== notesState.savedContent,
          draft: notesState.draft
        }
      : null
  void window.ditto.ai
    .updateContext({
      workspaceId,
      active,
      openNotes: activeAiOpenNotes(),
      pdfs: activeAiOpenPdfs()
    })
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
    .updateContext({ workspaceId, active: null, openNotes: [], pdfs: [] })
    .catch(() => undefined)
}

/**
 * The AI runtime asks this window to read PDF pages or render a page image:
 * pdf.js, its worker and the CMaps only exist in the renderer.
 */
async function handleAiPdfRequest(request: AiPdfRequest): Promise<void> {
  const bridge = window.ditto?.ai
  if (!bridge) return
  const result =
    request.kind === 'read'
      ? await readPdfPages(request)
      : await renderPdfPage(request)
  await bridge.respondPdf(result).catch(() => undefined)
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
  if (isTimeline.value) {
    if (request.kind !== 'timeline') {
      fail('Timeline files only accept Timeline add-tool edits.')
      return
    }
    const pane = focusedPane()
    if (!pane?.applyTimelineDocument) {
      fail('The timeline view is not ready.')
      return
    }
    const result = pane.applyTimelineDocument(request.old, request.new)
    void bridge.respondNotesEdit({
      requestId: request.requestId,
      ok: result.ok,
      ...(result.error ? { error: result.error } : {}),
      ...(result.content !== undefined ? { content: result.content } : {})
    })
    return
  }
  if (isCanvas.value) {
    if (request.kind !== 'canvas') {
      fail('Canvas files use the JSON canvas editor, not text replacement.')
      return
    }
    const pane = focusedPane()
    if (!pane?.applyCanvasDocument) {
      fail('The canvas editor is not ready.')
      return
    }
    const result = pane.applyCanvasDocument(request.old, request.new)
    void bridge.respondNotesEdit({
      requestId: request.requestId,
      ok: result.ok,
      ...(result.error ? { error: result.error } : {}),
      ...(result.content !== undefined ? { content: result.content } : {})
    })
    return
  }
  if (request.kind === 'canvas') {
    fail('Only Canvas files accept canvas edits.')
    return
  }

  const editor = focusedPane()
  if (!editor?.applyMarkdownReplacement) {
    fail('The note editor is not ready.')
    return
  }

  const result =
    request.kind === 'insert'
      ? editor.applyMarkdownInsert(request.new)
      : request.kind === 'content'
        ? editor.applyMarkdownContent(request.old, request.new)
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
    openTabSignature,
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

// Page, focus and text selection of every PDF reader feed the AI context.
watch(notesPdfViewRevision, scheduleAiContext)

onMounted(() => {
  void hydrateNotesStore()
  stopAiEditRequest =
    window.ditto?.ai?.onNotesEditRequest((request) => {
      void handleAiEditRequest(request)
    }) ?? null
  stopAiPdfRequest =
    window.ditto?.ai?.onPdfRequest((request) => {
      void handleAiPdfRequest(request)
    }) ?? null
  stopCommentsChanged = onNotesCommentsChanged((path) => {
    void refreshNoteComments(path)
  })
  stopPdfExcerptLocate = onPdfExcerptLocate(onPdfExcerptLocateRequest)
  publishAiContext()
  refreshThemeBaseLightness()
  stopAppearanceApplied = onAppearanceApplied(refreshThemeBaseLightness)
  if (typeof ResizeObserver !== 'undefined' && paneContainer.value) {
    paneObserver = new ResizeObserver((entries) => {
      paneWidth.value = entries[0]?.contentRect.width ?? 0
    })
    paneObserver.observe(paneContainer.value)
  }
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keydown', onFindShortcut, true)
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
      when: () =>
        !modalOpen() && (Boolean(notesState.activeFile) || isPdf.value) && !isStructured.value
    },
    'notes.export-pdf': {
      run: () => void exportPdf(),
      when: () =>
        !modalOpen() &&
        Boolean(notesState.activeFile) &&
        (!isStructured.value || isTimeline.value) &&
        !notesState.conflict &&
        !notesState.missing &&
        !exportingPdf.value
    }
  })
})

onBeforeUnmount(() => {
  stopResize?.()
  paneObserver?.disconnect()
  paneObserver = null
  stopAiEditRequest?.()
  stopAiEditRequest = null
  stopAiPdfRequest?.()
  stopAiPdfRequest = null
  stopCommentsChanged?.()
  stopCommentsChanged = null
  stopPdfExcerptLocate?.()
  stopPdfExcerptLocate = null
  stopAppearanceApplied?.()
  stopAppearanceApplied = null
  if (aiContextTimer) clearTimeout(aiContextTimer)
  aiContextTimer = null
  clearAiContext()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keydown', onFindShortcut, true)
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
    @dragover.capture="onPdfDragOver"
    @drop.capture="onPdfDrop"
  >
    <div v-if="zenMode" class="notes-zen-bar">
      <span class="notes-zen-bar__label">ZEN</span>
      <span class="notes-zen-bar__title">{{ activeTitle }}</span>
      <span class="notes-zen-bar__state" :class="saveStateClass">{{ saveLabel }}</span>
      <button
        type="button"
        class="notes-zen-bar__exit"
        title="New panel"
        aria-label="New panel"
        :disabled="!notesState.activePath && !isPdf"
        @click="addPanel()"
      >
        <Columns2 :size="13" :stroke-width="1.7" />
      </button>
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
        title="Save current view"
        aria-label="Save current view"
        @click="openSaveViewPrompt"
      >
        <Save :size="13" :stroke-width="1.7" />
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
        v-if="!zenMode"
        class="notes-tree-pane"
        :class="{ 'is-collapsed': notesState.treeCollapsed }"
        :style="notesState.treeCollapsed ? undefined : { width: `${notesState.treeWidth}px` }"
      >
        <header class="notes-tree-head" :class="{ 'is-rail': notesState.treeCollapsed }">
          <NotesTreeMenu
            :templates="viewTemplates"
            :can-save="notesPanels.length > 0"
            :zen-disabled="(!notesState.activeFile && !isPdf) || isStructured"
            :refreshing="notesState.loading"
            @new-note="openNewNote()"
            @new-folder="openNewFolder()"
            @apply-view="applyViewTemplate"
            @save-view="openSaveViewPrompt"
            @rename-view="openRenameViewPrompt"
            @remove-view="openDeleteViewConfirm"
            @tags="tagIndexOpen = true"
            @search="openSearch"
            @refresh="onRefresh"
            @panel="openNotesPanel"
            @zen="enterZen"
            @settings="openNotesSettings"
          />
          <template v-if="!notesState.treeCollapsed">
            <span class="notes-tree-head__title">FILE TREE</span>
            <div class="notes-tree-head__actions">
              <span class="notes-tree-head__count">{{ notesState.totalFiles }} NOTES</span>
              <button
                type="button"
                class="notes-icon-button"
                title="Open notes panel"
                aria-label="Open notes panel"
                @click="openNotesPanel"
              >
                <AppWindow :size="14" :stroke-width="1.7" />
              </button>
              <button
                type="button"
                class="notes-icon-button"
                title="Tags"
                aria-label="Tags"
                @click="tagIndexOpen = true"
              >
                <Tags :size="14" :stroke-width="1.7" />
              </button>
              <button
                type="button"
                class="notes-icon-button"
                title="Reference a PDF from Files"
                aria-label="Reference a PDF from Files"
                @click="openPdfReferencePicker()"
              >
                <FileText :size="14" :stroke-width="1.7" />
              </button>
              <button
                type="button"
                class="notes-icon-button"
                title="Hide file tree"
                aria-label="Hide file tree"
                @click="toggleTreeCollapsed"
              >
                <PanelLeftClose :size="14" :stroke-width="1.7" />
              </button>
            </div>
          </template>
          <button
            v-else
            type="button"
            class="notes-icon-button"
            title="Show file tree"
            aria-label="Show file tree"
            @click="toggleTreeCollapsed"
          >
            <PanelLeftOpen :size="14" :stroke-width="1.7" />
          </button>
        </header>
        <template v-if="!notesState.treeCollapsed">
          <NotesTree
            @context="onTreeContext"
            @move="onMove"
            @create-note="openNewNote"
            @create-folder="openNewFolder"
            @create-canvas="openNewCanvas"
            @create-timeline="openNewTimeline"
            @drop-pdf-files="onDropPdfFiles"
          />
          <div class="notes-tree-resizer" title="Resize file tree" @pointerdown="startResize" />
        </template>
      </aside>

      <div
        ref="paneContainer"
        class="notes-panes"
        :class="{ 'is-multi': notesPanels.length > 1 }"
      >
        <template v-for="(panel, index) in notesPanels" :key="panel.id">
          <div
            v-if="index > 0 && index < fullPanelCount"
            class="notes-pane-resizer"
            title="Drag to resize · double-click to reset"
            @pointerdown="startPanelResize($event, index)"
            @dblclick="resetPanelWidths"
          />
          <div v-else-if="index > 0" class="notes-pane-gap" />
          <NotesDocumentPane
            :ref="(element) => setPanelRef(panel.id, element)"
            :panel-id="panel.id"
            :zen="zenMode"
            :collapsed="isCollapsedPanel(panel.id)"
            :exporting="exportingPdf"
            :sidebar-open="sidebarState.open"
            :style="panelStyle(panel.id)"
            @new-note="openNewNote()"
            @new-panel="addPanel"
            @sidebar="toggleNotesSidebar"
            @export-pdf="exportPdf"
            @pdf-excerpt="insertPdfExcerpt"
            @resolve-conflict="conflictOpen = true"
            @reveal="revealPanel(panel.id)"
          />
        </template>
        <div v-if="!notesPanels.length" class="notes-empty notes-empty--page">
          <FileText :size="36" :stroke-width="1.1" />
          <h2>No panel open</h2>
          <p>Select a note from the file tree or create a new one.</p>
          <NotesButton variant="primary" @click="openNewNote()">
            <FilePlus2 :size="15" :stroke-width="1.7" />
            NEW NOTE
          </NotesButton>
        </div>
      </div>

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
          <NotesTreeIcon
            :kind="menuEntry.kind"
            :icon-id="menuEntry.iconId"
            :canvas="menuEntry.kind === 'file' && isNotesCanvasPath(menuEntry.path)"
            :timeline="menuEntry.kind === 'file' && isNotesTimelinePath(menuEntry.path)"
          />
          <span>{{ notesEntryLabel(menuEntry) }}</span>
        </div>
        <button
          v-if="menuEntry.kind !== 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="openNewNote(menuParent)"
        >
          <FilePlus2 :size="14" :stroke-width="1.7" />
          NEW NOTE HERE
        </button>
        <button
          v-if="menuEntry.kind !== 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="openNewFolder(menuParent)"
        >
          <FolderPlus :size="14" :stroke-width="1.7" />
          NEW FOLDER HERE
        </button>
        <button
          v-if="menuEntry.kind !== 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="openNewCanvas(menuParent)"
        >
          <LayoutDashboard :size="14" :stroke-width="1.7" />
          NEW CANVAS HERE
        </button>
        <button
          v-if="menuEntry.kind !== 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="openNewTimeline(menuParent)"
        >
          <Milestone :size="14" :stroke-width="1.7" />
          NEW TIMELINE HERE
        </button>
        <button
          type="button"
          class="notes-menu__item"
          @click="openPdfReferencePicker(menuParent)"
        >
          <FileText :size="14" :stroke-width="1.7" />
          REFERENCE PDF HERE
        </button>
        <button
          v-if="menuEntry.kind === 'file' || menuEntry.kind === 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="openMenuInNewPanel"
        >
          <Columns2 :size="14" :stroke-width="1.7" />
          OPEN IN NEW PANEL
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
        <button
          v-if="menuEntry.kind !== 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="renameMenuEntry"
        >
          <Pencil :size="14" :stroke-width="1.7" />
          RENAME
        </button>
        <button
          v-if="menuEntry.kind !== 'pdf'"
          type="button"
          class="notes-menu__item"
          @click="revealMenuEntry"
        >
          <FolderOpen :size="14" :stroke-width="1.7" />
          SHOW IN FOLDER
        </button>
        <button type="button" class="notes-menu__item" @click="openIconMenu">
          <Shapes :size="14" :stroke-width="1.7" />
          SET ICON
        </button>
        <button
          v-if="menuEntry.kind === 'folder'"
          type="button"
          class="notes-menu__item"
          @click="toggleMenuCollection"
        >
          <Layers :size="14" :stroke-width="1.7" />
          {{ isCollectionFolder(menuEntry.path) ? 'UNMARK COLLECTION' : 'MARK AS COLLECTION' }}
        </button>
        <button
          type="button"
          class="notes-menu__item is-danger"
          @click="deleteMenuEntry"
        >
          <Trash2 :size="14" :stroke-width="1.7" />
          {{ menuEntry.kind === 'pdf' ? 'REMOVE REFERENCE' : 'DELETE' }}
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
      :kicker="deleteState.entry?.kind === 'pdf' ? 'NOTES / REFERENCE' : 'NOTES / DELETE'"
      :title="
        deleteState.entry?.kind === 'pdf'
          ? 'Remove this PDF reference?'
          : 'Move to recycle bin?'
      "
      :message="
        deleteState.entry
          ? deleteState.entry.kind === 'pdf'
            ? `Remove “${notesEntryLabel(deleteState.entry)}” from the file tree? The PDF itself stays in Files.`
            : `Move “${notesEntryLabel(deleteState.entry)}” to the recycle bin? ${
                deleteState.entry.kind === 'folder' ? 'Every note inside moves with it.' : ''
              }`
          : ''
      "
      :confirm-label="
        deleteState.entry?.kind === 'pdf' ? 'REMOVE REFERENCE' : 'MOVE TO RECYCLE BIN'
      "
      :busy="notesState.busy"
      danger
      @confirm="confirmDelete"
      @close="deleteState.open = false"
    />

    <NotesPromptModal
      :open="viewPrompt.open"
      kicker="NOTES / VIEW"
      :title="viewPrompt.title"
      :label="viewPrompt.label"
      :initial-value="viewPrompt.initial"
      :submit-label="viewPrompt.submitLabel"
      :error="viewPrompt.error"
      :select-label="viewPrompt.mode === 'create' ? 'SAVE TO' : ''"
      :select-value="viewPrompt.overwriteId ?? ''"
      :select-options="viewPromptSelectOptions"
      @submit="submitViewPrompt"
      @select="onViewPromptSelect"
      @close="viewPrompt.open = false"
    />

    <NotesConfirmModal
      :open="viewConfirm.open"
      kicker="NOTES / VIEW"
      :title="viewConfirmTitle"
      :message="viewConfirmMessage"
      :confirm-label="viewConfirmLabel"
      :danger="viewConfirm.kind === 'delete'"
      @confirm="viewConfirm.kind === 'delete' ? confirmViewDelete() : confirmViewOverwrite()"
      @close="viewConfirm.open = false"
    />

    <FilePicker
      :open="pdfPicker.open"
      mode="file"
      initial-type="pdf"
      lock-type
      title="Reference a PDF from Files"
      empty-label="NO PDFS IN THIS WORKSPACE"
      @select="onPdfRefPicked"
      @close="pdfPicker.open = false"
    />

    <NotesSettingsModal :open="notesState.settingsOpen" @close="closeNotesSettings" />

    <NotesSearchModal :open="searchOpen" @close="searchOpen = false" />

    <NotesTagIndexModal
      :open="tagIndexOpen"
      @close="tagIndexOpen = false"
      @select="openTagCollection"
    />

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
