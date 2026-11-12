<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import NotesModal from './NotesModal.vue'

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
    kicker: 'NOTES',
    label: 'NAME',
    initialValue: '',
    placeholder: '',
    submitLabel: 'CREATE',
    busy: false,
    error: null
  }
)

const emit = defineEmits<{
  submit: [value: string]
  close: []
}>()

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
  <NotesModal
    :open="open"
    :kicker="kicker"
    :title="title"
    modal-class="notes-modal--prompt"
    @close="emit('close')"
  >
    <label class="notes-field">
      <span class="notes-field__label">{{ label }}</span>
      <input
        ref="input"
        v-model="value"
        class="notes-field__input"
        type="text"
        :placeholder="placeholder"
        spellcheck="false"
        @keydown.enter.prevent="submit"
        @keydown.esc.prevent="emit('close')"
      />
    </label>
    <p v-if="error" class="notes-modal__error">{{ error }}</p>
    <template #footer>
      <button type="button" class="notes-button" @click="emit('close')">CANCEL</button>
      <button
        type="button"
        class="notes-button is-primary"
        :disabled="busy || !value.trim()"
        @click="submit"
      >
        {{ busy ? 'WORKING…' : submitLabel }}
      </button>
    </template>
  </NotesModal>
</template>
