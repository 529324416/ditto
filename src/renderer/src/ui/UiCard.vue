<script setup lang="ts">
withDefaults(
  defineProps<{
    as?: 'div' | 'button'
    selected?: boolean
  }>(),
  { as: 'div', selected: false }
)
</script>

<template>
  <component :is="as" class="ui-card" :class="{ 'is-selected': selected }">
    <slot />
  </component>
</template>
