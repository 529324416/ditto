<script setup lang="ts">
import { computed } from 'vue'
import { appMeta, useAppearance } from '@renderer/stores/appearance'
import { openCommandPalette } from '@renderer/stores/ui'

const { state, isLight, activeTheme, toggleMode } = useAppearance()
const themeLabel = computed(() => `${state.themeId.toUpperCase()}.${isLight.value ? 'LIGHT' : 'DARK'}`)
const canToggle = computed(() => activeTheme.value.modes.length > 1)
const singleModeLabel = computed(() =>
  activeTheme.value.modes[0] === 'light' ? 'LIGHT ONLY' : 'DARK ONLY'
)

function toggleTheme(event: MouseEvent): void {
  if (!canToggle.value) return
  toggleMode({ x: event.clientX, y: event.clientY })
}
</script>

<template>
  <footer class="statusbar">
    <div class="statusbar__group">
      <span class="statusbar__dot" />
      <span>LOCAL INSTANCE</span>
      <span class="statusbar__divider">/</span>
      <span class="statusbar__dim">NO TELEMETRY</span>
    </div>

    <div class="statusbar__group statusbar__group--center">
      <button type="button" class="statusbar__action" @click="openCommandPalette">
        <span>CTRL K</span>
        <span class="statusbar__dim">COMMAND</span>
      </button>
      <span class="statusbar__divider">/</span>
      <button
        type="button"
        class="statusbar__action"
        :disabled="!canToggle"
        :class="{ 'is-disabled': !canToggle }"
        @click="toggleTheme"
      >
        <span>{{ canToggle ? 'CTRL SHIFT L' : singleModeLabel }}</span>
        <span class="statusbar__dim">{{ canToggle ? 'THEME' : 'MONO' }}</span>
      </button>
    </div>

    <div class="statusbar__group statusbar__group--right">
      <span class="statusbar__accent">{{ themeLabel }}</span>
      <span class="statusbar__divider">/</span>
      <span>V{{ appMeta.version }}</span>
      <span class="statusbar__divider">/</span>
      <span class="statusbar__dim">ELECTRON {{ appMeta.electron }}</span>
    </div>
  </footer>
</template>

<style scoped>
.statusbar {
  position: relative;
  z-index: 20;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  height: var(--status-height);
  padding: 0 13px;
  border-top: 1px solid var(--line);
  background: var(--bg);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  user-select: none;
}

.statusbar__group {
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
  white-space: nowrap;
}

.statusbar__group--center {
  justify-content: center;
}

.statusbar__group--right {
  justify-content: flex-end;
}

.statusbar__dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--success);
}

.statusbar__dim {
  color: var(--text-faint);
  opacity: 0.72;
}

.statusbar__divider {
  color: var(--line-strong);
}

.statusbar__accent {
  color: var(--accent);
}

.statusbar__action {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  transition: color 140ms var(--ease-out);
}

.statusbar__action:hover {
  color: var(--text);
}

.statusbar__action.is-disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.statusbar__action.is-disabled:hover {
  color: var(--text-muted);
}

@media (max-width: 1050px) {
  .statusbar {
    grid-template-columns: 1fr 1fr;
  }

  .statusbar__group--center {
    display: none;
  }
}

@media (max-width: 760px) {
  .statusbar__group--right .statusbar__dim,
  .statusbar__group--right .statusbar__divider:last-of-type {
    display: none;
  }
}
</style>
