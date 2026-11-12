<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: 'md' | 'sm' | 'icon' | 'xs'
    variant?: 'default' | 'primary' | 'danger'
    /**
     * Marks a primary action that should use the theme's accent treatment.
     * Techwear keeps modal primary buttons neutral, so the Dashboard / Files
     * toolbar actions opt into the accent explicitly.
     */
    accent?: boolean
  }>(),
  { size: 'md', variant: 'default', accent: false }
)
</script>

<template>
  <button
    type="button"
    class="ui-button"
    :data-size="size"
    :data-variant="variant"
    :data-accent="accent ? 'true' : undefined"
  >
    <slot />
  </button>
</template>
