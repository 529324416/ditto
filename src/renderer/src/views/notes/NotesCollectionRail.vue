<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowUpDown,
  Columns2,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  LayoutDashboard,
  Milestone,
  RefreshCw,
  Search,
  Star,
  Tag,
  Trash2,
  X
} from '@lucide/vue'
import { flattenNotesEntries } from '@shared/notes'
import {
  notesUserTags,
  setNotesFavoriteTag
} from '@shared/notes-tags'
import {
  NOTES_COLLECTION_DRAG_MIME,
  NOTES_COLLECTION_MAX_DEPTH,
  notesCollectionBreadcrumb,
  notesCollectionFolderName,
  notesCollectionSourceTitle,
  type NotesCollectionItem,
  type NotesCollectionMode,
  type NotesCollectionSource
} from '@renderer/features/notes/collection-model'
import { loadNotesCollectionItems } from '@renderer/features/notes/collection-data'
import {
  closePanelCollectionRail,
  closePanelCollection,
  moveEntry,
  openNote,
  openPdf,
  openCollectionChildRail,
  openCollectionNote,
  openCollectionPdf,
  removeEntry,
  setNotesDocumentTags,
  setPanelCollectionMode,
  setPanelCollectionSource,
  state as notesState
} from '@renderer/features/notes/store'
import NotesCollectionMoveModal from './NotesCollectionMoveModal.vue'
import NotesConfirmModal from './NotesConfirmModal.vue'
import NotesTagEditorModal from './NotesTagEditorModal.vue'

const props = defineProps<{
  panelId: string
  currentDocumentId: string | null
  source: NotesCollectionSource
  railIndex: number
  mode: NotesCollectionMode
}>()

const sourceKey = computed(() =>
  props.source.kind === 'folder' ? `folder:${props.source.path}` : `tag:${props.source.tag}`
)

const items = ref<NotesCollectionItem[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const query = ref('')
const sortByTitle = ref(false)
const PAGE_SIZE = 80
const visibleLimit = ref(PAGE_SIZE)
const selectedPaths = ref<string[]>([])
const tagEditorOpen = ref(false)
const tagEditorItems = ref<{ path: string; title: string; tags: string[] }[]>([])
const tagBusy = ref(false)
const moveOpen = ref(false)
const deleteOpen = ref(false)
const actionBusy = ref(false)

let loadToken = 0
let reloadTimer: ReturnType<typeof setTimeout> | null = null

const breadcrumb = computed(() =>
  props.railIndex === 0 && props.source.kind === 'folder'
    ? notesCollectionBreadcrumb(props.source.path)
    : []
)
const sourceTitle = computed(() => {
  if (props.railIndex === 0) return notesCollectionSourceTitle(props.source)
  return props.source.kind === 'folder'
    ? notesCollectionFolderName(props.source.path)
    : notesCollectionSourceTitle(props.source)
})
const sourceTooltip = computed(() =>
  props.source.kind === 'folder' ? props.source.path : `#${props.source.tag}`
)
const canOpenChild = computed(() => props.railIndex < NOTES_COLLECTION_MAX_DEPTH)
const canToggleMode = computed(
  () => props.railIndex === 0 && props.source.kind === 'folder'
)

const filteredItems = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const list = items.value.filter((item) => {
    if (!needle) return true
    if (item.title.toLowerCase().includes(needle)) return true
    if (item.snippet.toLowerCase().includes(needle)) return true
    return item.tags.some((tag) => tag.toLowerCase().includes(needle))
  })
  const folders = list
    .filter((item) => item.kind === 'folder')
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
  const documents = list
    .filter((item) => item.kind !== 'folder')
    .sort((a, b) =>
      sortByTitle.value
        ? a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
        : b.mtimeMs - a.mtimeMs
    )
  return [...folders, ...documents]
})

