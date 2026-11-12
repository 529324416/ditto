<script setup lang="ts">
withDefaults(
  defineProps<{
    as?: 'div' | 'aside' | 'main' | 'section'
  }>(),
  { as: 'div' }
)
</script>

<template>
  <component :is="as" class="ui-panel">
    <slot />
  </component>
</template>
