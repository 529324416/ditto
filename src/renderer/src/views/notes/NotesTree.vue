<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, Layers, MoreHorizontal, Plus } from '@lucide/vue'
import {
  canMoveNotesEntry,
  flattenNotesEntries,
  isNotesCanvasPath,
  isNotesTimelinePath,
  notesParentPath,
  type NotesEntry
} from '@shared/notes'
import {
  NOTES_PANEL_DRAG_MIME,
  mergeNotesPdfRefs,
  notesEntryLabel
} from '@renderer/features/notes/model'
import { NOTES_COLLECTION_DRAG_MIME } from '@renderer/features/notes/collection-model'
import {
  isFolderExpanded,
  isCollectionFolder,
  openCollection,
  openNote,
  openPdf,
  state as notesState,
  toggleFolder
} from '@renderer/features/notes/store'
import NotesTreeIcon from './NotesTreeIcon.vue'

const props = withDefaults(defineProps<{ browseOnly?: boolean }>(), { browseOnly: false })

const emit = defineEmits<{
  context: [entry: NotesEntry, x: number, y: number]
  move: [path: string, targetFolder: string]
  createNote: [parentPath: string]
  createFolder: [parentPath: string]
  createCanvas: [parentPath: string]
  createTimeline: [parentPath: string]
  dropPdfFiles: [files: File[], parentPath: string]
}>()

interface Row {
  entry: NotesEntry
  depth: number
}

const draggingPath = ref<string | null>(null)
const dropTarget = ref<string | null>(null)
/** Highlight state for an OS file drag over the tree. */
const fileDragActive = ref(false)

/** Multi-selection is independent from the open note (`activePath`). */
const selectedPaths = ref<string[]>([])
const selectionAnchor = ref<string | null>(null)

/** Real entries with the virtual PDF references merged in. */
const mergedEntries = computed(() =>
  mergeNotesPdfRefs(notesState.entries, notesState.pdfRefs)
)

const rows = computed<Row[]>(() => {
  const result: Row[] = []
  const visit = (entries: readonly NotesEntry[], depth: number): void => {
    for (const entry of entries) {
      result.push({ entry, depth })
      if (
        entry.kind === 'folder' &&
        entry.children?.length &&
        (props.browseOnly || !isCollectionFolder(entry.path)) &&
        isFolderExpanded(entry.path)
      ) {
        visit(entry.children, depth + 1)
      }
    }
  }
  visit(mergedEntries.value, 0)
  return result
})

const rowIndex = computed(() => {
  const index = new Map<string, number>()
  rows.value.forEach((row, position) => index.set(row.entry.path, position))
  return index
})

/** Every path in the tree, including collapsed children; used to prune selection. */
const allPaths = computed(
  () => new Set(flattenNotesEntries(mergedEntries.value).map((entry) => entry.path))
)

// Opening a note (tree, search, restore) resets multi-selection to that note.
watch(
  () => notesState.activeDocumentId,
  (documentId) => {
    // A PDF is opened by the document id `pdf:<fileId>`, not by a tree path.
    if (!documentId || documentId.startsWith('pdf:')) {
      selectedPaths.value = []
      selectionAnchor.value = null
      return
    }
    selectedPaths.value = [documentId]
    selectionAnchor.value = documentId
  },
  { immediate: true }
)

// Rename / delete / external refresh can remove selected entries.
watch(allPaths, (paths) => {
  if (notesState.entries.length === 0) return
  selectedPaths.value = selectedPaths.value.filter((path) => paths.has(path))
  if (selectionAnchor.value && !paths.has(selectionAnchor.value)) {
    selectionAnchor.value = null
  }
})

const footerParent = computed(() =>
  notesState.activePath ? notesParentPath(notesState.activePath) : ''
)

function isFolder(entry: NotesEntry): boolean {
  return entry.kind === 'folder'
}

function isPdfRef(entry: NotesEntry): boolean {
  return entry.kind === 'pdf'
}

function isActive(entry: NotesEntry): boolean {
  if (entry.kind === 'pdf') {
    return Boolean(entry.fileId) && notesState.activeDocumentId === `pdf:${entry.fileId}`
  }
  return notesState.activeDocumentId === entry.path
}

function isCollection(entry: NotesEntry): boolean {
  return entry.kind === 'folder' && isCollectionFolder(entry.path)
}

function isSelected(entry: NotesEntry): boolean {
  return selectedPaths.value.includes(entry.path)
}

function clearSelection(): void {
  selectedPaths.value = []
  selectionAnchor.value = null
}