const selectedItems = computed(() => {
  const selected = new Set(selectedPaths.value)
  return items.value.filter((item) => item.kind !== 'folder' && selected.has(item.path))
})
const visibleItems = computed(() => filteredItems.value.slice(0, visibleLimit.value))
const allSelectedFavorite = computed(
  () => selectedItems.value.length > 0 && selectedItems.value.every((item) => item.favorite)
)
const folderOptions = computed(() =>
  flattenNotesEntries(notesState.entries)
    .filter((entry) => entry.kind === 'folder')
    .map((entry) => ({ value: entry.path, label: entry.path }))
)

async function load(): Promise<void> {
  const current = props.source
  const token = ++loadToken
  loading.value = true
  error.value = null
  try {
    const next = await loadNotesCollectionItems(current)
    if (token !== loadToken) return
    items.value = next
    const known = new Set(next.filter((item) => item.kind !== 'folder').map((item) => item.path))
    selectedPaths.value = selectedPaths.value.filter((path) => known.has(path))
  } catch (cause) {
    if (token !== loadToken) return
    error.value = cause instanceof Error ? cause.message : 'Could not load this collection.'
  } finally {
    if (token === loadToken) loading.value = false
  }
}

function scheduleLoad(): void {
  if (reloadTimer) clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    void load()
  }, 30)
}

function onCardContextMenu(item: NotesCollectionItem): void {
  if (!selectable(item)) return
  toggleSelected(item)
}

watch(
  () => [
    sourceKey.value,
    notesState.collectionRevision,
    notesState.entries,
    notesState.pdfRefs
  ],
  () => scheduleLoad(),
  { immediate: true }
)

watch(sourceKey, () => {
  selectedPaths.value = []
  query.value = ''
})

watch([query, sortByTitle], () => {
  visibleLimit.value = PAGE_SIZE
})

onBeforeUnmount(() => {
  if (reloadTimer) clearTimeout(reloadTimer)
  loadToken += 1
})

function selectable(item: NotesCollectionItem): boolean {
  return item.kind !== 'folder'
}

function isCurrent(item: NotesCollectionItem): boolean {
  if (item.kind === 'pdf') {
    return Boolean(item.fileId) && props.currentDocumentId === `pdf:${item.fileId}`
  }
  return props.currentDocumentId === item.path
}

function toggleSelected(item: NotesCollectionItem): void {
  if (!selectable(item)) return
  selectedPaths.value = selectedPaths.value.includes(item.path)
    ? selectedPaths.value.filter((path) => path !== item.path)
    : [...selectedPaths.value, item.path]
}

function clearSelection(): void {
  selectedPaths.value = []
}

function kindLabel(item: NotesCollectionItem): string {
  switch (item.kind) {
    case 'folder':
      return 'FOLDER'
    case 'canvas':
      return 'CANVAS'
    case 'timeline':
      return 'TIMELINE'
    case 'pdf':
      return 'PDF'
    default:
      return 'MD'
  }
}

function goFolder(path: string): void {
  setPanelCollectionSource(props.panelId, { kind: 'folder', path })
}

function switchTag(tag: string): void {
  setPanelCollectionSource(props.panelId, { kind: 'tag', tag })
}

function toggleMode(): void {
  setPanelCollectionMode(
    props.panelId,
    props.mode === 'nest' ? 'replace' : 'nest'
  )
}

function closeRail(): void {
  if (props.railIndex === 0) closePanelCollection(props.panelId)
  else closePanelCollectionRail(props.panelId, props.railIndex)
}

async function openItem(item: NotesCollectionItem): Promise<void> {
  if (item.kind === 'folder') {
    if (props.mode === 'nest') {
      if (!canOpenChild.value) return
      openCollectionChildRail(props.panelId, props.railIndex, item.path)
    } else {
      goFolder(item.path)
    }
    return
  }
  if (item.kind === 'pdf') {
    if (item.fileId) await openCollectionPdf(props.panelId, item.fileId, item.title)
    return
  }
  await openCollectionNote(props.panelId, item.path)
}

