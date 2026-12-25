<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  Columns2,
  Download,
  FilePlus2,
  FileText,
  ListTree,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreHorizontal,
  PanelRight,
  Tag,
  X
} from '@lucide/vue'
import {
  isNotesCanvasPath,
  isNotesTimelinePath,
  type NotesEditorMode
} from '@shared/notes'
import {
  notesMarkdownBody,
  splitNotesFrontmatter
} from '@shared/notes-frontmatter'
import type { NotesCollectionSource } from '@renderer/features/notes/collection-model'
import {
  NOTES_PANEL_DRAG_MIME,
  notesBreadcrumbs,
  notesOutline,
  notesWordStats,
  parseNotesPanelDrag,
  type NotesOutlineItem
} from '@renderer/features/notes/model'
import {
  activateTab,
  addNoteComment,
  closeTab,
  deleteNoteComment,
  editNoteComment,
  noteName,
  notesActivePanelId,
  notesPanels,
  openNote,
  openPdf,
  panelDocument,
  readNotesDocumentTags,
  setNotesDocumentTags,
  setMode,
  setTabMode,
  state as notesState,
  tabMode,
  toggleOutlineEnabled,
  toggleDocumentCommentsVisible,
  toggleWideMode,
  updateTabDraft,
  type NotesTab
} from '@renderer/features/notes/store'
import type { NotesCommentInput, NotesCommentPatch } from '@shared/notes-comments'
import type { PdfExcerptData } from '@shared/notes-pdf-excerpt'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import NotesEditor from './NotesEditor.vue'
import NotesSourceEditor from './NotesSourceEditor.vue'
import NotesCanvasView from './NotesCanvasView.vue'
import NotesTimelineView from './NotesTimelineView.vue'
import NotesPdfView from './NotesPdfView.vue'
import NotesOutlinePanel from './NotesOutlinePanel.vue'
import NotesButton from './NotesButton.vue'
import NotesFindBar from './NotesFindBar.vue'
import NotesMenuButton from './NotesMenuButton.vue'
import NotesCollectionRail from './NotesCollectionRail.vue'
import NotesTagEditorModal from './NotesTagEditorModal.vue'
import type { NotesFindApi, NotesFindDirection } from '@renderer/features/notes/find'

const props = defineProps<{
  panelId: string
  zen?: boolean
  collapsed?: boolean
  exporting?: boolean
  sidebarOpen?: boolean
  /** Inside the detached Notes browser window: no main-window-only actions. */
  external?: boolean
}>()
const emit = defineEmits<{
  newNote: []
  resolveConflict: []
  reveal: []
  newPanel: [panelId: string]
  exportPdf: [panelId: string]
  sidebar: []
  pdfExcerpt: [data: PdfExcerptData]
}>()

const workspaceStore = useWorkspaceStore()
const rootRef = ref<HTMLElement | null>(null)
type NotesEditorExpose = NotesFindApi & {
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
}
const editorRef = ref<NotesEditorExpose | null>(null)
const sourceEditor = ref<(NotesEditorExpose & { scrollToLine: (line: number) => void }) | null>(null)
type NotesCanvasExpose = {
  applyCanvasDocument: (
    expectedOld: string,
    text: string
  ) => { ok: boolean; content?: string; error?: string }
}
const canvasRef = ref<NotesCanvasExpose | null>(null)
type NotesTimelineExpose = {
  applyTimelineDocument: (
    expectedOld: string,
    text: string
  ) => { ok: boolean; content?: string; error?: string }
  preparePdfPrint: () => Promise<{ ok: boolean; error?: string }>
  finishPdfPrint: () => void
}
const timelineRef = ref<NotesTimelineExpose | null>(null)
type NotesPdfExpose = {
  focusExcerpt: (data: PdfExcerptData) => Promise<boolean>
}
const pdfRef = ref<NotesPdfExpose | null>(null)

const panel = computed<NotesTab | null>(
  () => notesPanels.value.find((item) => item.id === props.panelId) ?? null
)
const doc = computed(() => (panel.value ? panelDocument(panel.value) : null))
const activePath = computed(() => panel.value?.documentId ?? null)
const activeFile = computed(() => doc.value?.file ?? null)
const draft = computed(() => doc.value?.draft ?? '')
const savedContent = computed(() => doc.value?.savedContent ?? '')
const isFocused = computed(() => notesActivePanelId.value === props.panelId)
const activeMode = computed<NotesEditorMode>(() =>
  panel.value ? tabMode(panel.value) : notesState.mode
)

