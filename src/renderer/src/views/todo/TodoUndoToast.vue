<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { RotateCcw, X } from '@lucide/vue'
import { useTodoStore } from '@renderer/features/todo/store'

defineProps<{ variant: 'business' | 'scifi' }>()

const store = useTodoStore()
const lastUndo = store.lastUndo
const UNDO_WINDOW_MS = 9000

let timer: ReturnType<typeof setTimeout> | null = null

function clearTimer(): void {
  if (!timer) return
  clearTimeout(timer)
  timer = null
}

watch(
  lastUndo,
  (undo) => {
    clearTimer()
    if (!undo) return
    timer = setTimeout(() => {
      timer = null
      store.dismissUndo()
    }, UNDO_WINDOW_MS)
  },
  { immediate: true }
)

onBeforeUnmount(clearTimer)

function undo(): void {
  clearTimer()
  store.undoLastDelete()
}

function dismiss(): void {
  clearTimer()
  store.dismissUndo()
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="lastUndo"
      class="todo-undo-toast"
      :class="`is-${variant}`"
      role="status"
      aria-live="polite"
    >
      <span class="todo-undo-toast__mark"><RotateCcw :size="13" :stroke-width="1.6" /></span>
      <span class="todo-undo-toast__text">{{ lastUndo.message }}</span>
      <button type="button" class="todo-undo-toast__undo" @click="undo">UNDO</button>
      <button
        type="button"
        class="todo-undo-toast__close"
        aria-label="Dismiss undo"
        @click="dismiss"
      >
        <X :size="12" :stroke-width="1.6" />
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.todo-undo-toast {
  position: fixed;
  bottom: 22px;
  left: 50%;
  z-index: 110;
  display: flex;
  gap: 10px;
  align-items: center;
  max-width: min(560px, calc(100vw - 32px));
  padding: 10px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
  color: var(--text);
  transform: translateX(-50%);
}

.todo-undo-toast.is-scifi {
  border-radius: 0;
  clip-path: polygon(
    0 0,
    calc(100% - 10px) 0,
    100% 10px,
    100% 100%,
    10px 100%,
    0 calc(100% - 10px)
  );
}

.todo-undo-toast__mark {
  display: grid;
  flex: none;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  color: var(--accent);
  place-items: center;
}

.todo-undo-toast__text {
  min-width: 0;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-undo-toast__undo {
  flex: none;
  height: 24px;
  padding: 0 10px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.todo-undo-toast__undo:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.todo-undo-toast__close {
  display: grid;
  flex: none;
  width: 22px;
  height: 22px;
  color: var(--text-faint);
  place-items: center;
}

.todo-undo-toast__close:hover {
  color: var(--text);
}
</style>
