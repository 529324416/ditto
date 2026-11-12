<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    modelValue?: string | number
    size?: 'md' | 'lg'
    tone?: 'default' | 'sunken'
    focusRing?: boolean
  }>(),
  { modelValue: '', size: 'md', tone: 'default', focusRing: true }
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const input = ref<HTMLInputElement | null>(null)

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

defineExpose({
  focus: () => input.value?.focus(),
  select: () => input.value?.select()
})
</script>

<template>
  <input
    ref="input"
    class="ui-input"
    :data-size="size"
    :data-tone="tone"
    :data-focus-ring="focusRing ? undefined : 'false'"
    :value="modelValue"
    @input="onInput"
  />
</template>
