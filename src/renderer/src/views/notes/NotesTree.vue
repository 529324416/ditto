<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, MoreHorizontal, Plus } from '@lucide/vue'
import { canMoveNotesEntry, isNotesCanvasPath, notesParentPath, type NotesEntry } from '@shared/notes'
import { notesEntryLabel } from '@renderer/features/notes/model'
import {
  isFolderExpanded,
  openNote,
  state as notesState,
  toggleFolder
} from '@renderer/features/notes/store'
import NotesTreeIcon from './NotesTreeIcon.vue'

const emit = defineEmits<{
  context: [entry: NotesEntry, x: number, y: number]
  move: [path: string, targetFolder: string]
  createNote: [parentPath: string]
  createFolder: [parentPath: string]
  createCanvas: [parentPath: string]
}>()

interface Row {
  entry: NotesEntry
  depth: number
}

const draggingPath = ref<string | null>(null)
const dropTarget = ref<string | null>(null)

const rows = computed<Row[]>(() => {
  const result: Row[] = []
  const visit = (entries: readonly NotesEntry[], depth: number): void => {
    for (const entry of entries) {
      result.push({ entry, depth })
      if (
        entry.kind === 'folder' &&
        entry.children?.length &&
        isFolderExpanded(entry.path)
      ) {
        visit(entry.children, depth + 1)
      }
    }
  }
  visit(notesState.entries, 0)
  return result
})

const footerParent = computed(() =>
  notesState.activePath ? notesParentPath(notesState.activePath) : ''
)

function isFolder(entry: NotesEntry): boolean {
  return entry.kind === 'folder'
}

function isActive(entry: NotesEntry): boolean {
  return notesState.activePath === entry.path
}

function onRowClick(entry: NotesEntry): void {
  if (entry.kind === 'folder') toggleFolder(entry.path)
  else void openNote(entry.path)
}

function onRowKeydown(event: KeyboardEvent, entry: NotesEntry): void {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    onRowClick(entry)
  }
}

function onContextMenu(event: MouseEvent, entry: NotesEntry): void {
  event.preventDefault()
  emit('context', entry, event.clientX, event.clientY)
}

function onMoreClick(event: MouseEvent, entry: NotesEntry): void {
  event.stopPropagation()
  emit('context', entry, event.clientX, event.clientY)
}

function startDrag(event: DragEvent, entry: NotesEntry): void {
  draggingPath.value = entry.path
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', entry.path)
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

function requestCreate(entry: NotesEntry, kind: 'note' | 'folder'): void {
  const parent = entry.kind === 'folder' ? entry.path : entry.path.split('/').slice(0, -1).join('/')
  if (kind === 'note') emit('createNote', parent)
  else emit('createFolder', parent)
}

function isCanvasEntry(entry: NotesEntry): boolean {
  return entry.kind === 'file' && isNotesCanvasPath(entry.path)
}
</script>

<template>
  <div class="notes-tree" role="tree" aria-label="Notes files">
    <div class="notes-tree__scroll">
      <div
        v-for="row in rows"
        :key="row.entry.path"
        class="notes-tree-row"
        :class="{
          'is-active': isActive(row.entry),
          'is-folder': isFolder(row.entry),
          'is-drop-target': dropTarget === row.entry.path,
          'is-dragging': draggingPath === row.entry.path
        }"
        :style="{ paddingLeft: `${10 + row.depth * 15}px` }"
        role="treeitem"
        :aria-expanded="isFolder(row.entry) ? isFolderExpanded(row.entry.path) : undefined"
        :tabindex="0"
        draggable="true"
        @click="onRowClick(row.entry)"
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
          @click.stop="isFolder(row.entry) && toggleFolder(row.entry.path)"
        >
          <ChevronRight v-if="isFolder(row.entry)" :size="13" :stroke-width="1.8" />
        </span>
        <NotesTreeIcon
          :kind="row.entry.kind"
          :expanded="isFolder(row.entry) && isFolderExpanded(row.entry.path)"
          :icon-id="row.entry.iconId"
          :canvas="isCanvasEntry(row.entry)"
        />
        <span class="notes-tree-row__name">{{ notesEntryLabel(row.entry) }}</span>
        <span class="notes-tree-row__actions">
          <button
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
        <button type="button" class="notes-tree__empty-action" @click="emit('createNote', '')">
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

    <footer class="notes-tree__foot">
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
    </footer>
  </div>
</template>