function selectOnly(entry: NotesEntry): void {
  selectedPaths.value = [entry.path]
  selectionAnchor.value = entry.path
}

function toggleSelection(entry: NotesEntry): void {
  selectedPaths.value = isSelected(entry)
    ? selectedPaths.value.filter((path) => path !== entry.path)
    : [...selectedPaths.value, entry.path]
  selectionAnchor.value = entry.path
}

/** Shift selection over the currently visible row order, folders included. */
function selectRange(entry: NotesEntry, additive: boolean): void {
  const fallback =
    notesState.activePath && rowIndex.value.has(notesState.activePath)
      ? notesState.activePath
      : entry.path
  const anchor =
    selectionAnchor.value && rowIndex.value.has(selectionAnchor.value)
      ? selectionAnchor.value
      : fallback
  if (!selectionAnchor.value || !rowIndex.value.has(selectionAnchor.value)) {
    selectionAnchor.value = anchor
  }
  const from = rowIndex.value.get(anchor) ?? 0
  const to = rowIndex.value.get(entry.path) ?? from
  const start = Math.min(from, to)
  const end = Math.max(from, to)
  const range = rows.value.slice(start, end + 1).map((row) => row.entry.path)
  selectedPaths.value = additive
    ? [...new Set([...selectedPaths.value, ...range])]
    : range
}

function activateRow(entry: NotesEntry): void {
  if (entry.kind === 'folder') {
    if (!props.browseOnly && isCollectionFolder(entry.path)) {
      void openCollection({ kind: 'folder', path: entry.path })
      return
    }
    // Expanding / collapsing is structural and must not drop a multi-selection
    // the user is building across folders.
    toggleFolder(entry.path)
    return
  }
  selectOnly(entry)
  if (entry.kind === 'pdf') {
    if (entry.fileId) void openPdf(entry.fileId, entry.name)
    return
  }
  void openNote(entry.path)
}

function onRowClick(event: MouseEvent, entry: NotesEntry): void {
  if (event.shiftKey) {
    selectRange(entry, event.ctrlKey || event.metaKey)
    return
  }
  if (event.ctrlKey || event.metaKey) {
    toggleSelection(entry)
    return
  }
  activateRow(entry)
}

function onRowKeydown(event: KeyboardEvent, entry: NotesEntry): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  if (event.shiftKey) {
    selectRange(entry, event.ctrlKey || event.metaKey)
    return
  }
  if (event.ctrlKey || event.metaKey) {
    toggleSelection(entry)
    return
  }
  activateRow(entry)
}

function onContextMenu(event: MouseEvent, entry: NotesEntry): void {
  event.preventDefault()
  if (props.browseOnly) return
  if (!isSelected(entry)) selectOnly(entry)
  emit('context', entry, event.clientX, event.clientY)
}

function onMoreClick(event: MouseEvent, entry: NotesEntry): void {
  event.stopPropagation()
  if (!isSelected(entry)) selectOnly(entry)
  emit('context', entry, event.clientX, event.clientY)
}

function startDrag(event: DragEvent, entry: NotesEntry): void {
  if (props.browseOnly) {
    event.preventDefault()
    return
  }
  if (!isSelected(entry)) selectOnly(entry)
  draggingPath.value = entry.path
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  // A PDF reference has no real path; leaving the payload empty keeps a drop
  // into the editor from inserting a synthetic `#pdf:` string.
  if (entry.kind !== 'pdf') event.dataTransfer.setData('text/plain', entry.path)
  // Panel title bars read this payload to open a document in a new panel;
  // folders are not documents, so they carry nothing.
  if (entry.kind === 'file') {
    event.dataTransfer.setData(
      NOTES_PANEL_DRAG_MIME,
      JSON.stringify({ kind: 'note', path: entry.path, title: entry.name })
    )
  } else if (entry.kind === 'pdf' && entry.fileId) {
    event.dataTransfer.setData(
      NOTES_PANEL_DRAG_MIME,
      JSON.stringify({ kind: 'pdf', fileId: entry.fileId, title: entry.name })
    )
  }
}

function endDrag(): void {
  draggingPath.value = null
  dropTarget.value = null
}

function allowsDrop(targetFolder: string): boolean {
  return Boolean(
    draggingPath.value && canMoveNotesEntry(draggingPath.value, targetFolder)
  )
}

