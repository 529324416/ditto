<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type Component } from 'vue'
import {
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  Link2,
  List,
  Maximize2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X
} from '@lucide/vue'
import type { FilesEntry, FilesReference } from '@shared/files'
import { mediaViewerKind } from '@shared/media'
import {
  filesDateLabel,
  filesIconKind,
  filesItemLabel,
  filesKindLabel,
  filesPreviewUrl,
  filesRefLabel,
  filesSizeLabel,
  filesTrashCount,
  findFilesEntry,
  type FilesIconKind
} from '@renderer/features/files/model'
import {
  createFolder,
  copyRef,
  deleteTrash,
  emptyTrash,
  hydrateFilesStore,
  importDropped,
  importHere,
  moveEntry,
  openEntry,
  referencesFor,
  refreshFiles,
  reloadFilesStore,
  removeEntry,
  renameEntry,
  restoreTrash,
  revealEntry,
  saveAsEntry,
  selectEntry,
  setFolder,
  setQuery,
  state as filesState,
  useFilesStore
} from '@renderer/features/files/store'
import FilesPromptModal from './FilesPromptModal.vue'
import FilesConfirmModal from './FilesConfirmModal.vue'
import FilesTrashModal from './FilesTrashModal.vue'
import UiButton from '@renderer/ui/UiButton.vue'
import UiCard from '@renderer/ui/UiCard.vue'
import UiNavRow from '@renderer/ui/UiNavRow.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'
import UiPanelHead from '@renderer/ui/UiPanelHead.vue'
import UiSearchField from '@renderer/ui/UiSearchField.vue'
import UiSegmented from '@renderer/ui/UiSegmented.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import { bindSurfaceCommands, unbindSurfaceCommands } from '@renderer/tools/commands'

const VIEW_KEY = 'ditto:files:view'

const { visibleEntries, selectedEntry, breadcrumbs, folderOptions, stats } = useFilesStore()
const viewMode = ref<'grid' | 'list'>(readViewMode())
const trashOpen = ref(false)
const prompt = reactive<{
  open: boolean
  mode: 'folder' | 'rename'
  entry: FilesEntry | null
  error: string | null
}>({
  open: false,
  mode: 'folder',
  entry: null,
  error: null
})
const confirm = reactive<{
  open: boolean
  action: 'delete' | 'trash-delete' | 'trash-empty'
  entry: FilesEntry | null
  trashId: string | null
}>({
  open: false,
  action: 'delete',
  entry: null,
  trashId: null
})
const refs = reactive<{
  open: boolean
  loading: boolean
  items: FilesReference[]
}>({
  open: false,
  loading: false,
  items: []
})
const failedPreviews = reactive(new Set<string>())
const draggingId = ref<string | null>(null)
const dropTarget = ref<string | null>(null)

const selectedPreview = computed(() => {
  const entry = selectedEntry.value
  return entry ? previewUrl(entry) : null
})

const selectedIsMedia = computed(() => {
  const entry = selectedEntry.value
  return Boolean(entry && entry.kind === 'file' && mediaViewerKind(entry.mime, entry.ext))
})

const ICONS: Record<FilesIconKind, Component> = {
  folder: Folder,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  pdf: FileText,
  sheet: FileSpreadsheet,
  doc: FileText,
  archive: FileArchive,
  code: FileCode2,
  file: File
}

