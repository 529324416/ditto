<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type CSSProperties } from 'vue'
import {
  ArrowUpRight,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw
} from '@lucide/vue'
import PanelShell from '@renderer/tools/panels/PanelShell.vue'
import NotesTree from '@renderer/views/notes/NotesTree.vue'
import NotesDocumentPane from '@renderer/views/notes/NotesDocumentPane.vue'
import {
  onAppearanceApplied,
  state as appearanceState
} from '@renderer/stores/appearance'
import { hydrateWorkspaceStore, useWorkspaceStore } from '@renderer/stores/workspace'
import { notesFontStack } from '@renderer/features/notes/editor-fonts'
import { textLightnessShift, themeTextLightness } from '@renderer/features/notes/editor-colors'
import {
  configureNotesPanelWindowScope,
  flushNotesStore,
  hydrateNotesStore,
  notesPanels,
  panelDocument,
  state as notesState
} from '@renderer/features/notes/store'

const props = defineProps<{ panelId: string }>()

const BROWSER_OPEN_KEY = 'ditto:notes:panel-browser-open'
const workspaceStore = useWorkspaceStore()
const browserOpen = ref(readBrowserOpen())
const paneRef = ref<{
  focusEditor?: (position?: 'end' | 'keep') => void
} | null>(null)

const activePanel = computed(() => notesPanels.value[0] ?? null)
const activeDocument = computed(() =>
  activePanel.value ? panelDocument(activePanel.value) : null
)
const activePath = computed(() => notesState.activePath)

function readBrowserOpen(): boolean {
  try {
    return localStorage.getItem(BROWSER_OPEN_KEY) !== '0'
  } catch {
    return true
  }
}

function toggleBrowser(): void {
  browserOpen.value = !browserOpen.value
  try {
    localStorage.setItem(BROWSER_OPEN_KEY, browserOpen.value ? '1' : '0')
  } catch {
    // Best-effort UI preference; the window still works without storage.
  }
}

const themeBaseLightness = ref(themeTextLightness(appearanceState.mode === 'light'))
function refreshThemeBaseLightness(): void {
  themeBaseLightness.value = themeTextLightness(appearanceState.mode === 'light')
}

let stopAppearanceApplied: (() => void) | null = null

const colorLightnessShift = computed(() => {
  void appearanceState.themeId
  void appearanceState.mode
  return textLightnessShift(
    notesState.editor.colorBrightness,
    appearanceState.mode === 'light',
    themeBaseLightness.value
  )
})

const editorStyle = computed<CSSProperties>(() => ({
  '--notes-editor-font': notesFontStack(
    notesState.editor.bodyFont,
    'var(--font-theme-body)',
    notesState.editor.bodyFontFallback
  ),
  '--notes-code-font': notesFontStack(
    notesState.editor.codeFont,
    'var(--font-theme-mono)',
    notesState.editor.codeFontFallback
  ),
  '--notes-editor-size': `${notesState.editor.fontSize}px`,
  '--notes-editor-line-height': String(notesState.editor.lineHeight),
  '--notes-text-brightness': `${notesState.editor.textBrightness}%`,
  '--notes-lightness-shift': String(colorLightnessShift.value)
}))

let disposeAction: (() => void) | null = null
let initialized = false
let syncing = false
let loadedWorkspaceId: string | null = null

/**
 * Runs the Notes store against the workspace that is open right now. The
 * detached window is hidden (not destroyed) on a workspace switch, so showing
 * it again must reinitialize against the new workspace before displaying docs.
 */
async function syncWorkspaceAndNotes(): Promise<void> {
  if (syncing) return
  syncing = true
  try {
    await hydrateWorkspaceStore()
    const workspaceId = workspaceStore.state.current?.id ?? null
    if (!initialized || workspaceId !== loadedWorkspaceId) {
      configureNotesPanelWindowScope()
      await hydrateNotesStore()
      loadedWorkspaceId = workspaceId
      initialized = true
    }
  } finally {
    syncing = false
  }
}

async function focusDocument(): Promise<void> {
  await nextTick()
  paneRef.value?.focusEditor?.('keep')
}

async function handlePanelAction(action: string): Promise<void> {
  if (action === 'flush') {
    await flushNotesStore()
    return
  }
  if (action === 'focus') {
    await syncWorkspaceAndNotes()
    await focusDocument()
  }
}

