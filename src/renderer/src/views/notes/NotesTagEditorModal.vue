<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Star, X } from '@lucide/vue'
import {
  addNotesTag,
  isNotesFavoriteTag,
  isNotesStatusTag,
  isNotesSystemTag,
  normalizeNotesUserTag,
  notesStatusValue,
  removeNotesTag,
  setNotesFavoriteTag,
  setNotesStatusTag,
  normalizeNotesTags
} from '@shared/notes-tags'
import UiInput from '@renderer/ui/UiInput.vue'
import NotesButton from './NotesButton.vue'
import NotesModal from './NotesModal.vue'

export interface NotesTagEditorItem {
  path: string
  title: string
  tags: string[]
}

type FavoriteMode = 'keep' | 'on' | 'off'
type StatusMode = 'keep' | 'set' | 'clear'

const props = withDefaults(
  defineProps<{
    open: boolean
    items: NotesTagEditorItem[]
    busy?: boolean
  }>(),
  { busy: false }
)

const emit = defineEmits<{
  close: []
  apply: [changes: { path: string; tags: string[] }[]]
}>()

const bulk = computed(() => props.items.length > 1)
const single = computed(() => props.items[0] ?? null)

const singleTags = ref<string[]>([])
const singleFavorite = ref(false)
const singleStatus = ref('')
const tagInput = ref('')
const favoriteMode = ref<FavoriteMode>('keep')
const addTagInput = ref('')
const removeTagInput = ref('')
const statusMode = ref<StatusMode>('keep')
const bulkStatusInput = ref('')

watch(
  () => props.open,
  (open) => {
    if (!open) return
    const item = props.items[0]
    singleTags.value = item
      ? item.tags.filter((tag) => !isNotesSystemTag(tag))
      : []
    singleFavorite.value = Boolean(item?.tags.some(isNotesFavoriteTag))
    singleStatus.value = item?.tags.map(notesStatusValue).find((value) => value !== null) ?? ''
    tagInput.value = ''
    favoriteMode.value = 'keep'
    addTagInput.value = ''
    removeTagInput.value = ''
    statusMode.value = 'keep'
    bulkStatusInput.value = ''
  },
  { immediate: true }
)

function systemExtras(tags: readonly string[]): string[] {
  return normalizeNotesTags(tags.filter((tag) => isNotesSystemTag(tag)))
}

function addSingleTag(): void {
  const tag = normalizeNotesUserTag(tagInput.value)
  if (!tag) return
  singleTags.value = addNotesTag(singleTags.value, tag)
  tagInput.value = ''
}

function removeSingleTag(tag: string): void {
  singleTags.value = removeNotesTag(singleTags.value, tag)
}

function applySingle(): void {
  const item = single.value
  if (!item) return
  const unknownSystem = systemExtras(item.tags).filter(
    (tag) => !isNotesFavoriteTag(tag) && !isNotesStatusTag(tag)
  )
  let next: string[] = [...singleTags.value, ...unknownSystem]
  next = setNotesFavoriteTag(next, singleFavorite.value)
  next = setNotesStatusTag(next, singleStatus.value)
  emit('apply', [{ path: item.path, tags: next }])
}

function applyBulk(): void {
  const addTag = normalizeNotesUserTag(addTagInput.value)
  const removeTag = normalizeNotesUserTag(removeTagInput.value)
  const status = statusMode.value === 'set' ? bulkStatusInput.value : statusMode.value === 'clear' ? '' : null
  const changes: { path: string; tags: string[] }[] = []
  for (const item of props.items) {
    let next = [...item.tags]
    if (addTag) next = addNotesTag(next, addTag)
    if (removeTag) next = removeNotesTag(next, removeTag)
    if (favoriteMode.value === 'on') next = setNotesFavoriteTag(next, true)
    if (favoriteMode.value === 'off') next = setNotesFavoriteTag(next, false)
    if (status !== null) next = setNotesStatusTag(next, status)
    if (normalizeNotesTags(next).join('\u0000') !== normalizeNotesTags(item.tags).join('\u0000')) {
      changes.push({ path: item.path, tags: next })
    }
  }
  emit('apply', changes)
}

function apply(): void {
  if (bulk.value) applyBulk()
  else applySingle()
}