function setActiveMode(mode: NotesEditorMode): void {
  if (panel.value) setTabMode(panel.value.id, mode)
  else setMode(mode)
}

/**
 * A non-focused pane showing the same document receives edits from the focused
 * one. Debounce the mirror update so typing does not trigger a full
 * `setContent` in the other Tiptap instance on every keystroke.
 */
const displayDraft = ref('')
let remoteTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => [draft.value, activePath.value, isFocused.value] as const,
  ([value, , focused]) => {
    if (remoteTimer) {
      clearTimeout(remoteTimer)
      remoteTimer = null
    }
    if (focused) {
      displayDraft.value = value
      return
    }
    remoteTimer = setTimeout(() => {
      remoteTimer = null
      displayDraft.value = value
    }, 120)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (remoteTimer) clearTimeout(remoteTimer)
})

const isCanvas = computed(() => isNotesCanvasPath(activePath.value))
const isTimeline = computed(() => isNotesTimelinePath(activePath.value))
const isStructured = computed(() => isCanvas.value || isTimeline.value)
const isPdf = computed(() => doc.value?.kind === 'pdf')
const isMarkdown = computed(
  () => Boolean(activeFile.value) && !isCanvas.value && !isTimeline.value && !isPdf.value
)
const collectionSources = computed<NotesCollectionSource[]>(() => {
  const current = panel.value
  if (!current?.collection) return []
  const sources = [current.collection]
  if (current.collectionMode === 'nest') {
    for (const path of current.collectionRails) {
      sources.push({ kind: 'folder', path })
    }
  }
  return sources
})
const markdownBodyDraft = computed(() =>
  isMarkdown.value ? splitNotesFrontmatter(displayDraft.value).body : displayDraft.value
)
const editorDraft = computed(() =>
  isMarkdown.value && activeMode.value === 'wysiwyg' ? markdownBodyDraft.value : displayDraft.value
)
const showPanelMenu = computed(
  () => Boolean(activeFile.value) && (!isStructured.value || isTimeline.value)
)
const canExportPdf = computed(
  () =>
    Boolean(activeFile.value) &&
    (!isStructured.value || isTimeline.value) &&
    !doc.value?.conflict &&
    !doc.value?.missing
)

/* ----- in-note find / replace ------------------------------------------- */

const findOpen = ref(false)
const findQuery = ref('')
const findReplacement = ref('')
const findCase = ref(false)
const findTotal = ref(0)
const findIndex = ref(0)
const findBarRef = ref<{ focus: () => void } | null>(null)

function activeFindApi(): NotesEditorExpose | null {
  if (activeMode.value === 'wysiwyg') return editorRef.value
  return sourceEditor.value
}

function setFindResult(total: number, index: number): void {
  findTotal.value = total
  findIndex.value = Math.max(0, index)
}

function runFind(direction: NotesFindDirection): void {
  const api = activeFindApi()
  if (!api) return
  if (!findQuery.value) {
    api.clearFind()
    setFindResult(0, 0)
    return
  }
  const result = api.find(findQuery.value, { caseSensitive: findCase.value }, direction)
  setFindResult(result.total, result.index)
}

/** Enter / Shift+Enter steps a match and then focuses that match text. */
function focusFindMatch(): void {
  if (!findOpen.value || !findQuery.value || findTotal.value === 0) return
  void nextTick(() => activeFindApi()?.focusEditor('keep'))
}

function openFind(): void {
  if (!activeFile.value || isStructured.value || isPdf.value) return
  if (findOpen.value) {
    findBarRef.value?.focus()
    return
  }
  findOpen.value = true
  if (findQuery.value) void nextTick(() => runFind('first'))
}

function closeFind(focusEditor = true): boolean {
  if (!findOpen.value) return false
  findOpen.value = false
  findQuery.value = ''
  findReplacement.value = ''
  findTotal.value = 0
  findIndex.value = 0
  activeFindApi()?.clearFind()
  if (focusEditor) {
    void nextTick(() => activeFindApi()?.focusEditor('keep'))
  }
  return true
}

