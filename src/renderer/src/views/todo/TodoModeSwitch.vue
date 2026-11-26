<script setup lang="ts">
import {
  TODO_BROWSE_MODES,
  useTodoBrowseMode
} from '@renderer/features/todo/browse-mode'

defineProps<{
  variant: 'business' | 'scifi'
}>()

const { mode, setMode } = useTodoBrowseMode()

const options = TODO_BROWSE_MODES.map((value) => ({ value, label: value.toUpperCase() }))
</script>

<template>
  <div
    class="mode-switch"
    :class="`is-${variant}`"
    role="group"
    aria-label="Tasks browse mode"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :class="{ 'is-active': mode === option.value }"
      :aria-pressed="mode === option.value"
      @click="setMode(option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.mode-switch {
  display: flex;
  flex: 0 0 auto;
  gap: 2px;
  align-items: center;
  height: 28px;
  padding: 2px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.mode-switch button {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  padding: 0 9px;
  border: 1px solid transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  transition:
    border-color 120ms var(--ease-out),
    color 120ms var(--ease-out),
    background-color 120ms var(--ease-out);
}

.mode-switch button:hover {
  color: var(--text-soft);
}

.mode-switch button.is-active {
  border-color: var(--line-strong);
  background: var(--surface-hover);
  color: var(--text);
}

.mode-switch.is-business {
  border-radius: var(--radius-chip, 2px);
}

.mode-switch.is-scifi {
  border-radius: 0;
}

.mode-switch.is-scifi button {
  height: 21px;
  font-size: 9px;
}

.mode-switch.is-scifi button.is-active {
  border-color: var(--accent);
  color: var(--accent);
}

@media (max-width: 1180px) {
  .mode-switch button {
    padding: 0 6px;
    font-size: 8px;
  }
}
</style>
