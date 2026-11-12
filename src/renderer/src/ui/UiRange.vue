<script setup lang="ts">
withDefaults(
  defineProps<{
    modelValue: number
    min: number
    max: number
    step?: number
    width?: 'md' | 'full'
    ariaLabel?: string
  }>(),
  { step: 1, width: 'md', ariaLabel: undefined }
)

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

function onInput(event: Event): void {
  emit('update:modelValue', Number((event.target as HTMLInputElement).value))
}
</script>

<template>
  <input
    class="ui-range"
    type="range"
    :data-width="width"
    :value="modelValue"
    :min="min"
    :max="max"
    :step="step"
    :aria-label="ariaLabel"
    @input="onInput"
  />
</template>
