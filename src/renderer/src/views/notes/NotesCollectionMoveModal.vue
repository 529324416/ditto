<script setup lang="ts">
import { ref, watch } from 'vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import NotesButton from './NotesButton.vue'
import NotesModal from './NotesModal.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    count: number
    folders: { value: string; label: string }[]
    busy?: boolean
  }>(),
  { busy: false }
)

const emit = defineEmits<{ close: []; move: [targetFolder: string] }>()

const target = ref('')

watch(
  () => props.open,
  (open) => {
    if (open) target.value = ''
  }
)
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / COLLECTION"
    :title="`Move ${count} document${count === 1 ? '' : 's'}`"
    modal-class="notes-modal--move"
    @close="emit('close')"
  >
    <label class="notes-field">
      <span class="notes-field__label">TARGET FOLDER</span>
      <UiSelect tone="sunken" :value="target" @change="target = ($event.target as HTMLSelectElement).value">
        <option value="">NOTES ROOT</option>
        <option v-for="folder in folders" :key="folder.value" :value="folder.value">
          {{ folder.label }}
        </option>
      </UiSelect>
    </label>
    <template #footer>
      <NotesButton @click="emit('close')">CANCEL</NotesButton>
      <NotesButton variant="primary" :disabled="busy" @click="emit('move', target)">
        {{ busy ? 'MOVING…' : 'MOVE' }}
      </NotesButton>
    </template>
  </NotesModal>
</template>