const trashCount = computed(() => filesTrashCount(filesState.trash))
const currentFolderName = computed(
  () => breadcrumbs.value[breadcrumbs.value.length - 1]?.name ?? 'All files'
)
const isSearching = computed(() => Boolean(filesState.query.trim()))
const currentTitle = computed(() =>
  isSearching.value ? `Search / ${filesState.query.trim()}` : currentFolderName.value
)
const visibleSize = computed(() =>
  visibleEntries.value.reduce((sum, entry) => sum + (entry.kind === 'file' ? entry.size : 0), 0)
)
const isEmpty = computed(
  () => !filesState.loading && visibleEntries.value.length === 0
)
const libraryEmpty = computed(() => filesState.totalFiles === 0 && folderOptions.value.length === 0)
const promptTitle = computed(() =>
  prompt.mode === 'folder' ? 'New folder' : 'Rename'
)
const promptKicker = computed(() =>
  prompt.mode === 'folder' ? 'FILES / NEW FOLDER' : 'FILES / RENAME'
)
const promptLabel = computed(() =>
  prompt.mode === 'folder'
    ? 'FOLDER NAME'
    : prompt.entry?.kind === 'folder'
      ? 'FOLDER NAME'
      : 'FILE NAME'
)
const promptSubmit = computed(() =>
  prompt.mode === 'folder' ? 'CREATE FOLDER' : 'RENAME'
)
const promptInitial = computed(() =>
  prompt.mode === 'rename' ? (prompt.entry?.name ?? '') : 'New Folder'
)
const confirmTitle = computed(() => {
  if (confirm.action === 'trash-empty') return 'Empty the trash?'
  if (confirm.action === 'trash-delete') return 'Delete permanently?'
  return 'Move to trash?'
})
const confirmMessage = computed(() => {
  if (confirm.action === 'trash-empty') {
    return 'Every trash entry will be removed and its unreferenced content will be collected after the grace period. This cannot be undone.'
  }
  if (confirm.action === 'trash-delete') {
    return 'The selected trash entry will be removed permanently. This cannot be undone.'
  }
  if (!confirm.entry) return ''
  return `"${confirm.entry.name}" will move to the Files trash. You can restore it for 30 days.`
})
const confirmLabel = computed(() => {
  if (confirm.action === 'trash-empty') return 'EMPTY TRASH'
  if (confirm.action === 'trash-delete') return 'DELETE PERMANENTLY'
  return 'MOVE TO TRASH'
})

function readViewMode(): 'grid' | 'list' {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

function setViewMode(mode: 'grid' | 'list'): void {
  viewMode.value = mode
  try {
    window.localStorage.setItem(VIEW_KEY, mode)
  } catch {
    // UI preference only.
  }
}

function iconFor(entry: FilesEntry): Component {
  return ICONS[filesIconKind(entry)]
}

function previewUrl(entry: FilesEntry): string | null {
  if (failedPreviews.has(entry.id)) return null
  return filesPreviewUrl(entry)
}

function markPreviewFailed(id: string): void {
  failedPreviews.add(id)
}

function onSelectedPreviewError(): void {
  const entry = selectedEntry.value
  if (entry) markPreviewFailed(entry.id)
}

function onDragStart(event: DragEvent, entry: FilesEntry): void {
  const transfer = event.dataTransfer
  if (!transfer) return
  transfer.effectAllowed = 'copyMove'
  transfer.setData('application/x-ditto-files', entry.id)
  if (entry.kind === 'file') {
    transfer.setData(
      'application/x-ditto-files-meta',
      JSON.stringify({
        id: entry.id,
        name: entry.name,
        ext: entry.ext,
        mime: entry.mime
      })
    )
  }
  draggingId.value = entry.id
  dropTarget.value = null
}

/** Ctrl+C on a selected file copies a reference Notes / Canvas can paste. */
function onCopy(event: ClipboardEvent): void {
  const entry = selectedEntry.value
  if (!entry || entry.kind !== 'file' || modalOpen()) return
  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable)
  ) {
    return
  }
  if (window.getSelection()?.toString().trim()) return
  const ref = filesRefLabel(entry)
  if (!ref) return
  event.preventDefault()
  event.clipboardData?.setData('text/plain', ref)
  event.clipboardData?.setData('application/x-ditto-files', entry.id)
  event.clipboardData?.setData(
    'application/x-ditto-files-meta',
    JSON.stringify({
      id: entry.id,
      name: entry.name,
      ext: entry.ext,
      mime: entry.mime
    })
  )
}

function onDragEnd(): void {
  draggingId.value = null
  dropTarget.value = null
}

function dragHasPayload(event: DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? [])
  return types.includes('Files') || types.includes('application/x-ditto-files')
}

function onDragOver(event: DragEvent, target: string): void {
  if (!dragHasPayload(event)) return
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = draggingId.value ? 'move' : 'copy'
  }
  dropTarget.value = target
}

function clearDrop(): void {
  dropTarget.value = null
}