function replaceInNote(): void {
  const api = activeFindApi()
  if (!api || !findQuery.value) return
  const result = api.replace(findQuery.value, findReplacement.value, {
    caseSensitive: findCase.value
  })
  setFindResult(result.total, result.index)
}

function replaceAllInNote(): void {
  const api = activeFindApi()
  if (!api || !findQuery.value) return
  api.replaceAll(findQuery.value, findReplacement.value, { caseSensitive: findCase.value })
  setFindResult(0, 0)
}

watch([findQuery, findCase], () => {
  if (findOpen.value) runFind('first')
})

watch([activePath, activeMode], () => {
  if (findOpen.value) closeFind(false)
})

watch(isFocused, (focused) => {
  if (!focused && findOpen.value) closeFind(false)
})

onBeforeUnmount(() => {
  activeFindApi()?.clearFind()
})



const activeTitle = computed(() => {
  if (isPdf.value) return doc.value?.title ?? 'PDF'
  return activeFile.value ? noteName(activePath.value) : 'No note selected'
})

const tagEditorOpen = ref(false)
const tagEditorBusy = ref(false)
const tagEditorItems = ref<{ path: string; title: string; tags: string[] }[]>([])

async function openTagEditor(): Promise<void> {
  const path = activePath.value
  if (!path || isPdf.value) return
  const tags = await readNotesDocumentTags(path)
  tagEditorItems.value = [{ path, title: activeTitle.value, tags }]
  tagEditorOpen.value = true
}

async function applyTagEditor(changes: { path: string; tags: string[] }[]): Promise<void> {
  tagEditorBusy.value = true
  try {
    for (const change of changes) {
      await setNotesDocumentTags(change.path, change.tags)
    }
    tagEditorOpen.value = false
  } finally {
    tagEditorBusy.value = false
  }
}

const breadcrumb = computed(() =>
  notesBreadcrumbs(activePath.value ?? '')
    .map((item) => item.label)
    .join(' / ')
)

const activeParent = computed(() => {
  const path = activePath.value
  if (!path) return ''
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
})

