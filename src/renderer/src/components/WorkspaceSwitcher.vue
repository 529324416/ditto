<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronDown, Database, Download, FolderOpen, Upload, X } from '@lucide/vue'
import {
  exportWorkspace,
  forgetWorkspace,
  importWorkspace,
  locateWorkspace,
  openWorkspaceFolder,
  switchWorkspace,
  useWorkspaceStore
} from '@renderer/stores/workspace'
import type { WorkspaceSummary } from '@shared/workspace'

const {
  state,
  current,
  workspaces,
  workspaceLabel,
  clearWorkspaceMessage
} = useWorkspaceStore()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

const busy = computed(() => state.busy || state.loading)

function toggle(): void {
  open.value = !open.value
  if (open.value) clearWorkspaceMessage()
}

function close(): void {
  open.value = false
}

async function choose(workspace: WorkspaceSummary): Promise<void> {
  if (workspace.available && workspace.id === current.value?.id) {
    close()
    return
  }
  const ok = workspace.available
    ? await switchWorkspace(workspace.id)
    : await locateWorkspace(workspace.id)
  if (ok) close()
}

async function forget(id: string): Promise<void> {
  await forgetWorkspace(id)
}

async function openFolder(): Promise<void> {
  const ok = await openWorkspaceFolder()
  if (ok) close()
}

async function runExport(): Promise<void> {
  await exportWorkspace()
}

async function runImport(): Promise<void> {
  const ok = await importWorkspace()
  if (ok) open.value = false
}

function onDocumentClick(event: MouseEvent): void {
  if (!open.value) return
  const rootElement = root.value
  if (!rootElement) return
  const target = event.target as Node | null
  if (target && rootElement.contains(target)) return
  if (event.composedPath().includes(rootElement)) return
  open.value = false
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (open.value && event.key === 'Escape') close()
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <div ref="root" class="workspace-shell">
    <button
      type="button"
      class="workspace-trigger"
      :class="{ 'is-open': open }"
      :title="`Workspace: ${workspaceLabel}`"
      :aria-label="`Workspace: ${workspaceLabel}`"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click.stop="toggle"
    >
      <Database :size="12" :stroke-width="1.6" />
      <span class="workspace-trigger__copy">
        <span class="workspace-trigger__key">
          WORKSPACE<span v-if="current?.mode === 'cloud'" class="workspace-trigger__cloud">
            / CLOUD</span
          >
        </span>
        <strong>{{ workspaceLabel }}</strong>
      </span>
      <ChevronDown :size="11" :stroke-width="1.6" class="workspace-trigger__chevron" />
    </button>

    <section v-if="open" class="workspace-panel" role="dialog" aria-label="Workspace data">
      <header class="workspace-panel__head">
        <div>
          <span>DATA LAYER / WORKSPACE</span>
          <strong>LOCAL + GIT CLOUD</strong>
        </div>
        <span>{{ String(workspaces.length).padStart(2, '0') }}</span>
      </header>

      <div class="workspace-list">
        <div v-for="workspace in workspaces" :key="workspace.id" class="workspace-row-wrap">
          <button
            type="button"
            class="workspace-row"
            :class="{ 'is-active': workspace.id === current?.id, 'is-missing': !workspace.available }"
            :disabled="busy"
            @click="choose(workspace)"
          >
            <span class="workspace-row__mark">
              <Check v-if="workspace.id === current?.id" :size="11" :stroke-width="2" />
            </span>
            <span class="workspace-row__copy">
              <strong>{{ workspace.name }}</strong>
              <small :title="workspace.rootPath">{{ workspace.rootPath }}</small>
            </span>
            <span v-if="workspace.mode === 'cloud'" class="workspace-row__mode">CLOUD</span>
            <span class="workspace-row__state">
              {{
                !workspace.available
                  ? 'LOCATE'
                  : workspace.id === current?.id
                    ? 'CURRENT'
                    : 'SWITCH'
              }}
            </span>
          </button>
          <button
            v-if="workspace.id !== current?.id"
            type="button"
            class="workspace-forget"
            :disabled="busy"
            title="Remove from registry; folder files are kept"
            aria-label="Remove workspace from registry"
            @click.stop="forget(workspace.id)"
          >
            <X :size="11" :stroke-width="1.6" />
          </button>
        </div>
      </div>

      <button type="button" class="workspace-new" :disabled="busy" @click="openFolder">
        <FolderOpen :size="12" :stroke-width="1.7" />
        OPEN / NEW FOLDER
      </button>

      <div class="workspace-actions">
        <button type="button" :disabled="busy" @click="runExport">
          <Download :size="12" :stroke-width="1.6" />
          EXPORT
        </button>
        <button type="button" :disabled="busy" @click="runImport">
          <Upload :size="12" :stroke-width="1.6" />
          IMPORT
        </button>
      </div>

      <p v-if="state.error" class="workspace-message is-error">{{ state.error }}</p>
      <p v-else-if="state.notice" class="workspace-message">{{ state.notice }}</p>
      <p v-else class="workspace-note">
        Folders are user-owned. Empty folder creates a workspace; a valid workspace folder opens it.
      </p>
    </section>
  </div>
</template>

<style scoped>
.workspace-shell {
  position: relative;
  -webkit-app-region: no-drag;
}

.workspace-trigger {
  display: flex;
  gap: 7px;
  align-items: center;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  background: transparent;
  transition:
    border-color 140ms var(--ease-out),
    color 140ms var(--ease-out);
}

.workspace-trigger:hover,
.workspace-trigger.is-open {
  border-color: var(--line-strong);
  color: var(--text);
}

.workspace-trigger > svg:first-child {
  color: var(--accent);
}

.workspace-trigger__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  text-align: left;
}

