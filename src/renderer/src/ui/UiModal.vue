<script setup lang="ts">
import { X } from '@lucide/vue'

defineOptions({ inheritAttrs: false })

withDefaults(
  defineProps<{
    open: boolean
    kicker?: string
    title: string
    role?: 'dialog' | 'alertdialog'
    layer?: 'base' | 'confirm'
    bodyClass?: string
    footerClass?: string
  }>(),
  {
    kicker: '',
    role: 'dialog',
    layer: 'base',
    bodyClass: '',
    footerClass: ''
  }
)

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="ui-modal__overlay"
      :class="{ 'ui-modal__overlay--confirm': layer === 'confirm' }"
      @click.self="emit('close')"
    >
      <section v-bind="$attrs" class="ui-modal" :role="role" aria-modal="true">
        <header class="ui-modal__head">
          <div>
            <span class="ui-modal__kicker">{{ kicker }}</span>
            <h2 class="ui-modal__title">{{ title }}</h2>
          </div>
          <button type="button" class="ui-modal__close" title="Close" @click="emit('close')">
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
