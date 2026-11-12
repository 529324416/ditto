<script setup lang="ts">
import { ref } from 'vue'
import { X } from '@lucide/vue'

defineOptions({ inheritAttrs: false })

withDefaults(
  defineProps<{
    open: boolean
    kicker?: string
    title: string
    role?: 'dialog' | 'alertdialog'
    layer?: 'base' | 'confirm'
    overlayClass?: string
    headClass?: string
    closeClass?: string
    bodyClass?: string
    footerClass?: string
    showClose?: boolean
    closeTitle?: string
  }>(),
  {
    kicker: '',
    role: 'dialog',
    layer: 'base',
    overlayClass: '',
    headClass: '',
    closeClass: '',
    bodyClass: '',
    footerClass: '',
    showClose: true,
    closeTitle: 'Close'
  }
)

const emit = defineEmits<{ close: [] }>()
const closeButton = ref<HTMLButtonElement | null>(null)

defineExpose({
  focusClose: () => closeButton.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="ui-modal__overlay"
      :class="[{ 'ui-modal__overlay--confirm': layer === 'confirm' }, overlayClass]"
      @click.self="emit('close')"
    >
      <section v-bind="$attrs" class="ui-modal" :role="role" aria-modal="true">
        <header class="ui-modal__head" :class="headClass">
          <slot name="heading">
            <div>
              <span class="ui-modal__kicker">{{ kicker }}</span>
              <h2 class="ui-modal__title">{{ title }}</h2>
            </div>
          </slot>
          <div v-if="$slots.actions" class="ui-modal__head-actions">
            <slot name="actions" />
            <button
              v-if="showClose"
              ref="closeButton"
              type="button"
              class="ui-modal__close"
              :class="closeClass"
              :title="closeTitle"
              @click="emit('close')"
            >
              <X :size="16" :stroke-width="1.8" />
            </button>
          </div>
          <button
            v-else-if="showClose"
            ref="closeButton"
            type="button"
            class="ui-modal__close"
            :class="closeClass"
            :title="closeTitle"
            @click="emit('close')"
          >
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>
        <div class="ui-modal__body" :class="bodyClass">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="ui-modal__actions" :class="footerClass">
          <slot name="footer" />
        </footer>
      </section>
    </div>
  </Teleport>
</template>