async function onDrop(event: DragEvent, target: string): Promise<void> {
  if (!dragHasPayload(event)) return
  event.preventDefault()
  event.stopPropagation()
  const folderId = target === 'root' ? null : target === 'main' ? filesState.currentFolderId : target
  const transfer = event.dataTransfer
  const id = transfer?.getData('application/x-ditto-files') ?? ''
  const droppedFiles = transfer ? Array.from(transfer.files) : []
  draggingId.value = null
  dropTarget.value = null
  if (droppedFiles.length > 0) {
    const paths = droppedFiles
      .map((file) => {
        try {
          return window.ditto?.files.pathForFile(file) ?? ''
        } catch {
          return ''
        }
      })
      .filter((path) => path.length > 0)
    if (paths.length > 0) await importDropped(paths, folderId)
    return
  }
  if (!id) return
  const entry = findFilesEntry(filesState.entries, id)
  if (entry) await moveEntry(entry, folderId)
}

function onCardDragOver(event: DragEvent, entry: FilesEntry): void {
  if (entry.kind !== 'folder') return
  event.stopPropagation()
  onDragOver(event, entry.id)
}

function onCardDrop(event: DragEvent, entry: FilesEntry): void {
  if (entry.kind === 'folder') void onDrop(event, entry.id)
}

function metaFor(entry: FilesEntry): string {
  if (entry.kind === 'folder') {
    const count = entry.children?.length ?? 0
    return `${count} item${count === 1 ? '' : 's'}`
  }
  return `${filesKindLabel(entry)} · ${filesSizeLabel(entry.size)}`
}

function folderChildCount(folderId: string): number {
  return findFilesEntry(filesState.entries, folderId)?.children?.length ?? 0
}

function goRoot(): void {
  setFolder(null)
  resetRefs()
}

function goFolder(id: string | null): void {
  setFolder(id)
  resetRefs()
}

function select(entry: FilesEntry): void {
  selectEntry(entry.id)
  resetRefs()
}

function onDoubleClick(entry: FilesEntry): void {
  void openEntry(entry)
}

function onSearchInput(event: Event): void {
  setQuery((event.target as HTMLInputElement).value)
}

function clearSearch(): void {
  setQuery('')
}

function openNewFolder(): void {
  prompt.open = true
  prompt.mode = 'folder'
  prompt.entry = null
  prompt.error = null
}

function openRename(): void {
  if (!selectedEntry.value) return
  prompt.open = true
  prompt.mode = 'rename'
  prompt.entry = selectedEntry.value
  prompt.error = null
}

async function submitPrompt(value: string): Promise<void> {
  if (prompt.mode === 'folder') {
    const created = await createFolder(value)
    if (!created) {
      prompt.error = filesState.error ?? 'Could not create the folder'
      return
    }
    prompt.open = false
    return
  }
  const entry = prompt.entry
  if (!entry) return
  const renamed = await renameEntry(entry, value)
  if (!renamed) {
    prompt.error = filesState.error ?? 'Could not rename the entry'
    return
  }
  prompt.open = false
}

function askDelete(entry: FilesEntry): void {
  confirm.open = true
  confirm.action = 'delete'
  confirm.entry = entry
  confirm.trashId = null
}

function askTrashDelete(id: string): void {
  confirm.open = true
  confirm.action = 'trash-delete'
  confirm.entry = null
  confirm.trashId = id
}

function askEmptyTrash(): void {
  confirm.open = true
  confirm.action = 'trash-empty'
  confirm.entry = null
  confirm.trashId = null
}

async function confirmAction(): Promise<void> {
  if (confirm.action === 'delete' && confirm.entry) {
    await removeEntry(confirm.entry)
  } else if (confirm.action === 'trash-delete' && confirm.trashId) {
    await deleteTrash(confirm.trashId)
  } else if (confirm.action === 'trash-empty') {
    await emptyTrash()
  }
  confirm.open = false
}

async function onMove(event: Event): Promise<void> {
  const entry = selectedEntry.value
  if (!entry) return
  const target = (event.target as HTMLSelectElement).value || null
  const moved = await moveEntry(entry, target)
  if (!moved && filesState.error) {
    // Keep the select on the persisted parent when the move is rejected.
    ;(event.target as HTMLSelectElement).value = entry.parentId ?? ''
  }
}

function resetRefs(): void {
  refs.open = false
  refs.loading = false
  refs.items = []
}

async function showRefs(): Promise<void> {
  const entry = selectedEntry.value
  if (!entry || entry.kind !== 'file') return
  if (refs.open) {
    resetRefs()
    return
  }
  refs.open = true
  refs.loading = true
  refs.items = await referencesFor(entry)
  refs.loading = false
}

