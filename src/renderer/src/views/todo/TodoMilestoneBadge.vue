<script setup lang="ts">
import AppIcon from '@renderer/components/AppIcon.vue'

withDefaults(
  defineProps<{
    variant?: 'business' | 'scifi'
  }>(),
  { variant: 'business' }
)
</script>

<template>
  <span class="todo-milestone" :class="`is-${variant}`" role="status" aria-label="Milestone">
    <AppIcon id="star" :size="10" />
    <span>MILESTONE</span>
  </span>
</template>

<style scoped>
.todo-milestone {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  width: fit-content;
  min-height: 22px;
  padding: 0 7px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--line));
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
  line-height: 1;
}

.todo-milestone.is-scifi {
  border-radius: 0;
}

.todo-milestone.is-scifi :deep(.app-icon) {
  filter: drop-shadow(0 0 3px color-mix(in srgb, var(--accent) 40%, transparent));
}
</style>
