<script setup lang="ts">
import { AlertTriangle } from '@lucide/vue'
import NotesModal from './NotesModal.vue'

defineProps<{
  open: boolean
  mode: 'conflict' | 'missing'
  path: string
  busy?: boolean
}>()

const emit = defineEmits<{
  reload: []
  overwrite: []
  recreate: []
  discard: []
  close: []
}>()
</script>

<template>
  <NotesModal
    :open="open"
    :kicker="mode === 'conflict' ? 'NOTES / CONFLICT' : 'NOTES / MISSING FILE'"
    :title="
      mode === 'conflict' ? 'This note changed on disk' : 'This note was deleted outside Ditto'
    "
    role="alertdialog"
    modal-class="notes-modal--conflict"
    close-title="Keep editing"
    @close="emit('close')"
  >
    <div class="notes-conflict__banner">
      <AlertTriangle :size="17" :stroke-width="1.7" />
      <div>
        <strong>{{ path }}</strong>
        <p v-if="mode === 'conflict'">
          Another program wrote this file after Ditto loaded it. Choose which version to keep.
          Autosave is paused until this is resolved.
        </p>
        <p v-else>
          The file no longer exists on disk. Recreate it with the current draft, or discard the draft.
        </p>
      </div>
    </div>
    <template #footer>
      <template v-if="mode === 'conflict'">
        <button type="button" class="notes-button" :disabled="busy" @click="emit('overwrite')">
          OVERWRITE DISK
        </button>
        <button
          type="button"
          class="notes-button is-primary"
          :disabled="busy"
          @click="emit('reload')"
        >
          RELOAD FROM DISK
        </button>
      </template>
      <template v-else>
        <button type="button" class="notes-button" :disabled="busy" @click="emit('discard')">
          DISCARD DRAFT
        </button>
        <button
          type="button"
          class="notes-button is-primary"
          :disabled="busy"
          @click="emit('recreate')"
        >
          RECREATE FILE
        </button>
      </template>
    </template>
  </NotesModal>
</template>
