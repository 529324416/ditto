<script setup lang="ts">
import NotesModal from './NotesModal.vue'

withDefaults(
  defineProps<{
    open: boolean
    kicker?: string
    title: string
    message: string
    confirmLabel?: string
    busy?: boolean
    danger?: boolean
  }>(),
  {
    kicker: 'NOTES',
    confirmLabel: 'CONFIRM',
    busy: false,
    danger: false
  }
)

const emit = defineEmits<{ confirm: []; close: [] }>()
</script>

<template>
  <NotesModal
    :open="open"
    :kicker="kicker"
    :title="title"
    role="alertdialog"
    modal-class="notes-modal--confirm"
    @close="emit('close')"
  >
    <p class="notes-modal__message">{{ message }}</p>
    <template #footer>
      <button type="button" class="notes-button" @click="emit('close')">CANCEL</button>
      <button
        type="button"
        class="notes-button"
        :class="{ 'is-primary': !danger, 'is-danger': danger }"
        :disabled="busy"
        @click="emit('confirm')"
      >
        {{ busy ? 'WORKING…' : confirmLabel }}
      </button>
    </template>
  </NotesModal>
</template>
