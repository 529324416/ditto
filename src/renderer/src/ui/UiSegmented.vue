<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'default' | 'separated' }>(), { variant: 'default' })
</script>

<template>
  <div class="ui-segmented" :data-variant="variant">
    <slot />
  </div>
</template>
