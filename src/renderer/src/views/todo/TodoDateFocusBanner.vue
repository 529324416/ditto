<script setup lang="ts">
import { X } from '@lucide/vue'

defineProps<{
  date: string
  count: number
  projectTitle: string
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  clear: []
}>()
</script>

<template>
  <div class="date-focus" :class="`is-${variant}`" role="status">
    <span class="date-focus__kicker">COMPLETED ON</span>
    <strong class="date-focus__date">{{ date }}</strong>
    <span class="date-focus__project">{{ projectTitle }}</span>
    <span class="date-focus__count">{{ count }} {{ count === 1 ? 'TASK' : 'TASKS' }}</span>
    <button type="button" class="date-focus__clear" @click="emit('clear')">
      <X :size="11" :stroke-width="1.8" />
      CLEAR DATE
    </button>
  </div>
</template>

<style scoped>
.date-focus {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 8px 11px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.date-focus.is-scifi {
  border-radius: 0;
}

.date-focus__kicker {
  flex: none;
  color: var(--accent);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.date-focus__date {
  flex: none;
  color: var(--text);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.03em;
}

.date-focus__project {
  overflow: hidden;
  color: var(--text-soft);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.date-focus__count {
  flex: none;
  margin-left: auto;
  color: var(--text-faint);
}

.date-focus__clear {
  display: flex;
  flex: none;
  gap: 4px;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.date-focus__clear:hover {
  border-color: var(--accent);
  color: var(--accent);
}
</style>
