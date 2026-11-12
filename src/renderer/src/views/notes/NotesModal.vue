<script setup lang="ts">
import UiModal from '@renderer/ui/UiModal.vue'

withDefaults(
  defineProps<{
    open: boolean
    kicker?: string
    title: string
    role?: 'dialog' | 'alertdialog'
    modalClass?: string
    closeTitle?: string
  }>(),
  {
    kicker: 'NOTES',
    role: 'dialog',
    modalClass: '',
    closeTitle: 'Close'
  }
)

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <UiModal
    :open="open"
    :title="title"
    class="notes-modal"
    :class="modalClass"
    :role="role"
    overlay-class="notes-modal__overlay"
    head-class="notes-modal__head"
    close-class="notes-modal__close"
    :close-title="closeTitle"
    body-class="notes-modal__body"
    footer-class="notes-modal__actions"
    @close="emit('close')"
  >
    <template #heading>
      <div>
        <span class="notes-modal__kicker">{{ kicker }}</span>
        <h2 class="notes-modal__title">{{ title }}</h2>
      </div>
    </template>
    <slot />
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </UiModal>
</template>