.workspace-trigger__key {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.workspace-trigger__cloud {
  color: var(--accent);
}

.workspace-trigger__copy strong {
  overflow: hidden;
  max-width: 120px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 400;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-trigger__chevron {
  color: var(--text-faint);
}

.workspace-panel {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 120;
  width: 352px;
  padding: 0;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: 0 18px 44px rgb(0 0 0 / 24%);
}

.workspace-panel__head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 11px 12px;
  border-bottom: 1px solid var(--line);
}

.workspace-panel__head > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.workspace-panel__head span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.workspace-panel__head strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 400;
  letter-spacing: 0.05em;
}

.workspace-list {
  display: flex;
  flex-direction: column;
  max-height: 236px;
  overflow: auto;
}

.workspace-row-wrap {
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid var(--line-soft);
}

.workspace-row {
  display: flex;
  flex: 1;
  gap: 9px;
  align-items: center;
  min-width: 0;
  padding: 9px 11px;
  text-align: left;
}

.workspace-row:hover:not(:disabled) {
  background: var(--surface-hover);
}

.workspace-row.is-active {
  background: color-mix(in srgb, var(--accent) 7%, transparent);
}

.workspace-forget {
  flex: 0 0 auto;
  width: 26px;
  border-left: 1px solid var(--line-soft);
  color: var(--text-faint);
}

.workspace-forget:hover:not(:disabled) {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 6%, transparent);
}

.workspace-row__mark {
  display: grid;
  width: 16px;
  height: 16px;
  border: 1px solid var(--line-strong);
  color: var(--accent);
  place-items: center;
}

.workspace-row.is-active .workspace-row__mark {
  border-color: var(--accent);
}

.workspace-row__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.workspace-row__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 11px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-row__copy small {
  display: block;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-row__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.workspace-row__mode {
  flex: 0 0 auto;
  padding: 1px 3px;
  border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.workspace-row.is-active .workspace-row__state {
  color: var(--accent);
}

.workspace-row.is-missing .workspace-row__copy strong {
  color: var(--text-muted);
}

.workspace-row.is-missing .workspace-row__state {
  color: var(--danger);
}

.workspace-create {
  display: flex;
  gap: 6px;
  padding: 9px 11px;
  border-bottom: 1px solid var(--line-soft);
}

.workspace-create input {
  min-width: 0;
  flex: 1;
  height: 28px;
  padding: 0 7px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 11px;
  outline: none;
}

.workspace-create input:focus {
  border-color: var(--accent);
}

.workspace-create button,
.workspace-new,
.workspace-actions button {
  display: flex;
  gap: 5px;
  align-items: center;
  justify-content: center;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.workspace-create button:hover,
.workspace-new:hover,
.workspace-actions button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.workspace-new {
  width: calc(100% - 22px);
  margin: 9px 11px;
}

.workspace-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 0 11px 10px;
}

.workspace-actions button {
  height: 31px;
}

.workspace-message,
.workspace-note {
  margin: 0;
  padding: 0 11px 11px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  line-height: 1.5;
  letter-spacing: 0.03em;
}

.workspace-message.is-error {
  color: var(--danger);
}

.workspace-panel :disabled {
  opacity: 0.45;
  cursor: wait;
}

@media (max-width: 1360px) {
  .workspace-trigger__copy {
    display: none;
  }

  .workspace-trigger {
    width: 30px;
    justify-content: center;
    padding: 0;
  }

  .workspace-trigger__chevron {
    display: none;
  }
}
</style>
