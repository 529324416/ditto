<script setup lang="ts">
import UiButton from '@renderer/ui/UiButton.vue'

withDefaults(
  defineProps<{
    variant?: 'default' | 'primary' | 'danger'
    disabled?: boolean
  }>(),
  { variant: 'default', disabled: false }
)
</script>

<template>
  <UiButton
    class="notes-button"
    :variant="variant"
    :disabled="disabled"
    :accent="variant === 'primary'"
    :strong="variant === 'primary'"
  >
    <slot />
  </UiButton>
</template>
