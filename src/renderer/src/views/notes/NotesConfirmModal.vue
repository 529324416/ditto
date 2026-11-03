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
    kicker: 'NOTES',
    confirmLabel: 'CONFIRM',
    busy: false,
    danger: false
  }
)

const emit = defineEmits<{ confirm: []; close: [] }>()
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="notes-modal__overlay" @click.self="emit('close')">
      <section class="notes-modal notes-modal--confirm" role="alertdialog" aria-modal="true">
        <header class="notes-modal__head">
          <div>
            <span class="notes-modal__kicker">{{ kicker }}</span>
            <h2 class="notes-modal__title">{{ title }}</h2>
          </div>
          <button type="button" class="notes-modal__close" title="Close" @click="emit('close')">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>
        <div class="notes-modal__body">
          <p class="notes-modal__message">{{ message }}</p>
        </div>
        <footer class="notes-modal__actions">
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
        </footer>
      </section>
    </div>
  </Teleport>
</template>