function onRowDragOver(event: DragEvent, entry: NotesEntry): void {
  if (hasCollectionDrag(event)) {
    if (entry.kind !== 'folder') return
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    dropTarget.value = entry.path
    return
  }
  if (hasExternalFiles(event)) {
    if (entry.kind === 'folder') onTreeDragOver(event, entry.path)
    return
  }
  if (entry.kind !== 'folder' || !allowsDrop(entry.path)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dropTarget.value = entry.path
}

function onRowDragLeave(entry: NotesEntry): void {
  if (dropTarget.value === entry.path) dropTarget.value = null
}

function onRowDrop(event: DragEvent, entry: NotesEntry): void {
  if (hasCollectionDrag(event)) {
    if (entry.kind !== 'folder') return
    event.preventDefault()
    event.stopPropagation()
    const path = event.dataTransfer?.getData(NOTES_COLLECTION_DRAG_MIME) ?? ''
    endDrag()
    if (path) emit('move', path, entry.path)
    return
  }
  if (hasExternalFiles(event)) {
    if (entry.kind === 'folder') onTreeDrop(event, entry.path)
    return
  }
  if (entry.kind !== 'folder' || !allowsDrop(entry.path)) return
  event.preventDefault()
  event.stopPropagation()
  const path = draggingPath.value
  const target = entry.path
  endDrag()
  if (path) emit('move', path, target)
}

function onRootDragOver(event: DragEvent): void {
  if (!draggingPath.value || !allowsDrop('')) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dropTarget.value = '__root__'
}

function onRootDrop(event: DragEvent): void {
  if (!draggingPath.value || !allowsDrop('')) return
  event.preventDefault()
  const path = draggingPath.value
  endDrag()
  if (path) emit('move', path, '')
}

/* ----- external PDF drop -------------------------------------------------- */

function hasCollectionDrag(event: DragEvent): boolean {
  const types = event.dataTransfer?.types
  return Boolean(types && [...types].includes(NOTES_COLLECTION_DRAG_MIME))
}

/** True while the OS drag carries files rather than a tree row. */
function hasExternalFiles(event: DragEvent): boolean {
  const types = event.dataTransfer?.types
  return Boolean(types && [...types].includes('Files'))
}

function pdfFiles(files: FileList | null | undefined): File[] {
  return [...(files ?? [])].filter(
    (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  )
}

/** Root / empty-space drop: import each PDF and reference it at the tree root. */
function onTreeDragOver(event: DragEvent, parentPath = ''): void {
  if (!hasExternalFiles(event)) return
  // `dataTransfer.files` stays empty until the drop, so a file drag is accepted
  // from the type list here and filtered to PDFs on drop.
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  fileDragActive.value = true
  dropTarget.value = parentPath ? parentPath : '__root__'
}

function onTreeDragLeave(event: DragEvent): void {
  if (!hasExternalFiles(event)) return
  const root = event.currentTarget as HTMLElement | null
  const next = event.relatedTarget as Node | null
  if (root && next && root.contains(next)) return
  fileDragActive.value = false
  dropTarget.value = null
}

function onTreeDrop(event: DragEvent, parentPath = ''): void {
  if (!hasExternalFiles(event)) return
  // Always consume the drop: an accepted file drag that falls through would let
  // Chromium navigate to the dropped file.
  event.preventDefault()
  event.stopPropagation()
  const files = pdfFiles(event.dataTransfer?.files)
  fileDragActive.value = false
  dropTarget.value = null
  if (!files.length) return
  emit('dropPdfFiles', files, parentPath)
}

function requestCreate(entry: NotesEntry, kind: 'note' | 'folder'): void {
  const parent = entry.kind === 'folder' ? entry.path : entry.path.split('/').slice(0, -1).join('/')
  if (kind === 'note') emit('createNote', parent)
  else emit('createFolder', parent)
}

function isCanvasEntry(entry: NotesEntry): boolean {
  return entry.kind === 'file' && isNotesCanvasPath(entry.path)
}

function isTimelineEntry(entry: NotesEntry): boolean {
  return entry.kind === 'file' && isNotesTimelinePath(entry.path)
}

function onChevronClick(entry: NotesEntry): void {
  if (entry.kind !== 'folder') return
  if (props.browseOnly || !isCollectionFolder(entry.path)) {
    toggleFolder(entry.path)
    return
  }
  void openCollection({ kind: 'folder', path: entry.path })
}
</script>

<template>
  <div
    class="notes-tree"
    :class="{ 'is-file-drag': fileDragActive }"
    role="tree"
    aria-label="Notes files"
    aria-multiselectable="true"
    @dragover="onTreeDragOver($event)"
    @dragleave="onTreeDragLeave"
    @drop="onTreeDrop($event)"
  >
    <div class="notes-tree__scroll" @click.self="clearSelection">
      <div
        v-for="row in rows"
        :key="row.entry.path"
        class="notes-tree-row"
        :class="{
          'is-active': isActive(row.entry),
          'is-selected': isSelected(row.entry),
          'is-folder': isFolder(row.entry),
          'is-pdf': isPdfRef(row.entry),
          'is-collection': isCollection(row.entry) && !browseOnly,
          'is-drop-target': dropTarget === row.entry.path,
          'is-dragging': draggingPath === row.entry.path
        }"
        :style="{ paddingLeft: `${10 + row.depth * 15}px` }"
        role="treeitem"
        :aria-expanded="
          isFolder(row.entry) && (browseOnly || !isCollection(row.entry))
            ? isFolderExpanded(row.entry.path)
            : undefined
        "
        :aria-selected="isSelected(row.entry)"
        :tabindex="0"
        :draggable="!browseOnly"
        @click="onRowClick($event, row.entry)"
        @keydown="onRowKeydown($event, row.entry)"
        @contextmenu="onContextMenu($event, row.entry)"
        @dragstart="startDrag($event, row.entry)"
        @dragend="endDrag"
        @dragover="onRowDragOver($event, row.entry)"
        @dragleave="onRowDragLeave(row.entry)"
        @drop="onRowDrop($event, row.entry)"
      >
        <span
          class="notes-tree-row__chevron"
          :class="{ 'is-open': isFolder(row.entry) && isFolderExpanded(row.entry.path) }"
          @click.stop="onChevronClick(row.entry)"
        >
          <Layers
            v-if="isCollection(row.entry) && !browseOnly"
            :size="13"
            :stroke-width="1.8"
          />
          <ChevronRight v-else-if="isFolder(row.entry)" :size="13" :stroke-width="1.8" />
        </span>
        <NotesTreeIcon
          :kind="row.entry.kind"
          :expanded="isFolder(row.entry) && isFolderExpanded(row.entry.path)"
          :icon-id="row.entry.iconId"
          :canvas="isCanvasEntry(row.entry)"
          :timeline="isTimelineEntry(row.entry)"
        />
        <span class="notes-tree-row__name" :title="notesEntryLabel(row.entry)">{{
          notesEntryLabel(row.entry)
        }}</span>
        <span v-if="isPdfRef(row.entry)" class="notes-tree-row__badge">PDF</span>
        <span v-if="isCollection(row.entry) && !browseOnly" class="notes-tree-row__badge"
          >CARDS</span
        >
        <span v-if="!browseOnly" class="notes-tree-row__actions">
          <button
            v-if="!isPdfRef(row.entry)"
            type="button"
            class="notes-tree-row__action"
            title="New note here"
            @click.stop="requestCreate(row.entry, 'note')"
          >
            <Plus :size="13" :stroke-width="1.8" />
          </button>
          <button
            type="button"
            class="notes-tree-row__action"
            title="More"
            @click.stop="onMoreClick($event, row.entry)"
          >
            <MoreHorizontal :size="13" :stroke-width="1.8" />
          </button>
        </span>
      </div>

      <div v-if="!rows.length && !notesState.loading" class="notes-tree__empty">
        <p>No notes yet.</p>
        <button
          v-if="!browseOnly"
          type="button"
          class="notes-tree__empty-action"
          @click="emit('createNote', '')"
        >
          <Plus :size="13" :stroke-width="1.8" />
          NEW NOTE
        </button>
      </div>
    </div>

    <div
      v-if="draggingPath"
      class="notes-tree__root-drop"
      :class="{ 'is-active': dropTarget === '__root__' }"
      @dragover="onRootDragOver"
      @drop="onRootDrop"
    >
      MOVE TO ROOT
    </div>

    <footer v-if="!browseOnly" class="notes-tree__foot">
      <button type="button" class="notes-tree__foot-button" @click="emit('createNote', footerParent)">
        <Plus :size="13" :stroke-width="1.8" />
        NOTE
      </button>
      <button type="button" class="notes-tree__foot-button" @click="emit('createFolder', footerParent)">
        <Plus :size="13" :stroke-width="1.8" />
        FOLDER
      </button>
      <button
        type="button"
        class="notes-tree__foot-button"
        @click="emit('createCanvas', footerParent)"
      >
        <Plus :size="13" :stroke-width="1.8" />
        CANVAS
      </button>
      <button
        type="button"
        class="notes-tree__foot-button"
        @click="emit('createTimeline', footerParent)"
      >
        <Plus :size="13" :stroke-width="1.8" />
        TIMELINE
      </button>
    </footer>
  </div>
</template>