</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / TAGS"
    :title="bulk ? `Edit tags · ${items.length} documents` : 'Edit tags'"
    modal-class="notes-modal--tags"
    @close="emit('close')"
  >
    <template v-if="bulk">
      <div class="notes-tags-editor">
        <p class="notes-tags-editor__hint">
          Apply a tag change to every selected document. Empty fields are ignored.
        </p>
        <label class="notes-field">
          <span class="notes-field__label">ADD TAG</span>
          <UiInput
            v-model="addTagInput"
            size="lg"
            tone="sunken"
            :focus-ring="false"
            placeholder="code, prompt, model:qwen-image"
            spellcheck="false"
            @keydown.enter.prevent="apply"
          />
        </label>
        <label class="notes-field">
          <span class="notes-field__label">REMOVE TAG</span>
          <UiInput
            v-model="removeTagInput"
            size="lg"
            tone="sunken"
            :focus-ring="false"
            placeholder="tag to remove"
            spellcheck="false"
            @keydown.enter.prevent="apply"
          />
        </label>
        <div class="notes-field notes-tags-editor__row">
          <span class="notes-field__label">FAVORITE</span>
          <select v-model="favoriteMode" class="notes-tags-editor__select">
            <option value="keep">Keep</option>
            <option value="on">Add favorite</option>
            <option value="off">Remove favorite</option>
          </select>
        </div>
        <div class="notes-field notes-tags-editor__row">
          <span class="notes-field__label">STATUS</span>
          <select v-model="statusMode" class="notes-tags-editor__select">
            <option value="keep">Keep</option>
            <option value="set">Set</option>
            <option value="clear">Clear</option>
          </select>
          <UiInput
            v-if="statusMode === 'set'"
            v-model="bulkStatusInput"
            size="sm"
            tone="sunken"
            :focus-ring="false"
            placeholder="status value"
            spellcheck="false"
            @keydown.enter.prevent="apply"
          />
        </div>
      </div>
    </template>

    <template v-else-if="single">
      <div class="notes-tags-editor">
        <p class="notes-tags-editor__hint">{{ single.title }}</p>
        <div class="notes-tags-editor__chips">
          <button
            v-for="tag in singleTags"
            :key="tag"
            type="button"
            class="notes-tag-chip"
            :title="`Remove #${tag}`"
            @click="removeSingleTag(tag)"
          >
            <span>#{{ tag }}</span>
            <X :size="11" :stroke-width="2" />
          </button>
          <span v-if="!singleTags.length" class="notes-tags-editor__empty">NO NORMAL TAGS</span>
        </div>
        <label class="notes-field">
          <span class="notes-field__label">ADD TAG</span>
          <UiInput
            v-model="tagInput"
            size="lg"
            tone="sunken"
            :focus-ring="false"
            placeholder="code, prompt, model:qwen-image"
            spellcheck="false"
            @keydown.enter.prevent="addSingleTag"
          />
        </label>
        <div class="notes-field notes-tags-editor__row">
          <span class="notes-field__label">FAVORITE</span>
          <button
            type="button"
            class="notes-tags-editor__star"
            :class="{ 'is-on': singleFavorite }"
            :aria-pressed="singleFavorite"
            @click="singleFavorite = !singleFavorite"
          >
            <Star :size="14" :stroke-width="1.8" :fill="singleFavorite ? 'currentColor' : 'none'" />
            {{ singleFavorite ? 'FAVORITE' : 'NOT FAVORITE' }}
          </button>
        </div>
        <label class="notes-field">
          <span class="notes-field__label">STATUS</span>
          <UiInput
            v-model="singleStatus"
            size="lg"
            tone="sunken"
            :focus-ring="false"
            placeholder="status value (empty clears)"
            spellcheck="false"
            @keydown.enter.prevent="apply"
          />
        </label>
      </div>
    </template>

    <template #footer>
      <NotesButton @click="emit('close')">CANCEL</NotesButton>
      <NotesButton variant="primary" :disabled="busy || !items.length" @click="apply">
        {{ busy ? 'SAVING…' : 'APPLY' }}
      </NotesButton>
    </template>
  </NotesModal>
</template>
