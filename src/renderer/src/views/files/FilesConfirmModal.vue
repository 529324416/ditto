<script setup lang="ts">
import { X } from '@lucide/vue'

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
    kicker: 'FILES',
    confirmLabel: 'CONFIRM',
    busy: false,
    danger: false
  }
)

const emit = defineEmits<{ confirm: []; close: [] }>()
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="files-modal__overlay files-modal__overlay--confirm"
      @click.self="emit('close')"
    >
      <section class="files-modal files-modal--confirm" role="alertdialog" aria-modal="true">
        <header class="files-modal__head">
          <div>
            <span class="files-modal__kicker">{{ kicker }}</span>
            <h2 class="files-modal__title">{{ title }}</h2>
          </div>
          <button type="button" class="files-modal__close" title="Close" @click="emit('close')">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>
        <div class="files-modal__body">
          <p class="files-modal__message">{{ message }}</p>
        </div>
        <footer class="files-modal__actions">
          <button type="button" class="files-button" @click="emit('close')">CANCEL</button>
          <button
            type="button"
            class="files-button"
            :class="{ 'is-primary': !danger, 'is-danger': danger }"
            :disabled="busy"
            @click="emit('confirm')"
          >
            {{ busy ? 'WORKING…' : confirmLabel }}
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
