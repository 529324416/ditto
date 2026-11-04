<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { X } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    kicker?: string
    title: string
    label?: string
    initialValue?: string
    placeholder?: string
    submitLabel?: string
    busy?: boolean
    error?: string | null
  }>(),
  {
    kicker: 'FILES',
    label: 'NAME',
    initialValue: '',
    placeholder: '',
    submitLabel: 'CREATE',
    busy: false,
    error: null
  }
)

const emit = defineEmits<{ submit: [value: string]; close: [] }>()

const value = ref(props.initialValue)
const input = ref<HTMLInputElement | null>(null)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    value.value = props.initialValue
    void nextTick(() => {
      input.value?.focus()
      input.value?.select()
    })
  },
  { immediate: true }
)

function submit(): void {
  const next = value.value.trim()
  if (!next) return
  emit('submit', next)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="files-modal__overlay" @click.self="emit('close')">
      <section class="files-modal files-modal--prompt" role="dialog" aria-modal="true">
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
          <label class="files-field">
            <span class="files-field__label">{{ label }}</span>
            <input
              ref="input"
              v-model="value"
              class="files-field__input"
              type="text"
              :placeholder="placeholder"
              spellcheck="false"
              @keydown.enter.prevent="submit"
              @keydown.esc.prevent="emit('close')"
            />
          </label>
          <p v-if="error" class="files-modal__error">{{ error }}</p>
        </div>
        <footer class="files-modal__actions">
          <button type="button" class="files-button" @click="emit('close')">CANCEL</button>
          <button
            type="button"
            class="files-button is-primary"
            :disabled="busy || !value.trim()"
            @click="submit"
          >
            {{ busy ? 'WORKING…' : submitLabel }}
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