function modalOpen(): boolean {
  return prompt.open || confirm.open || trashOpen.value || refs.open
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    if (confirm.open) {
      event.preventDefault()
      confirm.open = false
      return
    }
    if (prompt.open) {
      event.preventDefault()
      prompt.open = false
      return
    }
    if (trashOpen.value) {
      event.preventDefault()
      trashOpen.value = false
      return
    }
    if (refs.open) {
      event.preventDefault()
      resetRefs()
    }
  }
}

watch(
  () => selectedEntry.value?.id,
  () => resetRefs()
)

watch(
  () => filesState.entries,
  () => failedPreviews.clear()
)

onMounted(() => {
  void hydrateFilesStore()
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('copy', onCopy)
  bindSurfaceCommands('files', {
    'files.new-folder': { run: openNewFolder, when: () => !modalOpen() },
    'files.rename': {
      run: openRename,
      when: () => !modalOpen() && Boolean(selectedEntry.value)
    },
    'files.delete': {
      run: () => {
        const entry = selectedEntry.value
        if (entry) askDelete(entry)
      },
      when: () => !modalOpen() && Boolean(selectedEntry.value)
    }
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('copy', onCopy)
  unbindSurfaceCommands('files')
})
</script>

<template>
  <section class="files-view">
    <header class="files-topbar">
      <div class="files-brand">
        <span class="files-brand__mark">
          <FolderOpen :size="20" :stroke-width="1.4" />
        </span>
        <div class="files-brand__copy">
          <span class="files-brand__kicker">MODULE 05 / FILES</span>
          <h1>Files <span>资产库</span></h1>
        </div>
      </div>
      <div class="files-actions">
        <UiButton class="files-action" variant="primary" accent strong :disabled="filesState.busy" @click="importHere">
          <Upload :size="15" :stroke-width="1.7" />
          ADD FILES
        </UiButton>
        <UiButton class="files-action" :disabled="filesState.busy" @click="openNewFolder">
          <FolderPlus :size="15" :stroke-width="1.7" />
          NEW FOLDER
        </UiButton>
        <UiButton class="files-action" @click="trashOpen = true">
          <Trash2 :size="15" :stroke-width="1.7" />
          TRASH
          <span v-if="trashCount > 0" class="files-action__badge">{{ trashCount }}</span>
        </UiButton>
        <UiButton
          class="files-icon-button"
          size="icon"
          title="Refresh library"
          :disabled="filesState.loading"
          @click="refreshFiles"
        >
          <RefreshCw :size="16" :stroke-width="1.7" />
        </UiButton>
      </div>
    </header>

    <div class="files-toolbar">
      <nav class="files-breadcrumbs" aria-label="Folder path">
        <template v-for="(crumb, index) in breadcrumbs" :key="crumb.id ?? 'root'">
          <button
            type="button"
            class="files-breadcrumb"
            :class="{ 'is-current': index === breadcrumbs.length - 1 }"
            @click="goFolder(crumb.id)"
          >
            {{ crumb.name }}
          </button>
          <ChevronRight v-if="index < breadcrumbs.length - 1" :size="12" :stroke-width="1.7" />
        </template>
      </nav>
      <UiSearchField class="files-search">
        <Search :size="15" :stroke-width="1.7" />
        <input
          :value="filesState.query"
          type="search"
          placeholder="Search names, types, folders"
          spellcheck="false"
          @input="onSearchInput"
        />
        <button v-if="filesState.query" type="button" title="Clear search" @click="clearSearch">
          <X :size="13" :stroke-width="1.8" />
        </button>
      </UiSearchField>
      <UiSegmented role="group" aria-label="View mode">
        <button
          type="button"
          :class="{ 'is-active': viewMode === 'grid' }"
          title="Grid view"
          @click="setViewMode('grid')"
        >
          <LayoutGrid :size="14" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          :class="{ 'is-active': viewMode === 'list' }"
          title="List view"
          @click="setViewMode('list')"
        >
          <List :size="14" :stroke-width="1.7" />
        </button>
      </UiSegmented>
    </div>

    <div class="files-surface">
      <UiPanel as="aside" class="files-rail">
        <UiPanelHead class="files-panel-head">
          <span>FOLDERS</span>
          <span>{{ folderOptions.length }}</span>
        </UiPanelHead>
        <div class="files-rail__scroll">
          <UiNavRow
            class="files-rail-row"
            :class="{
              'is-active': !filesState.currentFolderId,
              'is-drop-target': dropTarget === 'root'
            }"
            @click="goRoot"
            @dragover="onDragOver($event, 'root')"
            @dragleave="clearDrop"
            @drop.prevent.stop="onDrop($event, 'root')"
          >
            <FolderOpen :size="15" :stroke-width="1.6" />
            <span>ALL FILES</span>
            <em>{{ filesState.totalFiles }}</em>
          </UiNavRow>
          <UiNavRow
            v-for="folder in folderOptions"
            :key="folder.id"
            class="files-rail-row"
            :class="{
              'is-active': filesState.currentFolderId === folder.id,
              'is-drop-target': dropTarget === folder.id
            }"
            :style="{ paddingLeft: `${12 + folder.depth * 15}px` }"
            @click="goFolder(folder.id)"
            @dragover="onDragOver($event, folder.id)"
            @dragleave="clearDrop"
            @drop.prevent.stop="onDrop($event, folder.id)"
          >
            <Folder :size="15" :stroke-width="1.6" />
            <span>{{ folder.name }}</span>
            <em>{{ folderChildCount(folder.id) }}</em>
          </UiNavRow>
          <p v-if="folderOptions.length === 0" class="files-rail__empty">NO FOLDERS YET</p>
        </div>
        <div class="files-rail__foot">
          <span>{{ stats.files }} FILES / {{ stats.folders }} FOLDERS</span>
          <span>{{ filesSizeLabel(stats.bytes) }}</span>
        </div>
      </UiPanel>

      <UiPanel as="main" class="files-main">
        <UiPanelHead class="files-main__head">
          <div class="files-main__identity">
            <span class="files-main__kicker">{{ isSearching ? 'SEARCH RESULTS' : 'CURRENT FOLDER' }}</span>
            <h2>{{ currentTitle }}</h2>
          </div>
          <span class="files-main__meta">
            {{ visibleEntries.length }} ITEMS / {{ filesSizeLabel(visibleSize) }}
          </span>
          <div class="files-main__actions">
            <UiButton class="files-button" size="sm" variant="primary" accent strong :disabled="filesState.busy" @click="importHere">
              <Upload :size="13" :stroke-width="1.7" />
              UPLOAD HERE
            </UiButton>
            <UiButton class="files-button" size="sm" :disabled="filesState.busy" @click="openNewFolder">
              <FolderPlus :size="13" :stroke-width="1.7" />
              NEW FOLDER
            </UiButton>
          </div>
        </UiPanelHead>

        <div
          class="files-main__body"
          :class="{
            'is-list': viewMode === 'list',
            'is-drop-target': dropTarget === 'main'
          }"
          @dragover="onDragOver($event, 'main')"
          @dragleave="clearDrop"
          @drop.prevent.stop="onDrop($event, 'main')"
        >
          <div v-if="filesState.loading && !filesState.loaded" class="files-loading">
            <span class="files-loading__pulse" />
            LOADING FILES…
          </div>
          <div v-else-if="filesState.error" class="files-error">
            <span>{{ filesState.error }}</span>
            <UiButton class="files-button" size="sm" @click="reloadFilesStore">RETRY</UiButton>
          </div>
          <div v-else-if="isEmpty" class="files-empty">
            <FolderOpen :size="34" :stroke-width="1.1" />
            <span>{{ isSearching ? 'NO MATCHING FILES' : 'THIS FOLDER IS EMPTY' }}</span>
            <p v-if="isSearching">Try a different name, extension or folder.</p>
            <p v-else-if="libraryEmpty">Add images, documents or archives to start the library.</p>
            <p v-else>Add files here, or create a folder to organize the library.</p>
            <UiButton
              v-if="!isSearching"
              size="sm"
              variant="primary"
              :disabled="filesState.busy"
              @click="importHere"
            >
              <Upload :size="13" :stroke-width="1.7" />
              ADD FILES
            </UiButton>
          </div>
          <div v-else class="files-grid" :class="{ 'is-list': viewMode === 'list' }">
            <UiCard
              v-for="entry in visibleEntries"
              :key="entry.id"
              as="button"
              class="file-card"
              :selected="selectedEntry?.id === entry.id"
              :class="{
                'is-folder': entry.kind === 'folder',
                'is-dragging': draggingId === entry.id,
                'is-drop-target': entry.kind === 'folder' && dropTarget === entry.id
              }"
              :title="entry.name"
              draggable="true"
              @click="select(entry)"
              @dblclick="onDoubleClick(entry)"
              @dragstart="onDragStart($event, entry)"
              @dragend="onDragEnd"
              @dragover="onCardDragOver($event, entry)"
              @dragleave="clearDrop"
              @drop.prevent.stop="onCardDrop($event, entry)"
            >
              <span class="file-card__icon" :class="{ 'has-preview': previewUrl(entry) }">
                <img
                  v-if="previewUrl(entry)"
                  :src="previewUrl(entry) || ''"
                  :class="{ 'is-direct-preview': entry.ext.toLowerCase() === 'svg' }"
                  alt=""
                  loading="lazy"
                  draggable="false"
                  @error="markPreviewFailed(entry.id)"
                />
                <span v-else class="file-card__glyph">
                  <component :is="iconFor(entry)" :size="24" :stroke-width="1.25" />
                </span>
              </span>
              <span class="file-card__copy">
                <strong>{{ entry.name }}</strong>
                <span>{{ metaFor(entry) }}</span>
              </span>
              <ChevronRight class="file-card__chevron" :size="13" :stroke-width="1.6" />
            </UiCard>
          </div>
        </div>
      </UiPanel>

      <UiPanel as="aside" class="files-details">
        <UiPanelHead class="files-panel-head">
          <span>DETAILS</span>
          <span>{{ selectedEntry ? filesKindLabel(selectedEntry) : 'LIBRARY' }}</span>
        </UiPanelHead>

        <div v-if="selectedEntry" class="files-details__body">
          <div v-if="selectedPreview" class="files-details__preview">
            <img :src="selectedPreview || ''" alt="" @error="onSelectedPreviewError" />
            <span>{{ filesKindLabel(selectedEntry) }} PREVIEW</span>
          </div>

          <div class="files-details__identity">
            <span class="files-details__icon">
              <component :is="iconFor(selectedEntry)" :size="26" :stroke-width="1.2" />
            </span>
            <div>
              <strong :title="selectedEntry.name">{{ selectedEntry.name }}</strong>
              <span>{{ filesKindLabel(selectedEntry) }}</span>
            </div>
          </div>

          <dl class="files-meta">
            <div>
              <dt>KIND</dt>
              <dd>{{ selectedEntry.kind === 'folder' ? 'FOLDER' : selectedEntry.mime }}</dd>
            </div>
            <div v-if="selectedEntry.kind === 'file'">
              <dt>SIZE</dt>
              <dd>{{ filesSizeLabel(selectedEntry.size) }}</dd>
            </div>
            <div v-if="selectedEntry.kind === 'file' && selectedEntry.hash">
              <dt>SHA-256</dt>
              <dd class="files-mono">{{ selectedEntry.hash.slice(0, 16) }}…</dd>
            </div>
            <div>
              <dt>CREATED</dt>
              <dd>{{ filesDateLabel(selectedEntry.createdAt) }}</dd>
            </div>
            <div>
              <dt>UPDATED</dt>
              <dd>{{ filesDateLabel(selectedEntry.updatedAt) }}</dd>
            </div>
            <div v-if="selectedEntry.kind === 'file'">
              <dt>REFERENCE</dt>
              <dd class="files-mono files-ref">{{ filesRefLabel(selectedEntry) }}</dd>
            </div>
          </dl>

          <div class="files-details__actions">
            <UiButton
              class="files-button"
              size="sm"
              variant="primary"
              accent
              strong
              :title="
                selectedEntry.kind === 'folder'
                  ? 'Open folder'
                  : selectedIsMedia
                    ? 'Open in the Ditto media viewer'
                    : 'Open with the system application'
              "
              @click="openEntry(selectedEntry)"
            >
              <Maximize2 v-if="selectedIsMedia" :size="13" :stroke-width="1.7" />
              <ExternalLink v-else :size="13" :stroke-width="1.7" />
              {{ selectedEntry.kind === 'folder' ? 'OPEN FOLDER' : 'OPEN' }}
            </UiButton>
            <UiButton
              v-if="selectedEntry.kind === 'file'"
              class="files-button"
              size="sm"
              @click="saveAsEntry(selectedEntry)"
            >
              <Download :size="13" :stroke-width="1.7" />
              SAVE AS
            </UiButton>
            <UiButton
              v-if="selectedEntry.kind === 'file'"
              class="files-button"
              size="sm"
              @click="revealEntry(selectedEntry)"
            >
              <HardDrive :size="13" :stroke-width="1.7" />
              REVEAL
            </UiButton>
            <UiButton
              v-if="selectedEntry.kind === 'file'"
              class="files-button"
              size="sm"
              @click="copyRef(selectedEntry)"
            >
              <Copy :size="13" :stroke-width="1.7" />
              COPY LINK
            </UiButton>
            <UiButton class="files-button" size="sm" @click="openRename">
              <Pencil :size="13" :stroke-width="1.7" />
              RENAME
            </UiButton>
            <UiButton
              class="files-button"
              size="sm"
              variant="danger"
              @click="askDelete(selectedEntry)"
            >
              <Trash2 :size="13" :stroke-width="1.7" />
              DELETE
            </UiButton>
          </div>

          <label class="files-move">
            <span>MOVE TO</span>
            <UiSelect
              :value="selectedEntry.parentId ?? ''"
              :disabled="filesState.busy"
              @change="onMove"
            >
              <option value="">Library root</option>
              <option
                v-for="folder in folderOptions"
                :key="folder.id"
                :value="folder.id"
                :disabled="selectedEntry.kind === 'folder' && folder.id === selectedEntry.id"
              >
                {{ '— '.repeat(folder.depth) }}{{ folder.name }}
              </option>
            </UiSelect>
          </label>

          <div v-if="selectedEntry.kind === 'file'" class="files-refs">
            <button type="button" class="files-refs__toggle" @click="showRefs">
              <Link2 :size="13" :stroke-width="1.7" />
              {{ refs.open ? 'HIDE REFERENCES' : 'CHECK REFERENCES' }}
            </button>
            <div v-if="refs.open" class="files-refs__body">
              <span v-if="refs.loading" class="files-refs__hint">SCANNING NOTES / MODULES…</span>
              <span v-else-if="refs.items.length === 0" class="files-refs__hint">NOT REFERENCED</span>
              <ul v-else>
                <li v-for="reference in refs.items" :key="`${reference.moduleId}:${reference.path}`">
                  <span>{{ reference.moduleId }}</span>
                  <strong>{{ reference.path }}</strong>
                  <em>×{{ reference.count }}</em>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div v-else class="files-details__summary">
          <HardDrive :size="30" :stroke-width="1.2" />
          <strong>{{ stats.files }}</strong>
          <span>FILES / {{ stats.folders }} FOLDERS</span>
          <strong>{{ filesSizeLabel(stats.bytes) }}</strong>
          <span>TOTAL SIZE</span>
          <p>
            Select a file or folder to inspect details and actions. Other modules reference
            assets as <code>files/ref/&lt;id&gt;.&lt;ext&gt;</code>.
          </p>
          <div class="files-details__trash">
            <span>{{ filesItemLabel(trashCount) }} IN TRASH</span>
            <UiButton size="sm" @click="trashOpen = true">OPEN TRASH</UiButton>
          </div>
        </div>
      </UiPanel>
    </div>

    <FilesPromptModal
      :open="prompt.open"
      :kicker="promptKicker"
      :title="promptTitle"
      :label="promptLabel"
      :initial-value="promptInitial"
      :placeholder="prompt.mode === 'folder' ? 'e.g. Screenshots' : ''"
      :submit-label="promptSubmit"
      :busy="filesState.busy"
      :error="prompt.error"
      @submit="submitPrompt"
      @close="prompt.open = false"
    />
    <FilesTrashModal
      :open="trashOpen"
      :entries="filesState.trash"
      :busy="filesState.busy"
      @close="trashOpen = false"
      @restore="restoreTrash"
      @delete="askTrashDelete"
      @empty="askEmptyTrash"
    />
    <!-- Keep the confirmation last so it also stacks above the trash modal. -->
    <FilesConfirmModal
      :open="confirm.open"
      :kicker="confirm.action === 'delete' ? 'FILES / TRASH' : 'FILES / DANGER'"
      :title="confirmTitle"
      :message="confirmMessage"
      :confirm-label="confirmLabel"
      :busy="filesState.busy"
      :danger="true"
      @confirm="confirmAction"
      @close="confirm.open = false"
    />
  </section>
</template>
