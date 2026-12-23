<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import {
  TIMELINE_NODE_TITLE_MAX,
  isValidTimelineDate
} from '@renderer/features/notes/timeline'
import UiInput from '@renderer/ui/UiInput.vue'
import NotesButton from './NotesButton.vue'
import NotesModal from './NotesModal.vue'

const props = defineProps<{
  open: boolean
  mode: 'create' | 'edit'
  initialDate: string
  initialTitle: string
}>()

const emit = defineEmits<{
  close: []
  save: [payload: { date: string; title: string }]
}>()

const date = ref('')
const title = ref('')
const error = ref('')
const titleInput = ref<InstanceType<typeof UiInput> | null>(null)

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    date.value = props.initialDate
    title.value = props.initialTitle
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
  const nextTitle = title.value.trim().slice(0, TIMELINE_NODE_TITLE_MAX)
  if (!nextTitle) {
    error.value = '请输入时间标记的标题。'
    return
  }
  emit('save', { date: nextDate, title: nextTitle })
}
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / TIMELINE"
    :title="mode === 'create' ? 'NEW TIMEPIN' : 'EDIT TIMEPIN'"
    modal-class="notes-timeline-pin-editor-modal notes-timeline-form-modal"
    close-title="Close timepin editor"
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
          placeholder="现在 / 过年 / 元旦节"
          @keydown.enter.prevent="submit"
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
