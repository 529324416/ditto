<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: 'md' | 'sm'
    tone?: 'default' | 'sunken'
  }>(),
  { size: 'md', tone: 'default' }
)
</script>

<template>
  <select class="ui-select" :data-size="size" :data-tone="tone">
    <slot />
  </select>
</template>
