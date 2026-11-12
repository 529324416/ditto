<script setup lang="ts">
import NotesButton from './NotesButton.vue'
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
      <NotesButton @click="emit('close')">CANCEL</NotesButton>
      <NotesButton
        :variant="danger ? 'danger' : 'primary'"
        :disabled="busy"
        @click="emit('confirm')"
      >
        {{ busy ? 'WORKING…' : confirmLabel }}
      </NotesButton>
    </template>
  </NotesModal>
</template>
