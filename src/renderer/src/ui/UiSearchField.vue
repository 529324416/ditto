<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'default' | 'strong'
  }>(),
  { tone: 'default' }
)
</script>

<template>
  <label class="ui-search" :data-tone="tone">
    <slot />
  </label>
</template>
