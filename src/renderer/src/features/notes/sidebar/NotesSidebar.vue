<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
import { ExternalLink, X } from '@lucide/vue'
import { PANEL_IDS } from '@shared/panels'
import NotesAiChatView from './NotesAiChatView.vue'
import { closeNotesSidebar, setNotesSidebarWidth, sidebarState } from './store'

function openFloatingPanel(): void {
  void window.ditto?.panels?.show(PANEL_IDS.aiChat)
}

let stopResize: (() => void) | null = null

function startResize(event: PointerEvent): void {
  event.preventDefault()
  const startX = event.clientX
  const startWidth = sidebarState.width
  const move = (next: PointerEvent): void => {
    setNotesSidebarWidth(startWidth - (next.clientX - startX))
  }
  const up = (): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    document.body.classList.remove('notes-resizing')
    stopResize = null
  }
  stopResize = up
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  document.body.classList.add('notes-resizing')
}

onBeforeUnmount(() => {
  stopResize?.()
})
</script>

<template>
  <aside class="notes-sidebar" :style="{ width: `${sidebarState.width}px` }">
    <header class="notes-sidebar__head">
      <span class="notes-sidebar__title">SIDE PANEL</span>
      <div class="notes-sidebar__actions">
        <button
          type="button"
          class="notes-icon-button"
          title="Open in floating panel"
          aria-label="Open in floating panel"
          @click="openFloatingPanel"
        >
          <ExternalLink :size="14" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          class="notes-icon-button"
          title="Close sidebar"
          aria-label="Close sidebar"
          @click="closeNotesSidebar"
        >
          <X :size="14" :stroke-width="1.7" />
        </button>
      </div>
    </header>
    <div class="notes-sidebar__body">
      <NotesAiChatView />
    </div>
    <div class="notes-sidebar__resizer" title="Resize sidebar" @pointerdown="startResize" />
  </aside>
</template>

<style scoped>
.notes-sidebar {
  position: relative;
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  max-width: calc(100% - 320px);
  border: 1px solid var(--line);
  border-left: 0;
  border-radius: 0 var(--radius-card) var(--radius-card) 0;
  background: var(--surface);
}

.notes-sidebar__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 36px;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--line);
}

.notes-sidebar__title {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.notes-sidebar__actions {
  display: flex;
  gap: 2px;
  align-items: center;
}

.notes-sidebar__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.notes-sidebar__resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -4px;
  z-index: 2;
  width: 7px;
  cursor: col-resize;
}

.notes-sidebar__resizer::after {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 1px;
  content: '';
  background: transparent;
  transition: background-color 140ms var(--ease-out);
}

.notes-sidebar__resizer:hover::after {
  background: var(--accent);
}

@media (max-width: 1080px) {
  .notes-sidebar {
    max-width: calc(100% - 280px);
  }
}
</style>
