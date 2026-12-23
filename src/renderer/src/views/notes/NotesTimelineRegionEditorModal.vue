<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import {
  TIMELINE_NODE_DESCRIPTION_MAX,
  TIMELINE_NODE_TITLE_MAX,
  isValidTimelineDate,
  timelineDayNumber
} from '@renderer/features/notes/timeline'
import UiInput from '@renderer/ui/UiInput.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import NotesButton from './NotesButton.vue'
import NotesModal from './NotesModal.vue'

const props = defineProps<{
  open: boolean
  mode: 'create' | 'edit'
  initialStart: string
  initialEnd: string
  initialTitle: string
  initialDescription: string
}>()

const emit = defineEmits<{
  close: []
  save: [payload: { start: string; end: string; title: string; description: string }]
}>()

const start = ref('')
const end = ref('')
const title = ref('')
const description = ref('')
const error = ref('')
const titleInput = ref<InstanceType<typeof UiInput> | null>(null)

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    start.value = props.initialStart
    end.value = props.initialEnd
    title.value = props.initialTitle
    description.value = props.initialDescription
    error.value = ''
    await nextTick()
    if (!props.open) return
    titleInput.value?.focus()
    titleInput.value?.select()
  },
  { immediate: true }
)

function submit(): void {
  const nextStart = start.value.trim()
  const nextEnd = end.value.trim()
  if (!isValidTimelineDate(nextStart) || !isValidTimelineDate(nextEnd)) {
    error.value = '请选择有效的开始与结束日期。'
    return
  }
  if (timelineDayNumber(nextStart) > timelineDayNumber(nextEnd)) {
    error.value = '开始日期不能晚于结束日期。'
    return
  }
  emit('save', {
    start: nextStart,
    end: nextEnd,
    title: title.value.trim().slice(0, TIMELINE_NODE_TITLE_MAX),
    description: description.value.trim().slice(0, TIMELINE_NODE_DESCRIPTION_MAX)
  })
}
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / TIMELINE"
    :title="mode === 'create' ? 'NEW REGION' : 'EDIT REGION'"
    modal-class="notes-timeline-region-editor-modal notes-timeline-form-modal"
    close-title="Close region editor"
    @close="emit('close')"
  >
    <div class="notes-timeline-editor">
      <label class="notes-field">
        <span class="notes-field__label">START</span>
        <UiInput
          v-model="start"
          type="date"
          size="sm"
          @keydown.enter.prevent="submit"
        />
      </label>
      <label class="notes-field">
        <span class="notes-field__label">END</span>
        <UiInput
          v-model="end"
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
          placeholder="Region title"
          @keydown.enter.prevent="submit"
        />
      </label>
      <label class="notes-field">
        <span class="notes-field__label">DESCRIPTION</span>
        <UiTextarea
          v-model="description"
          size="sm"
          :rows="7"
          :maxlength="TIMELINE_NODE_DESCRIPTION_MAX"
          placeholder="What happens in this region?"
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
