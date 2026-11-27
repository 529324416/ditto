<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ChevronLeft, ChevronRight, Copy, Minus, Search, Square, X } from '@lucide/vue'
import ThemeSwitcher from './ThemeSwitcher.vue'
import WorkspaceSwitcher from './WorkspaceSwitcher.vue'
import { useClock } from '@renderer/composables/useClock'
import { useTodoStore } from '@renderer/features/todo/store'
import { useAppearance } from '@renderer/stores/appearance'
import { openCommandPalette } from '@renderer/stores/ui'
import {
  canGoBack,
  canGoForward,
  goBackNavigation,
  goForwardNavigation
} from '@renderer/stores/navigation'

const { clock } = useClock()
const { isLight, activeTheme } = useAppearance()
const { stats: todoStats } = useTodoStore()
const maximized = ref(false)

const modeLabel = computed(() => (isLight.value ? 'LIGHT' : 'DARK'))
const themeLabel = computed(() => activeTheme.value.label.toUpperCase())

let removeMaximizeListener: (() => void) | undefined

function minimize(): void {
  window.ditto?.window.minimize()
}

async function toggleMaximize(): Promise<void> {
  if (!window.ditto?.window) return
  maximized.value = await window.ditto.window.toggleMaximize()
}

function closeWindow(): void {
  window.ditto?.window.close()
}

onMounted(() => {
  if (!window.ditto?.window) return
  void window.ditto.window.isMaximized().then((value) => {
    maximized.value = value
  })
  removeMaximizeListener = window.ditto.window.onMaximizedChange((value) => {
    maximized.value = value
  })
})

onBeforeUnmount(() => {
  removeMaximizeListener?.()
})
</script>

<template>
  <header class="titlebar">
    <RouterLink class="brand" to="/" aria-label="Ditto dashboard">
      <span class="brand-mark" aria-hidden="true">
        <i v-for="dot in 9" :key="dot" :class="{ 'is-lit': dot === 3 || dot === 7 }" />
      </span>
      <span class="brand-word">DITTO</span>
      <span class="brand-meta">PERSONAL OS<br />SEED / 0.1</span>
    </RouterLink>

    <div class="ticker" aria-hidden="true">
      <span class="ticker__item ticker__status">
        <span class="status-dot" />
        <span class="ticker__key">LOCAL</span>
        <span class="ticker__value">ONLINE</span>
      </span>
      <span class="ticker__item">
        <span class="ticker__key">TIME</span>
        <span class="ticker__value">{{ clock.time }}</span>
      </span>
      <span class="ticker__item ticker__date">
        <span class="ticker__key">DATE</span>
        <span class="ticker__value">{{ clock.weekday }} {{ clock.date }}</span>
      </span>
      <span class="ticker__item ticker__focus">
        <span class="ticker__key">FOCUS</span>
        <span class="ticker__value">06.9 H</span>
      </span>
      <span class="ticker__item ticker__tasks">
        <span class="ticker__key">TASKS</span>
        <span class="ticker__value">{{ String(todoStats.open).padStart(2, '0') }} — {{ String(todoStats.total).padStart(2, '0') }}</span>
      </span>
      <span class="ticker__item ticker__theme">
        <span class="ticker__key">UI</span>
        <span class="ticker__value">{{ themeLabel }}.{{ modeLabel }}</span>
      </span>
    </div>

    <div class="titlebar-actions">
      <div class="history-controls">
        <button
          class="history-control"
          type="button"
          title="Back (Alt+Left)"
          aria-label="Back"
          :disabled="!canGoBack"
          @click="goBackNavigation"
        >
          <ChevronLeft :size="14" :stroke-width="1.7" />
        </button>
        <button
          class="history-control"
          type="button"
          title="Forward (Alt+Right)"
          aria-label="Forward"
          :disabled="!canGoForward"
          @click="goForwardNavigation"
        >
          <ChevronRight :size="14" :stroke-width="1.7" />
        </button>
      </div>

      <button class="command-trigger" type="button" @click="openCommandPalette">
        <Search :size="12" :stroke-width="1.7" />
        <span class="command-trigger__label">COMMAND</span>
        <kbd>CTRL K</kbd>
      </button>

      <ThemeSwitcher />

      <WorkspaceSwitcher />

      <div class="user">
        <span class="user__avatar">B</span>
        <span class="user__status" aria-hidden="true" />
        <span class="user__copy">
          <span class="user__name">BISCUIT</span>
          <span class="user__role">LOCAL USER</span>
        </span>
      </div>

      <div class="window-controls">
        <button class="window-control" type="button" title="Minimize" @click="minimize">
          <Minus :size="14" :stroke-width="1.5" />
        </button>
        <button
          class="window-control"
          type="button"
          :title="maximized ? 'Restore' : 'Maximize'"
          @click="toggleMaximize"
        >
          <Copy v-if="maximized" :size="11" :stroke-width="1.5" />
          <Square v-else :size="11" :stroke-width="1.5" />
        </button>
        <button
          class="window-control window-control--close"
          type="button"
          title="Close to tray"
          @click="closeWindow"
        >
          <X :size="14" :stroke-width="1.5" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  position: relative;
  z-index: 50;
  display: flex;
  align-items: center;
  height: var(--header-height);
  padding-left: 18px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
  -webkit-app-region: drag;
  user-select: none;
}

