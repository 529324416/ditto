<script setup lang="ts">
import { X } from '@lucide/vue'
import UiModal from '@renderer/ui/UiModal.vue'

withDefaults(
  defineProps<{
    open: boolean
    title: string
    kicker?: string
    role?: 'dialog' | 'alertdialog'
    layer?: 'base' | 'confirm'
    modalClass?: string
    closeTitle?: string
  }>(),
  {
    kicker: '',
    role: 'dialog',
    layer: 'base',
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
    :role="role"
    :layer="layer"
    :aria-label="title"
    class="todo-modal"
    :class="modalClass"
    :show-close="false"
    overlay-class="todo-modal__overlay"
    head-class="todo-modal__head"
    body-class="todo-modal__body"
    footer-class="todo-modal__foot"
    @close="emit('close')"
  >
    <template #heading>
      <slot name="heading">
        <div>
          <span class="todo-modal__kicker">{{ kicker }}</span>
          <h2 class="todo-modal__title">{{ title }}</h2>
        </div>
      </slot>
    </template>
    <template #actions>
      <button
        type="button"
        class="ui-modal__close todo-modal__close"
        :aria-label="closeTitle"
        @click="emit('close')"
      >
        <X :size="15" :stroke-width="1.6" />
      </button>
    </template>
    <slot />
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </UiModal>
</template>
