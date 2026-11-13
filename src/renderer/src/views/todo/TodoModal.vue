<script setup lang="ts">
import { computed } from 'vue'
import { X } from '@lucide/vue'
import UiModal from '@renderer/ui/UiModal.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    kicker?: string
    role?: 'dialog' | 'alertdialog'
    layer?: 'base' | 'confirm'
    modalClass?: string
    overlayClass?: string
    headClass?: string
    closeClass?: string
    bodyClass?: string
    footerClass?: string
    closeTitle?: string
    closeIconSize?: number
  }>(),
  {
    kicker: '',
    role: 'dialog',
    layer: 'base',
    modalClass: '',
    overlayClass: '',
    headClass: '',
    closeClass: '',
    bodyClass: '',
    footerClass: '',
    closeTitle: 'Close',
    closeIconSize: 15
  }
)

const emit = defineEmits<{ close: [] }>()

function mergeClass(base: string, extra: string): string {
  return extra ? `${base} ${extra}` : base
}

const overlayClasses = computed(() => mergeClass('todo-modal__overlay', props.overlayClass))
const headClasses = computed(() => mergeClass('todo-modal__head', props.headClass))
const bodyClasses = computed(() => mergeClass('todo-modal__body', props.bodyClass))
const footerClasses = computed(() => mergeClass('todo-modal__foot', props.footerClass))
const closeClasses = computed(() => mergeClass('ui-modal__close todo-modal__close', props.closeClass))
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
    :overlay-class="overlayClasses"
    :head-class="headClasses"
    :body-class="bodyClasses"
    :footer-class="footerClasses"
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
        :class="closeClasses"
        :aria-label="closeTitle"
        @click="emit('close')"
      >
        <X :size="closeIconSize" :stroke-width="1.6" />
      </button>
    </template>
    <slot />
    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </UiModal>
</template>
