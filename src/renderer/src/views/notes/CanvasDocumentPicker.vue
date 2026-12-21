<script setup lang="ts">
/**
 * Picker for the Canvas "reference document" node. Lists every Markdown /
 * Canvas / Timeline document in the current Notes tree; PDF references are
 * read-only Files blobs and are intentionally not part of this list.
 */
import { computed, nextTick, ref, watch } from 'vue'
import {
  flattenNotesEntries,
  isNotesCanvasPath,
  isNotesTimelinePath,
  notesDisplayName
} from '@shared/notes'
import UiInput from '@renderer/ui/UiInput.vue'
import UiModal from '@renderer/ui/UiModal.vue'
import {
  hydrateNotesStore,
  isNotesStoreHydrated,
  state,
  type NotesDocument
} from '@renderer/features/notes/store'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  close: []
  select: [payload: Pick<NotesDocument, 'path' | 'title'>]
}>()

interface DocumentOption {
  path: string
  title: string
  badge: string
}

const query = ref('')
const active = ref(0)
const loading = ref(false)
const searchInput = ref<InstanceType<typeof UiInput> | null>(null)

const documents = computed<DocumentOption[]>(() =>
  flattenNotesEntries(state.entries)
    .filter((entry) => entry.kind === 'file')
    .map((entry) => ({
      path: entry.path,
      title: notesDisplayName(entry.name),
      badge: isNotesCanvasPath(entry.path)
        ? 'CANVAS'
        : isNotesTimelinePath(entry.path)
          ? 'TIMELINE'
          : 'NOTE'
    }))
    .sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
    )
)

const results = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  if (!keyword) return documents.value
  return documents.value.filter(
    (entry) =>
      entry.title.toLowerCase().includes(keyword) ||
      entry.path.toLowerCase().includes(keyword)
  )
})

watch(results, () => {
  active.value = 0
})

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    query.value = ''
    active.value = 0
    loading.value = true
    try {
      if (!isNotesStoreHydrated()) await hydrateNotesStore()
    } finally {
      loading.value = false
    }
    await nextTick()
    searchInput.value?.focus()
  }
)

function choose(option: DocumentOption): void {
  emit('select', { path: option.path, title: option.title })
}

function move(delta: number): void {
  const length = results.value.length
  if (!length) return
  active.value = (active.value + delta + length) % length
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const option = results.value[active.value]
    if (option) choose(option)
  }
}
</script>

<template>
  <UiModal
    :open="open"
    class="notes-ditto-picker"
    kicker="NOTES / CANVAS"
    title="REFERENCE DOCUMENT"
    @close="emit('close')"
  >
    <div class="notes-ditto-picker__bar">
      <UiInput
        ref="searchInput"
        v-model="query"
        size="sm"
        class="notes-ditto-picker__search"
        placeholder="Search documents…"
        @keydown="onKeydown"
      />
    </div>

    <p v-if="loading" class="notes-ditto-picker__empty">LOADING…</p>
    <p v-else-if="results.length === 0" class="notes-ditto-picker__empty">
      {{ documents.length ? '没有匹配的文档' : '当前 Workspace 没有可引用的文档' }}
    </p>
    <div
      v-else
      class="notes-ditto-picker__list"
      role="listbox"
      aria-label="Notes documents"
    >
      <button
        v-for="(option, index) in results"
        :key="option.path"
        type="button"
        class="notes-ditto-picker__row"
        :class="{ 'is-active': index === active }"
        role="option"
        :aria-selected="index === active"
        @click="choose(option)"
        @mouseenter="active = index"
      >
        <span class="notes-ditto-picker__badge">{{ option.badge }}</span>
        <span class="notes-ditto-picker__title">{{ option.title }}</span>
        <span class="notes-ditto-picker__subtitle">{{ option.path }}</span>
      </button>
    </div>

    <template #footer>
      <span>↑↓ 选择 · ENTER 引用</span>
    </template>
  </UiModal>
</template>
