<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'default' | 'separated'; size?: 'md' | 'sm' }>(), {
  variant: 'default',
  size: 'md'
})
</script>

<template>
  <div class="ui-segmented" :data-variant="variant" :data-size="size">
    <slot />
  </div>
</template>
