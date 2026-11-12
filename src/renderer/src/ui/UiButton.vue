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
    /** Techwear's accent primary actions use a heavier label; opt in per use. */
    strong?: boolean
  }>(),
  { size: 'md', variant: 'default', accent: false, strong: false }
)
</script>

<template>
  <button
    type="button"
    class="ui-button"
    :data-size="size"
    :data-variant="variant"
    :data-accent="accent ? 'true' : undefined"
    :data-strong="strong ? 'true' : undefined"
  >
    <slot />
  </button>
</template>
