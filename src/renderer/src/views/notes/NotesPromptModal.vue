<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import NotesButton from './NotesButton.vue'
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
    selectLabel?: string
    selectValue?: string
    selectOptions?: { value: string; label: string }[]
  }>(),
  {
    kicker: 'NOTES',
    label: 'NAME',
    initialValue: '',
    placeholder: '',
    submitLabel: 'CREATE',
    busy: false,
    error: null,
    selectLabel: '',
    selectValue: '',
    selectOptions: () => []
  }
)

const emit = defineEmits<{
  submit: [value: string]
  select: [value: string]
  close: []
}>()

const value = ref(props.initialValue)
const input = ref<InstanceType<typeof UiInput> | null>(null)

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

watch(
  () => props.initialValue,
  (next) => {
    if (props.open) value.value = next
  }
)

function select(event: Event): void {
  emit('select', (event.target as HTMLSelectElement).value)
}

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
      <UiInput
        ref="input"
        v-model="value"
        size="lg"
        tone="sunken"
        :focus-ring="false"
        type="text"
        :placeholder="placeholder"
        spellcheck="false"
        @keydown.enter.prevent="submit"
        @keydown.esc.prevent="emit('close')"
      />
    </label>
    <label v-if="selectOptions.length" class="notes-field">
      <span class="notes-field__label">{{ selectLabel }}</span>
      <UiSelect
        tone="sunken"
        :value="selectValue"
        @change="select"
      >
        <option v-for="option in selectOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </UiSelect>
    </label>
    <p v-if="error" class="notes-modal__error">{{ error }}</p>
    <template #footer>
      <NotesButton @click="emit('close')">CANCEL</NotesButton>
      <NotesButton
        variant="primary"
        :disabled="busy || !value.trim()"
        @click="submit"
      >
        {{ busy ? 'WORKING…' : submitLabel }}
      </NotesButton>
    </template>
  </NotesModal>
</template>
