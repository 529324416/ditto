<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import {
  TIMELINE_NODE_DESCRIPTION_MAX,
  TIMELINE_NODE_TITLE_MAX,
  isValidTimelineDate,
  type TimelineImportance
} from '@renderer/features/notes/timeline'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import NotesButton from './NotesButton.vue'
import NotesModal from './NotesModal.vue'

const props = defineProps<{
  open: boolean
  mode: 'create' | 'edit'
  initialDate: string
  initialTitle: string
  initialDescription: string
  initialImportance: TimelineImportance | null
}>()

const emit = defineEmits<{
  close: []
  save: [
    payload: {
      date: string
      title: string
      description: string
      importance: TimelineImportance | null
    }
  ]
}>()

const date = ref('')
const title = ref('')
const description = ref('')
const importance = ref<TimelineImportance | ''>('')
const error = ref('')
const titleInput = ref<InstanceType<typeof UiInput> | null>(null)

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    date.value = props.initialDate
    title.value = props.initialTitle
    description.value = props.initialDescription
    importance.value = props.initialImportance ?? ''
    error.value = ''
    await nextTick()
    if (!props.open) return
    titleInput.value?.focus()
    titleInput.value?.select()
  },
  { immediate: true }
)

function submit(): void {
  const nextDate = date.value.trim()
  if (!isValidTimelineDate(nextDate)) {
    error.value = '请选择有效的日期。'
    return
  }
  emit('save', {
    date: nextDate,
    title: title.value.trim().slice(0, TIMELINE_NODE_TITLE_MAX),
    description: description.value.trim().slice(0, TIMELINE_NODE_DESCRIPTION_MAX),
    importance: importance.value || null
  })
}

function onImportanceChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  importance.value =
    value === 'important' || value === 'secondary' ? value : ''
}
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / TIMELINE"
    :title="mode === 'create' ? 'NEW MILESTONE' : 'EDIT MILESTONE'"
    modal-class="notes-timeline-editor-modal notes-timeline-form-modal"
    close-title="Close milestone editor"
    @close="emit('close')"
  >
    <div class="notes-timeline-editor">
      <label class="notes-field">
        <span class="notes-field__label">DATE</span>
        <UiInput
          v-model="date"
          type="date"
          size="sm"
          @keydown.enter.prevent="submit"
        />
      </label>
      <label class="notes-field">
        <span class="notes-field__label">TITLE</span>
        <UiInput
          ref="titleInput"
          v-model="title"
          size="sm"
          :maxlength="TIMELINE_NODE_TITLE_MAX"
          placeholder="Milestone title"
          @keydown.enter.prevent="submit"
        />
      </label>
      <label class="notes-field">
        <span class="notes-field__label">IMPORTANCE</span>
        <UiSelect
          :value="importance"
          size="sm"
          aria-label="Milestone importance"
          @change="onImportanceChange"
        >
          <option value="">NONE</option>
          <option value="important">IMPORTANT</option>
          <option value="secondary">SECONDARY</option>
        </UiSelect>
      </label>
      <label class="notes-field">
        <span class="notes-field__label">DESCRIPTION</span>
        <UiTextarea
          v-model="description"
          size="sm"
          :rows="7"
          :maxlength="TIMELINE_NODE_DESCRIPTION_MAX"
          placeholder="What happens at this milestone?"
        />
      </label>
      <p v-if="error" class="notes-modal__error">{{ error }}</p>
    </div>

    <template #footer>
      <NotesButton @click="emit('close')">CANCEL</NotesButton>
      <NotesButton variant="primary" @click="submit">
        {{ mode === 'create' ? 'CREATE' : 'SAVE' }}
      </NotesButton>
    </template>
  </NotesModal>
</template>

<style scoped>
.notes-timeline-editor {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