function onCardClick(event: MouseEvent, item: NotesCollectionItem): void {
  if (event.ctrlKey || event.metaKey) {
    toggleSelected(item)
    return
  }
  void openItem(item)
}

function startCardDrag(event: DragEvent, item: NotesCollectionItem): void {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(NOTES_COLLECTION_DRAG_MIME, item.path)
}

async function toggleFavorite(item: NotesCollectionItem): Promise<void> {
  if (item.kind === 'folder') return
  const next = setNotesFavoriteTag(item.tags, !item.favorite)
  await setNotesDocumentTags(item.path, next)
  await load()
}

async function bulkFavorite(): Promise<void> {
  const enabled = !allSelectedFavorite.value
  actionBusy.value = true
  try {
    for (const item of selectedItems.value) {
      await setNotesDocumentTags(item.path, setNotesFavoriteTag(item.tags, enabled))
    }
    await load()
  } finally {
    actionBusy.value = false
  }
}

function editTags(itemsToEdit: NotesCollectionItem[]): void {
  tagEditorItems.value = itemsToEdit.map((item) => ({
    path: item.path,
    title: item.title,
    tags: item.tags
  }))
  tagEditorOpen.value = true
}

async function applyTagChanges(
  changes: { path: string; tags: string[] }[]
): Promise<void> {
  tagBusy.value = true
  try {
    for (const change of changes) {
      await setNotesDocumentTags(change.path, change.tags)
    }
    tagEditorOpen.value = false
    await load()
  } finally {
    tagBusy.value = false
  }
}

async function applyMove(targetFolder: string): Promise<void> {
  actionBusy.value = true
  try {
    for (const item of selectedItems.value) {
      await moveEntry(item.path, targetFolder)
    }
    moveOpen.value = false
    clearSelection()
    await load()
  } finally {
    actionBusy.value = false
  }
}

async function confirmDelete(): Promise<void> {
  actionBusy.value = true
  try {
    for (const item of selectedItems.value) {
      await removeEntry(item.path)
    }
    deleteOpen.value = false
    clearSelection()
    await load()
  } finally {
    actionBusy.value = false
  }
}

async function openSelectedInPanels(): Promise<void> {
  actionBusy.value = true
  try {
    for (const item of selectedItems.value) {
      if (item.kind === 'pdf') {
        if (item.fileId) await openPdf(item.fileId, item.title, { newPanel: true })
      } else {
        await openNote(item.path, { newPanel: true })
      }
    }
  } finally {
    actionBusy.value = false
  }
}

</script>