const saveLabel = computed(() => {
  if (isPdf.value) return 'READ ONLY'
  if (doc.value?.conflict) return 'CONFLICT'
  if (doc.value?.missing) return 'MISSING'
  switch (doc.value?.saveState) {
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
  if (doc.value?.conflict || doc.value?.missing || doc.value?.saveState === 'error') {
    return 'is-danger'
  }
  if (doc.value?.saveState === 'saving') return 'is-busy'
  if (doc.value?.saveState === 'dirty') return 'is-dirty'
  return 'is-saved'
})

const wordStats = computed(() =>
  notesWordStats(isMarkdown.value ? notesMarkdownBody(draft.value) : draft.value)
)
const outlineItems = computed(() => notesOutline(draft.value))

const scrollKey = computed(() => {
  const workspaceId = workspaceStore.current.value?.id ?? ''
  const path = activePath.value ?? ''
  return workspaceId && path ? `${workspaceId}:${path}` : ''
})

/* ----- outline hover ------------------------------------------------------ */

const outlineVisible = ref(false)
let outlineHideTimer: ReturnType<typeof setTimeout> | null = null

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

watch(activePath, () => {
  if (outlineHideTimer) clearTimeout(outlineHideTimer)
  outlineHideTimer = null
  outlineVisible.value = false
})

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
  if (activeMode.value === 'source') {
    sourceEditor.value?.scrollToLine(item.line)
    return
  }
  const prose = rootRef.value?.querySelector('.notes-prose')
  if (!prose) return
  const headings = [...prose.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')]
  const sameLevel = headings.filter((heading) => heading.tagName === `H${item.level}`)
  const byText = sameLevel.find(
    (heading) => (heading.textContent ?? '').trim() === item.text
  )
  const target = byText ?? headings[item.index]
  target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

/* ----- editor bridge ------------------------------------------------------ */

function focusEditor(position: 'end' | 'keep' = 'end'): void {
  if (notesState.mode === 'wysiwyg') editorRef.value?.focusEditor(position)
  else sourceEditor.value?.focusEditor(position)
}

function onEditorUpdate(content: string): void {
  const current = panel.value
  if (!current) return
  let next = content
  if (isMarkdown.value && activeMode.value === 'wysiwyg') {
    const prefix = splitNotesFrontmatter(draft.value).frontmatter ?? ''
    next = `${prefix}${content}`
  }
  updateTabDraft(current.id, next)
}

function closePanel(): void {
  void closeTab(props.panelId)
}

function openNewPanel(): void {
  emit('newPanel', props.panelId)
}

function exportPanelPdf(close: () => void): void {
  close()
  emit('exportPdf', props.panelId)
}

function togglePanelOutline(close: () => void): void {
  close()
  if (!isFocused.value) {
    void activateTab(props.panelId).then((activated) => {
      if (activated) toggleOutlineEnabled()
    })
    return
  }
  toggleOutlineEnabled()
}

function onAddComment(input: NotesCommentInput): void {
  if (!activePath.value) return
  void addNoteComment(activePath.value, input)
}

function onUpdateComment(id: string, patch: NotesCommentPatch): void {
  if (!activePath.value) return
  void editNoteComment(activePath.value, id, patch)
}

function onRemoveComment(id: string): void {
  if (!activePath.value) return
  void deleteNoteComment(activePath.value, id)
}

function onCommentsVisibility(visible: boolean): void {
  const path = activePath.value
  const current = doc.value
  if (!path || !current || current.commentsVisible === visible) return
  toggleDocumentCommentsVisible(path)
}

/* ----- title-bar drop (open beside this panel) ---------------------------- */

const headDropSide = ref<'before' | 'after' | null>(null)

function hasPanelDrag(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types.includes(NOTES_PANEL_DRAG_MIME))
}

function onHeadDragOver(event: DragEvent): void {
  if (!hasPanelDrag(event)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  headDropSide.value = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
}

function onHeadDragLeave(event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  headDropSide.value = null
}

/**
 * Dropping a file-tree row on this panel's title bar opens the document in a new
 * panel inserted on the half where the pointer was released, so "insert left" and
 * "insert right" are explicit instead of appending at the end of the row.
 */
async function onHeadDrop(event: DragEvent): Promise<void> {
  if (props.external) {
    event.preventDefault()
    return
  }
  if (!hasPanelDrag(event)) return
  event.preventDefault()
  event.stopPropagation()
  const side = headDropSide.value ?? 'after'
  headDropSide.value = null
  const payload = parseNotesPanelDrag(event.dataTransfer?.getData(NOTES_PANEL_DRAG_MIME))
  if (!payload) return
  const index = notesPanels.value.findIndex((item) => item.id === props.panelId)
  if (index < 0) return
  const insertIndex = side === 'before' ? index : index + 1
  if (payload.kind === 'pdf' && payload.fileId) {
    await openPdf(payload.fileId, payload.title, { newPanel: true, insertIndex })
    return
  }
  await openNote(payload.path, { newPanel: true, insertIndex })
}

function applyMarkdownReplacement(
  oldText: string,
  newText: string
): { ok: boolean; content?: string; error?: string } {
  const editor = activeMode.value === 'wysiwyg' ? editorRef.value : sourceEditor.value
  if (!editor) return { ok: false, error: 'The note editor is not ready.' }
  return annotateMarkdownResult(editor.applyMarkdownReplacement(oldText, newText))
}

function applyMarkdownInsert(
  text: string
): { ok: boolean; content?: string; error?: string } {
  const editor = activeMode.value === 'wysiwyg' ? editorRef.value : sourceEditor.value
  if (!editor) return { ok: false, error: 'The note editor is not ready.' }
  return annotateMarkdownResult(editor.applyMarkdownInsert(text))
}

function applyMarkdownContent(
  expected: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  const editor = activeMode.value === 'wysiwyg' ? editorRef.value : sourceEditor.value
  if (!editor) return { ok: false, error: 'The note editor is not ready.' }
  if (activeMode.value === 'wysiwyg' && isMarkdown.value) {
    return annotateMarkdownResult(
      editor.applyMarkdownContent(
        splitNotesFrontmatter(expected).body,
        splitNotesFrontmatter(text).body
      )
    )
  }
  return editor.applyMarkdownContent(expected, text)
}

function onPdfExcerpt(data: PdfExcerptData): void {
  emit('pdfExcerpt', data)
}

async function focusPdfExcerpt(data: PdfExcerptData): Promise<boolean> {
  const current = doc.value
  if (!current || current.kind !== 'pdf' || current.fileId !== data.fileId) {
    return false
  }
  return (await pdfRef.value?.focusExcerpt(data)) ?? false
}

/** The WYSIWYG editor edits only the body; expose full Markdown to AI bridges. */
function annotateMarkdownResult(result: {
  ok: boolean
  content?: string
  error?: string
}): { ok: boolean; content?: string; error?: string } {
  if (!result.ok || result.content === undefined) return result
  if (!isMarkdown.value || activeMode.value !== 'wysiwyg') return result
  const prefix = splitNotesFrontmatter(draft.value).frontmatter ?? ''
  return { ...result, content: `${prefix}${result.content}` }
}

function applyCanvasDocument(
  expectedOld: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  if (!isCanvas.value) {
    return { ok: false, error: 'The active document is not a Canvas file.' }
  }
  if (!canvasRef.value) {
    return { ok: false, error: 'The canvas view is not ready.' }
  }
  return canvasRef.value.applyCanvasDocument(expectedOld, text)
}

function applyTimelineDocument(
  expectedOld: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  if (!isTimeline.value) {
    return { ok: false, error: 'The active document is not a Timeline file.' }
  }
  if (!timelineRef.value) {
    return { ok: false, error: 'The timeline view is not ready.' }
  }
  return timelineRef.value.applyTimelineDocument(expectedOld, text)
}

async function preparePdfPrint(): Promise<{ ok: boolean; error?: string }> {
  if (!isTimeline.value) {
    return { ok: false, error: 'The active document is not a Timeline file.' }
  }
  if (!timelineRef.value) {
    return { ok: false, error: 'The timeline view is not ready.' }
  }
  return timelineRef.value.preparePdfPrint()
}

function finishPdfPrint(): void {
  timelineRef.value?.finishPdfPrint()
}

function scrollToLine(line: number): void {
  sourceEditor.value?.scrollToLine(line)
}

defineExpose({
  focusEditor,
  applyMarkdownReplacement,
  applyMarkdownInsert,
  applyMarkdownContent,
  focusPdfExcerpt,
  applyCanvasDocument,
  applyTimelineDocument,
  preparePdfPrint,
  finishPdfPrint,
  scrollToLine,
  openFind,
  closeFind
})

/* ----- body interaction --------------------------------------------------- */

/**
 * The document body is a click-to-focus surface. Clicks inside an editor or on
 * a control keep their native behaviour; a click on the soft margins outside
 * the text column moves focus into this pane's editor.
 */
function onDocumentPaneClick(event: MouseEvent): void {
  if (event.button !== 0 || isStructured.value || !activeFile.value) return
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
  const prose = target.closest('.notes-prose')
  if (prose && target !== prose) return
  if (target.closest('.cm-content, .cm-line')) return
  focusEditor()
}
</script>

<template>
  <div
    ref="rootRef"
    class="notes-pane"
    :class="{ 'is-focused': isFocused, 'is-zen': zen, 'is-collapsed': collapsed }"
    @pointerdown="activateTab(panelId)"
  >
    <button
      v-if="collapsed"
      type="button"
      class="notes-pane__collapsed"
      :title="activeTitle"
      :aria-label="`Show ${activeTitle}`"
      @click="emit('reveal')"
    >
      <span>…</span>
    </button>
    <section v-else class="notes-doc">
      <div v-if="activeFile || isPdf" class="notes-print-title" aria-hidden="true">
        <span>{{ isPdf ? 'FILES / PDF' : activeParent ? `NOTES / ${activeParent}` : 'NOTES' }}</span>
        <h1>{{ activeTitle }}</h1>
      </div>
      <header
        v-if="!zen"
        class="notes-doc-head"
        :class="{
          'is-drop-before': headDropSide === 'before',
          'is-drop-after': headDropSide === 'after'
        }"
        @dragover="onHeadDragOver"
        @dragleave="onHeadDragLeave"
        @drop="onHeadDrop"
      >
        <div class="notes-doc-title">
          <span class="notes-doc-path">{{
            isPdf ? 'FILES / PDF' : breadcrumb || 'NO FILE SELECTED'
          }}</span>
          <h2>{{ activeTitle }}</h2>
        </div>
        <span class="notes-save-state" :class="saveStateClass">{{ saveLabel }}</span>
        <button
          v-if="!isStructured && !isPdf"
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
          v-if="!external"
          type="button"
          class="notes-icon-button"
          title="New panel"
          aria-label="New panel"
          :disabled="!activePath && !isPdf"
          @click="openNewPanel"
        >
          <Columns2 :size="16" :stroke-width="1.7" />
        </button>
        <button
          v-if="!external"
          type="button"
          class="notes-icon-button"
          :class="{ 'is-active': sidebarOpen }"
          :title="sidebarOpen ? 'Close side panel' : 'Open side panel'"
          :aria-label="sidebarOpen ? 'Close side panel' : 'Open side panel'"
          :aria-pressed="sidebarOpen"
          @click="emit('sidebar')"
        >
          <PanelRight :size="16" :stroke-width="1.7" />
        </button>
        <button
          v-if="!isStructured && !isPdf && activeMode === 'wysiwyg'"
          type="button"
          class="notes-icon-button"
          :class="{ 'is-active': Boolean(doc?.commentsVisible) }"
          :title="doc?.commentsVisible ? 'Hide comments' : 'Show comments'"
          :aria-label="doc?.commentsVisible ? 'Hide comments' : 'Show comments'"
          :aria-pressed="Boolean(doc?.commentsVisible)"
          @click="toggleDocumentCommentsVisible(activePath)"
        >
          <MessageSquare :size="16" :stroke-width="1.7" />
        </button>
        <button
          v-if="!isPdf && activePath"
          type="button"
          class="notes-icon-button"
          title="Edit tags"
          aria-label="Edit tags"
          @click="openTagEditor"
        >
          <Tag :size="16" :stroke-width="1.7" />
        </button>
        <div
          v-if="!isStructured && !isPdf"
          class="notes-mode-switch"
          role="group"
          aria-label="Editor mode"
        >
          <button
            type="button"
            :class="{ 'is-active': activeMode === 'wysiwyg' }"
            title="WYSIWYG editor (Ctrl+/ toggles SOURCE)"
            @click="setActiveMode('wysiwyg')"
          >
            WYSIWYG
          </button>
          <button
            type="button"
            :class="{ 'is-active': activeMode === 'source' }"
            title="SOURCE editor (Ctrl+/ toggles WYSIWYG)"
            @click="setActiveMode('source')"
          >
            SOURCE
          </button>
        </div>
        <NotesMenuButton
          v-if="showPanelMenu"
          title="Panel menu"
          :width="240"
          align="right"
        >
          <template #trigger>
            <MoreHorizontal :size="16" :stroke-width="1.7" />
          </template>
          <template #default="{ close }">
            <button
              type="button"
              class="notes-menu__item"
              :disabled="exporting || !canExportPdf"
              @click="exportPanelPdf(close)"
            >
              <Download :size="14" :stroke-width="1.7" />
              EXPORT AS PDF
            </button>
            <button
              v-if="!isTimeline"
              type="button"
              class="notes-menu__item"
              @click="togglePanelOutline(close)"
            >
              <ListTree :size="14" :stroke-width="1.7" />
              {{ notesState.outlineEnabled ? 'HIDE OUTLINE' : 'SHOW OUTLINE' }}
            </button>
          </template>
        </NotesMenuButton>
        <button
          v-if="!external"
          type="button"
          class="notes-icon-button notes-pane__close"
          title="Close panel"
          aria-label="Close panel"
          @click.stop="closePanel"
        >
          <X :size="15" :stroke-width="1.7" />
        </button>
      </header>

      <div v-if="doc?.conflict || doc?.missing" class="notes-inline-warning">
        <span>{{ doc?.conflict ? 'FILE CHANGED ON DISK' : 'FILE MISSING ON DISK' }}</span>
        <button type="button" @click="emit('resolveConflict')">RESOLVE</button>
      </div>

      <div v-if="isFocused && notesState.error" class="notes-inline-error">
        <span>{{ notesState.error }}</span>
      </div>

      <div
        class="notes-doc-body"
        :class="{
          'has-collection': Boolean(panel?.collection),
          'has-nested-rails': collectionSources.length > 1
        }"
      >
        <template v-if="panel?.collection">
          <NotesCollectionRail
            v-for="(source, index) in collectionSources"
            :key="`${props.panelId}:${index}:${source.kind === 'folder' ? source.path : source.tag}`"
            :panel-id="props.panelId"
            :current-document-id="activePath"
            :source="source"
            :rail-index="index"
            :mode="panel.collectionMode"
          />
        </template>
        <div class="notes-doc-main" @click="onDocumentPaneClick">
        <NotesFindBar
          v-if="findOpen"
          ref="findBarRef"
          :query="findQuery"
          :replacement="findReplacement"
          :case-sensitive="findCase"
          :total="findTotal"
          :index="findIndex"
          @update:query="findQuery = $event"
          @update:replacement="findReplacement = $event"
          @update:caseSensitive="findCase = $event"
          @next="runFind('next')"
          @prev="runFind('prev')"
          @replace="replaceInNote"
          @replaceAll="replaceAllInNote"
          @focus-text="focusFindMatch"
          @close="closeFind()"
        />
        <div v-if="notesState.loading && !notesState.loaded" class="notes-loading">
          <span class="notes-loading__pulse" />
          LOADING NOTES…
        </div>
        <NotesPdfView
          v-else-if="isPdf && doc?.fileId"
          ref="pdfRef"
          :key="doc.id"
          :file-id="doc.fileId"
          :title="doc.title"
          :panel-id="props.panelId"
          :focused="isFocused"
          @excerpt="onPdfExcerpt"
        />
        <template v-else-if="activeFile && activePath">
          <NotesCanvasView
            v-if="isCanvas"
            ref="canvasRef"
            :key="activePath"
            :document-id="activePath"
          />
          <NotesTimelineView
            v-else-if="isTimeline"
            ref="timelineRef"
            :key="activePath"
            :document-id="activePath"
          />
          <NotesEditor
            v-else-if="activeMode === 'wysiwyg'"
            :key="activePath"
            ref="editorRef"
            :model-value="editorDraft"
            :tab-size="notesState.editor.tabSize"
            :show-toolbar="notesState.editor.showToolbar"
            :slash-menu="notesState.editor.slashMenu"
            :scroll-key="scrollKey"
            :comments="doc?.comments ?? []"
            :comments-visible="Boolean(doc?.commentsVisible)"
            :comments-enabled="true"
            @update:model-value="onEditorUpdate"
            @add-comment="onAddComment"
            @update-comment="onUpdateComment"
            @remove-comment="onRemoveComment"
            @comments-visibility="onCommentsVisibility"
          />
          <NotesSourceEditor
            v-else
            ref="sourceEditor"
            :key="activePath"
            :model-value="displayDraft"
            :scroll-key="scrollKey"
            @update:model-value="onEditorUpdate"
          />
        </template>
        <div v-else class="notes-empty">
          <FileText :size="36" :stroke-width="1.1" />
          <h2>No note open</h2>
          <p>
            {{
              external
                ? 'Select a note from the file tree.'
                : 'Create a note or select one from the file tree.'
            }}
          </p>
          <NotesButton v-if="!external" variant="primary" @click="emit('newNote')">
            <FilePlus2 :size="15" :stroke-width="1.7" />
            NEW NOTE
          </NotesButton>
        </div>
        <div
          v-if="!zen && activeFile && notesState.outlineEnabled && !isStructured"
          class="notes-outline-hover"
          :class="[`is-${notesState.outlineSide}`, { 'is-visible': outlineVisible }]"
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
      </div>

      <footer v-if="!zen && activeFile" class="notes-doc-foot">
        <template v-if="!isStructured">
          <span>{{ wordStats.words }} WORDS</span>
          <span>{{ wordStats.characters }} CHARS</span>
          <span>{{ wordStats.lines }} LINES</span>
        </template>
        <span v-else-if="isCanvas">JSON CANVAS</span>
        <span v-else>JSON TIMELINE</span>
        <span class="notes-doc-foot__path">{{ activePath }}</span>
        <span>{{ saveLabel }}</span>
      </footer>
      <NotesTagEditorModal
        :open="tagEditorOpen"
        :items="tagEditorItems"
        :busy="tagEditorBusy"
        @close="tagEditorOpen = false"
        @apply="applyTagEditor"
      />
    </section>
  </div>
</template>