.titlebar a,
.titlebar button {
  -webkit-app-region: no-drag;
}

/* Scoped child components render their own buttons; those are not matched by
   the scoped `.titlebar button` selector above. Keep every interactive child
   out of the native window-drag region. */
.titlebar :deep(button),
.titlebar :deep(a),
.titlebar :deep(.theme-panel),
.titlebar :deep(.workspace-panel) {
  -webkit-app-region: no-drag;
}

.brand {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  height: 100%;
  padding-right: 18px;
}

.brand-mark {
  display: grid;
  grid-template-columns: repeat(3, 3px);
  gap: 2px;
  align-content: center;
  width: 13px;
}

.brand-mark i {
  width: 3px;
  height: 3px;
  background: var(--text-faint);
  opacity: 0.7;
}

.brand-mark i.is-lit {
  background: var(--accent);
  opacity: 1;
}

.brand-word {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.18em;
  line-height: 1;
}

.brand-meta {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  line-height: 1.45;
}

.ticker {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-width: 0;
  height: 100%;
}

.ticker__item {
  display: flex;
  gap: 8px;
  align-items: baseline;
  height: 22px;
  padding: 0 14px;
  border-left: 1px solid var(--line);
  white-space: nowrap;
}

.ticker__item:first-child {
  border-left: 0;
}

.ticker__key {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.ticker__value {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
}

.ticker__status {
  align-items: center;
}

.status-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--success) 12%, transparent);
}

.titlebar-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
  height: 100%;
}

.command-trigger {
  display: flex;
  gap: 7px;
  align-items: center;
  height: 30px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  color: var(--text-muted);
  transition:
    color 160ms var(--ease-out),
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}

.history-controls {
  display: flex;
  gap: 2px;
  align-items: center;
}

.history-control {
  display: grid;
  width: 26px;
  height: 26px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  color: var(--text-muted);
  place-items: center;
  transition:
    color 160ms var(--ease-out),
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}

.history-control:hover:not(:disabled) {
  border-color: var(--line);
  background: var(--surface);
  color: var(--text);
}

.history-control:disabled {
  opacity: 0.3;
  cursor: default;
}

.command-trigger:hover {
  border-color: var(--line);
  background: var(--surface);
  color: var(--text);
}

.command-trigger__label {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.command-trigger kbd {
  padding: 2px 4px;
  border: 1px solid var(--line);
  border-radius: 1px;
  background: var(--surface-sunken);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  line-height: 1;
}

.user {
  position: relative;
  display: flex;
  gap: 8px;
  align-items: center;
  padding-left: 2px;
}

.user__avatar {
  display: grid;
  width: 25px;
  height: 25px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface-raised);
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 10px;
  place-items: center;
}

.user__status {
  position: absolute;
  top: 1px;
  left: 20px;
  width: 5px;
  height: 5px;
  border: 1px solid var(--bg);
  border-radius: 50%;
  background: var(--success);
}

.user__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.1;
}

.user__name {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.09em;
}

.user__role {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.window-controls {
  display: flex;
  align-self: stretch;
  margin-left: 4px;
  border-left: 1px solid var(--line);
}

.window-control {
  display: grid;
  width: 43px;
  height: 100%;
  color: var(--text-muted);
  place-items: center;
  transition:
    background-color 120ms linear,
    color 120ms linear;
}

.window-control:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.window-control--close:hover {
  background: var(--danger);
  color: #fff;
}

@media (max-width: 1500px) {
  .ticker__theme,
  .ticker__tasks,
  .user__copy {
    display: none;
  }
}

@media (max-width: 1320px) {
  .ticker__theme,
  .ticker__tasks {
    display: none;
  }

  .user__copy {
    display: none;
  }
}

@media (max-width: 1160px) {
  .ticker__focus,
  .command-trigger__label,
  .command-trigger kbd {
    display: none;
  }

  .brand-meta {
    display: none;
  }

  .command-trigger {
    width: 30px;
    justify-content: center;
    border-color: var(--line);
    padding: 0;
  }

  .ticker__item {
    padding: 0 11px;
  }
}

@media (max-width: 980px) {
  .ticker {
    justify-content: flex-end;
  }

  .ticker__item:not(.ticker__status):not(:nth-child(2)) {
    display: none;
  }
}
</style>

