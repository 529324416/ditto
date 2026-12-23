<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Star, Tag } from '@lucide/vue'
import {
  NOTES_FAVORITE_TAG,
  isNotesFavoriteTag,
  isNotesStatusTag,
  isNotesSystemTag,
  notesStatusValue
} from '@shared/notes-tags'
import type { NotesCollectionSource } from '@renderer/features/notes/collection-model'
import { loadAllNotesCollectionItems } from '@renderer/features/notes/collection-data'
import NotesButton from './NotesButton.vue'
import NotesModal from './NotesModal.vue'
import UiInput from '@renderer/ui/UiInput.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; select: [source: NotesCollectionSource] }>()

const loading = ref(false)
const error = ref<string | null>(null)
const query = ref('')
const favorites = ref(0)
const statuses = ref<{ value: string; tag: string; count: number }[]>([])
const tags = ref<{ tag: string; count: number }[]>([])

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const items = await loadAllNotesCollectionItems()
    let favoriteCount = 0
    const statusMap = new Map<string, { tag: string; count: number }>()
    const tagMap = new Map<string, number>()
    for (const item of items) {
      for (const tag of item.tags) {
        if (isNotesFavoriteTag(tag)) {
          favoriteCount += 1
          continue
        }
        if (isNotesStatusTag(tag)) {
          const value = notesStatusValue(tag)
          if (!value) continue
          const current = statusMap.get(value)
          if (current) current.count += 1
          else statusMap.set(value, { tag, count: 1 })
          continue
        }
        if (isNotesSystemTag(tag)) continue
        tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1)
      }
    }
    favorites.value = favoriteCount
    statuses.value = [...statusMap.entries()]
      .map(([value, entry]) => ({ value, tag: entry.tag, count: entry.count }))
      .sort((a, b) => a.value.localeCompare(b.value))
    tags.value = [...tagMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true, sensitivity: 'base' }))
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not read document tags.'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    query.value = ''
    void load()
  }
)

const filteredTags = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return tags.value
  return tags.value.filter((item) => item.tag.toLowerCase().includes(needle))
})
const filteredStatuses = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return statuses.value
  return statuses.value.filter((item) => item.value.toLowerCase().includes(needle))
})

function selectTag(tag: string): void {
  emit('select', { kind: 'tag', tag })
}
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / LIBRARY"
    title="Tags"
    modal-class="notes-modal--tag-index"
    @close="emit('close')"
  >
    <div class="notes-tag-index">
      <UiInput
        v-model="query"
        size="lg"
        tone="sunken"
        :focus-ring="false"
        placeholder="Filter tags"
        spellcheck="false"
      />
      <p v-if="error" class="notes-modal__error">{{ error }}</p>
      <p v-else-if="loading" class="notes-tag-index__empty">READING TAGS…</p>
      <template v-else>
        <div class="notes-tag-index__section">
          <h3>FAVORITES</h3>
          <button
            type="button"
            class="notes-tag-index__tag is-system"
            :disabled="favorites === 0"
            @click="selectTag(NOTES_FAVORITE_TAG)"
          >
            <Star :size="13" :stroke-width="1.7" :fill="favorites ? 'currentColor' : 'none'" />
            <span>Favorite</span>
            <em>{{ favorites }}</em>
          </button>
        </div>
        <div v-if="filteredStatuses.length" class="notes-tag-index__section">
          <h3>STATUS</h3>
          <button
            v-for="status in filteredStatuses"
            :key="status.tag"
            type="button"
            class="notes-tag-index__tag is-system"
            @click="selectTag(status.tag)"
          >
            <span>{{ status.value }}</span>
            <em>{{ status.count }}</em>
          </button>
        </div>
        <div class="notes-tag-index__section">
          <h3>TAGS</h3>
          <button
            v-for="tag in filteredTags"
            :key="tag.tag"
            type="button"
            class="notes-tag-index__tag"
            @click="selectTag(tag.tag)"
          >
            <Tag :size="13" :stroke-width="1.7" />
            <span>#{{ tag.tag }}</span>
            <em>{{ tag.count }}</em>
          </button>
          <p v-if="!filteredTags.length" class="notes-tag-index__empty">NO TAGS YET</p>
        </div>
      </template>
    </div>
    <template #footer>
      <NotesButton @click="emit('close')">CLOSE</NotesButton>
    </template>
  </NotesModal>
</template>