async function refresh(): Promise<void> {
  if (notesState.loading) return
  await hydrateNotesStore()
}

async function requestClose(): Promise<void> {
  await flushNotesStore()
  await window.ditto?.panels?.hide(props.panelId)
}

async function openInNotes(): Promise<void> {
  if (!activePath.value) return
  await flushNotesStore()
  await window.ditto?.notes?.openInMain(activePath.value)
  await window.ditto?.panels?.hide(props.panelId)
}

function onWindowFocus(): void {
  if (initialized) void syncWorkspaceAndNotes()
}

onMounted(() => {
  disposeAction =
    window.ditto?.panels?.onAction((message) => {
      if (message.panelId !== props.panelId) return
      void handlePanelAction(message.action)
    }) ?? null
  window.addEventListener('focus', onWindowFocus)
  refreshThemeBaseLightness()
  stopAppearanceApplied = onAppearanceApplied(refreshThemeBaseLightness)

  void (async () => {
    await syncWorkspaceAndNotes()
    await window.ditto?.panels?.ready(props.panelId)
    const pending = (await window.ditto?.panels?.takePending(props.panelId)) ?? []
    for (const action of pending) await handlePanelAction(action)
  })()
})

onBeforeUnmount(() => {
  disposeAction?.()
  disposeAction = null
  stopAppearanceApplied?.()
  stopAppearanceApplied = null
  window.removeEventListener('focus', onWindowFocus)
  void flushNotesStore()
})
</script>

<template>
  <PanelShell
    :panel-id="panelId"
    title="NOTES"
    :subtitle="activeDocument?.title ?? 'PANEL'"
    @close="requestClose"
  >
    <template #actions>
      <button
        type="button"
        class="panel-icon-button"
        :class="{ 'is-active': browserOpen }"
        :title="browserOpen ? 'Hide file browser' : 'Show file browser'"
        :aria-label="browserOpen ? 'Hide file browser' : 'Show file browser'"
        :aria-pressed="browserOpen"
        @click="toggleBrowser"
      >
        <PanelLeftClose v-if="browserOpen" :size="13" :stroke-width="1.7" />
        <PanelLeftOpen v-else :size="13" :stroke-width="1.7" />
      </button>
      <button
        type="button"
        class="panel-icon-button"
        title="Refresh file browser"
        aria-label="Refresh file browser"
        :disabled="notesState.loading"
        @click="refresh"
      >
        <RefreshCw :size="13" :stroke-width="1.7" />
      </button>
    </template>

    <div
      class="notes-view notes-browser"
      :class="{ 'is-wide': notesState.wideMode }"
      :style="editorStyle"
    >
      <aside v-if="browserOpen" class="notes-tree-pane notes-browser__tree">
        <header class="notes-tree-head">
          <span class="notes-tree-head__title">FILES</span>
          <div class="notes-tree-head__actions">
            <span class="notes-tree-head__count">{{ notesState.totalFiles }} NOTES</span>
          </div>
        </header>
        <NotesTree browse-only />
      </aside>
      <NotesDocumentPane
        ref="paneRef"
        :panel-id="activePanel?.id ?? ''"
        :external="true"
        :sidebar-open="false"
      />
    </div>

    <template #footer>
      <span class="notes-browser__state">ALWAYS ON TOP</span>
      <span class="notes-browser__spacer" />
      <button
        type="button"
        class="notes-browser__open"
        :disabled="!activePath"
        title="在主窗口 Notes 中打开"
        @click="openInNotes"
      >
        <ArrowUpRight :size="11" :stroke-width="1.8" />
        OPEN IN NOTES
      </button>
    </template>
  </PanelShell>
</template>

<style scoped>
.notes-browser {
  flex: 1 1 auto;
  flex-direction: row;
  gap: 10px;
  min-height: 0;
  padding: 10px;
}

.notes-browser__tree {
  flex: 0 1 clamp(190px, 26vw, 300px);
  width: auto;
  height: 100%;
  min-height: 0;
}

.notes-browser__spacer {
  flex: 1;
}

.notes-browser__open {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  letter-spacing: inherit;
  cursor: pointer;
}

.notes-browser__open:hover:not(:disabled) {
  color: var(--accent);
}

.notes-browser__open:disabled {
  cursor: default;
  opacity: 0.45;
}
</style>
