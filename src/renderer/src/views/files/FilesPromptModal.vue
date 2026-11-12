<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import UiButton from '@renderer/ui/UiButton.vue'
import UiModal from '@renderer/ui/UiModal.vue'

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
  <UiModal
    :open="open"
    :kicker="kicker"
    :title="title"
    class="files-modal--prompt"
    @close="emit('close')"
  >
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
    <template #footer>
      <UiButton size="sm" @click="emit('close')">CANCEL</UiButton>
      <UiButton
        size="sm"
        variant="primary"
        :disabled="busy || !value.trim()"
        @click="submit"
      >
        {{ busy ? 'WORKING…' : submitLabel }}
      </UiButton>
    </template>
  </UiModal>
</template>