<template>
  <aside
    class="notes-collection"
    :class="{ 'is-child': railIndex > 0 }"
    aria-label="Collection navigation"
  >
    <header class="notes-collection__head">
      <div class="notes-collection__title">
        <span class="notes-collection__kicker">COLLECTION</span>
        <strong :title="sourceTooltip">{{ sourceTitle }}</strong>
      </div>
      <button
        v-if="canToggleMode"
        type="button"
        class="notes-icon-button"
        :class="{ 'is-active': mode === 'nest' }"
        :title="
          mode === 'nest'
            ? 'Switch to B: open folders inside this rail'
            : 'Switch to A: open nested folder rails'
        "
        :aria-label="
          mode === 'nest'
            ? 'Switch to single-rail folder browsing'
            : 'Switch to nested folder rails'
        "
        :aria-pressed="mode === 'nest'"
        @click="toggleMode"
      >
        <FolderTree :size="13" :stroke-width="1.7" />
      </button>
      <button
        type="button"
        class="notes-icon-button"
        title="Refresh collection"
        aria-label="Refresh collection"
        @click="load"
      >
        <RefreshCw :size="13" :stroke-width="1.7" />
      </button>
      <button
        type="button"
        class="notes-icon-button"
        :title="railIndex === 0 ? 'Close collection rail' : 'Close this folder rail'"
        :aria-label="railIndex === 0 ? 'Close collection rail' : 'Close this folder rail'"
        @click="closeRail"
      >
        <X :size="13" :stroke-width="1.7" />
      </button>
    </header>

    <div v-if="breadcrumb.length" class="notes-collection__crumbs">
      <span class="notes-collection__crumb is-root">NOTES</span>
      <template v-for="crumb in breadcrumb" :key="crumb.path">
        <span>/</span>
        <button type="button" class="notes-collection__crumb" @click="goFolder(crumb.path)">
          {{ crumb.label }}
        </button>
      </template>
    </div>

    <div class="notes-collection__tools">
      <label class="notes-collection__search">
        <Search :size="13" :stroke-width="1.7" />
        <input
          v-model="query"
          type="search"
          placeholder="Filter cards"
          spellcheck="false"
        />
      </label>
      <button
        type="button"
        class="notes-collection__sort"
        :title="sortByTitle ? 'Sort by modified time' : 'Sort by title'"
        @click="sortByTitle = !sortByTitle"
      >
        <ArrowUpDown :size="13" :stroke-width="1.7" />
        {{ sortByTitle ? 'TITLE' : 'UPDATED' }}
      </button>
    </div>

    <div v-if="selectedItems.length" class="notes-collection__bulk">
      <span class="notes-collection__bulk-count">{{ selectedItems.length }} SELECTED</span>
      <div class="notes-collection__bulk-actions">
        <button type="button" class="notes-collection__bulk-button" :disabled="actionBusy" @click="editTags(selectedItems)">
          <Tag :size="12" :stroke-width="1.8" />
          TAGS
        </button>
        <button type="button" class="notes-collection__bulk-button" :disabled="actionBusy" @click="bulkFavorite">
          <Star :size="12" :stroke-width="1.8" />
          {{ allSelectedFavorite ? 'UNFAVORITE' : 'FAVORITE' }}
        </button>
        <button type="button" class="notes-collection__bulk-button" :disabled="actionBusy" @click="moveOpen = true">
          <FolderOpen :size="12" :stroke-width="1.8" />
          MOVE
        </button>
        <button type="button" class="notes-collection__bulk-button" :disabled="actionBusy" @click="openSelectedInPanels">
          <Columns2 :size="12" :stroke-width="1.8" />
          OPEN
        </button>
        <button type="button" class="notes-collection__bulk-button is-danger" :disabled="actionBusy" @click="deleteOpen = true">
          <Trash2 :size="12" :stroke-width="1.8" />
          DELETE
        </button>
        <button type="button" class="notes-collection__bulk-clear" title="Clear selection" @click="clearSelection">
          <X :size="12" :stroke-width="1.8" />
        </button>
      </div>
    </div>

    <div class="notes-collection__list">
      <div v-if="loading && !items.length" class="notes-collection__empty">LOADING CARDS…</div>
      <div v-else-if="error" class="notes-collection__empty is-danger">{{ error }}</div>
      <div v-else-if="!filteredItems.length" class="notes-collection__empty">
        {{ query ? 'NO MATCHING CARDS' : 'THIS COLLECTION HAS NO DOCUMENTS' }}
      </div>
      <template v-else>
        <article
          v-for="item in visibleItems"
          :key="item.path"
          class="notes-collection-card"
          :class="{
            'is-current': isCurrent(item),
            'is-selected': selectedPaths.includes(item.path),
            'is-folder': item.kind === 'folder',
            'is-depth-limit': item.kind === 'folder' && mode === 'nest' && !canOpenChild
          }"
          :title="
            item.kind === 'folder' && mode === 'nest' && !canOpenChild
              ? 'Maximum collection depth reached'
              : undefined
          "
          @click="onCardClick($event, item)"
          @contextmenu.prevent="onCardContextMenu(item)"
          draggable="true"
          @dragstart="startCardDrag($event, item)"
        >
          <div class="notes-collection-card__top">
            <input
              v-if="selectable(item)"
              type="checkbox"
              class="notes-collection-card__select"
              :checked="selectedPaths.includes(item.path)"
              :aria-label="`Select ${item.title}`"
              @click.stop
              @change="toggleSelected(item)"
            />
            <span class="notes-collection-card__icon" aria-hidden="true">
              <Folder v-if="item.kind === 'folder'" :size="14" :stroke-width="1.7" />
              <LayoutDashboard v-else-if="item.kind === 'canvas'" :size="14" :stroke-width="1.7" />
              <Milestone v-else-if="item.kind === 'timeline'" :size="14" :stroke-width="1.7" />
              <FileText v-else :size="14" :stroke-width="1.7" />
            </span>
            <span class="notes-collection-card__kind">{{ kindLabel(item) }}</span>
            <button
              v-if="item.kind !== 'folder'"
              type="button"
              class="notes-collection-card__star"
              :class="{ 'is-on': item.favorite }"
              :title="item.favorite ? 'Remove favorite' : 'Favorite'"
              :aria-label="item.favorite ? 'Remove favorite' : 'Favorite'"
              :aria-pressed="item.favorite"
              @click.stop="toggleFavorite(item)"
            >
              <Star :size="13" :stroke-width="1.7" :fill="item.favorite ? 'currentColor' : 'none'" />
            </button>
            <button
              v-if="item.kind !== 'folder'"
              type="button"
              class="notes-collection-card__tag-button"
              title="Edit tags"
              aria-label="Edit tags"
              @click.stop="editTags([item])"
            >
              <Tag :size="13" :stroke-width="1.7" />
            </button>
          </div>
          <h4 class="notes-collection-card__title" :title="item.title">{{ item.title }}</h4>
          <p v-if="item.kind === 'markdown' && item.snippet" class="notes-collection-card__snippet">
            {{ item.snippet }}
          </p>
          <p
            v-else-if="item.kind === 'folder'"
            class="notes-collection-card__placeholder"
          >
            OPEN FOLDER
          </p>
          <p v-else-if="item.kind !== 'markdown'" class="notes-collection-card__placeholder">
            PREVIEW NOT AVAILABLE
          </p>
          <div v-if="notesUserTags(item.tags).length" class="notes-collection-card__tags">
            <button
              v-for="tag in notesUserTags(item.tags)"
              :key="tag"
              type="button"
              class="notes-tag-chip"
              :title="`Open #${tag}`"
              @click.stop="switchTag(tag)"
            >
              #{{ tag }}
            </button>
          </div>
          <span v-if="item.status" class="notes-collection-card__status">{{ item.status }}</span>
        </article>
        <button
          v-if="visibleItems.length < filteredItems.length"
          type="button"
          class="notes-collection__more"
          @click="visibleLimit += PAGE_SIZE"
        >
          SHOW MORE · {{ filteredItems.length - visibleItems.length }}
        </button>
      </template>
    </div>

    <div class="notes-collection__foot">
      <span>{{ items.length }} ITEMS</span>
      <span v-if="selectedItems.length">{{ selectedItems.length }} SELECTED</span>
    </div>

    <NotesTagEditorModal
      :open="tagEditorOpen"
      :items="tagEditorItems"
      :busy="tagBusy"
      @close="tagEditorOpen = false"
      @apply="applyTagChanges"
    />
    <NotesCollectionMoveModal
      :open="moveOpen"
      :count="selectedItems.length"
      :folders="folderOptions"
      :busy="actionBusy"
      @close="moveOpen = false"
      @move="applyMove"
    />
    <NotesConfirmModal
      :open="deleteOpen"
      kicker="NOTES / COLLECTION"
      :title="`Move ${selectedItems.length} document${selectedItems.length === 1 ? '' : 's'} to recycle bin?`"
      :message="`The selected documents and PDF references will move to the recycle bin.`"
      confirm-label="MOVE TO RECYCLE BIN"
      :busy="actionBusy"
      danger
      @confirm="confirmDelete"
      @close="deleteOpen = false"
    />
  </aside>
</template>
