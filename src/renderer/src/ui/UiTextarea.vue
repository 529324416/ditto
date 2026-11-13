<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    modelValue?: string
    rows?: number
    size?: 'sm' | 'md' | 'lg'
    tone?: 'default' | 'sunken'
    focusRing?: boolean
    mono?: boolean
  }>(),
  { modelValue: '', rows: 4, size: 'md', tone: 'default', focusRing: true, mono: false }
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const textarea = ref<HTMLTextAreaElement | null>(null)

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}

defineExpose({
  focus: () => textarea.value?.focus(),
  select: () => textarea.value?.select()
})
</script>

<template>
  <textarea
    ref="textarea"
    class="ui-textarea"
    :data-size="size"
    :data-tone="tone"
    :data-focus-ring="focusRing ? undefined : 'false'"
    :data-mono="mono ? 'true' : undefined"
    :rows="rows"
    :value="modelValue"
    @input="onInput"
  />
</template>
