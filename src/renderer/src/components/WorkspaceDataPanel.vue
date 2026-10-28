<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import {
  Check,
  Database,
  Download,
  FolderOpen,
  RefreshCw,
  Upload,
  X
} from '@lucide/vue'
import type { ModuleBackupEntry, WorkspaceSummary } from '@shared/workspace'
import {
  exportWorkspace,
  forgetWorkspace,
  importWorkspace,
  locateWorkspace,
  openWorkspaceFolder,
  switchWorkspace,
  useWorkspaceStore
} from '@renderer/stores/workspace'
import {
  exportModuleData,
  importModuleData,
  listModuleBackups,
  moduleDataErrorMessage,
  restoreModuleBackup
} from '@renderer/stores/moduleData'

const { state, current, workspaces, workspaceLabel, clearWorkspaceMessage } = useWorkspaceStore()
const moduleBusy = ref(false)
const moduleError = ref<string | null>(null)
const moduleNotice = ref<string | null>(null)
const backups = ref<ModuleBackupEntry[]>([])
const backupBusy = ref(false)
const backupError = ref<string | null>(null)
const backupNotice = ref<string | null>(null)

async function refreshBackups(): Promise<void> {
  backupError.value = null
  try {
    backups.value = await listModuleBackups()
  } catch (error) {
    backupError.value = moduleDataErrorMessage(error)
  }
}

function formatBackupTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  return `${Math.max(1, Math.round(size / 1024))} KB`
}

async function choose(workspace: WorkspaceSummary): Promise<void> {
  if (workspace.available && workspace.id === current.value?.id) return
  if (!workspace.available) {
    await locateWorkspace(workspace.id)
    return
  }
  await switchWorkspace(workspace.id)
}

async function forget(id: string): Promise<void> {
  await forgetWorkspace(id)
}

async function runExport(): Promise<void> {
  await exportWorkspace()
}

async function runImport(): Promise<void> {
  await importWorkspace()
}

async function openFolder(): Promise<void> {
  clearWorkspaceMessage()
  await openWorkspaceFolder()
}

async function exportTodoModule(): Promise<void> {
  moduleBusy.value = true
  moduleError.value = null
  moduleNotice.value = null
  try {
    if (await exportModuleData('todos')) moduleNotice.value = 'TODO module exported.'
  } catch (error) {
    moduleError.value = moduleDataErrorMessage(error)
  } finally {
    moduleBusy.value = false
  }
}

async function importTodoModule(): Promise<void> {
  moduleBusy.value = true
  moduleError.value = null
  moduleNotice.value = null
  try {
    if (await importModuleData('todos')) {
      moduleNotice.value = 'TODO module imported. Previous data backed up.'
      await refreshBackups()
    }
  } catch (error) {
    moduleError.value = moduleDataErrorMessage(error)
  } finally {
    moduleBusy.value = false
  }
}

async function restoreBackup(entry: ModuleBackupEntry): Promise<void> {
  backupBusy.value = true
  backupError.value = null
  backupNotice.value = null
  try {
    if (await restoreModuleBackup(entry.fileName)) {
      backupNotice.value = 'Backup restored. Current data was backed up first.'
      await refreshBackups()
    }
  } catch (error) {
    backupError.value = moduleDataErrorMessage(error)
  } finally {
    backupBusy.value = false
  }
}

onMounted(() => {
  void refreshBackups()
})

watch(
  () => current.value?.id,
  () => {
    void refreshBackups()
  }
)
</script>

<template>
  <section class="workspace-data">
    <header class="workspace-data__head">
      <span class="workspace-data__title">
        <Database :size="13" :stroke-width="1.5" />
        WORKSPACE / DATA
      </span>
      <span>{{ String(workspaces.length).padStart(2, '0') }}</span>
    </header>

    <div class="workspace-data__current">
      <span>CURRENT</span>
      <strong>{{ workspaceLabel }}</strong>
      <small :title="current?.rootPath">{{ current?.rootPath ?? 'LOCAL FOLDER' }}</small>
    </div>

    <div class="workspace-data__list">
      <div v-for="workspace in workspaces" :key="workspace.id" class="workspace-data__row-wrap">
        <button
          type="button"
          class="workspace-data__row"
          :class="{ 'is-active': workspace.id === current?.id, 'is-missing': !workspace.available }"
          :disabled="state.busy"
          :title="workspace.rootPath"
          @click="choose(workspace)"
        >
          <span class="workspace-data__mark">
            <Check v-if="workspace.id === current?.id" :size="9" :stroke-width="2" />
          </span>
          <span>{{ workspace.name }}</span>
          <small>{{ workspace.available ? workspace.id.slice(0, 6).toUpperCase() : 'LOCATE' }}</small>
        </button>
        <button
          v-if="workspace.id !== current?.id"
          type="button"
          class="workspace-data__forget"
          :disabled="state.busy"
          title="Remove from registry; folder files are kept"
          aria-label="Remove workspace from registry"
          @click.stop="forget(workspace.id)"
        >
          <X :size="10" :stroke-width="1.6" />
        </button>
      </div>
    </div>

    <button
      type="button"
      class="workspace-data__new"
      :disabled="state.busy"
      @click="openFolder"
    >
      <FolderOpen :size="11" :stroke-width="1.7" />
      OPEN / NEW FOLDER
    </button>

    <div class="workspace-data__actions">
      <button type="button" :disabled="state.busy" @click="runExport">
        <Download :size="11" :stroke-width="1.6" />
        EXPORT
      </button>
      <button type="button" :disabled="state.busy" @click="runImport">
        <Upload :size="11" :stroke-width="1.6" />
        IMPORT
      </button>
    </div>

    <div class="workspace-data__modules">
      <div class="workspace-data__modules-head">
        <span>MODULE DATA</span>
        <span>01</span>
      </div>
      <div class="workspace-data__module-row">
        <span>
          <strong>TASKS / TODO</strong>
          <small>Export or replace this module only.</small>
        </span>
        <div>
          <button
            type="button"
            :disabled="moduleBusy || state.busy"
            title="Export TODO module data"
            @click="exportTodoModule"
          >
            EXPORT
          </button>
          <button
            type="button"
            :disabled="moduleBusy || state.busy"
            title="Import module data with merge or replace; previous data is backed up"
            @click="importTodoModule"
          >
            IMPORT
          </button>
        </div>
      </div>
      <p v-if="moduleError" class="workspace-data__message is-error">{{ moduleError }}</p>
      <p v-else-if="moduleNotice" class="workspace-data__message">{{ moduleNotice }}</p>
      <p v-else class="workspace-data__note">
        Module import asks Merge or Replace; both back up the previous file first.
      </p>
    </div>

    <div class="workspace-data__backups">
      <div class="workspace-data__backups-head">
        <span>BACKUPS</span>
        <span class="workspace-data__backups-tools">
          {{ String(backups.length).padStart(2, '0') }}
          <button
            type="button"
            :disabled="backupBusy"
            title="Refresh backups"
            aria-label="Refresh backups"
            @click="refreshBackups"
          >
            <RefreshCw :size="10" :stroke-width="1.6" />
          </button>
        </span>
      </div>
      <div v-if="backups.length" class="workspace-data__backup-list">
        <div v-for="backup in backups" :key="backup.fileName" class="workspace-data__backup-row">
          <span>
            <strong>{{ backup.moduleId }} / V{{ backup.schemaVersion }}</strong>
            <small>{{ formatBackupTime(backup.createdAt) }} · {{ formatSize(backup.size) }}</small>
          </span>
          <button
            type="button"
            :disabled="backupBusy || state.busy"
            title="Restore this backup; current data is backed up first"
            @click="restoreBackup(backup)"
          >
            RESTORE
          </button>
        </div>
      </div>
      <p v-else class="workspace-data__note">No module backups yet.</p>
      <p v-if="backupError" class="workspace-data__message is-error">{{ backupError }}</p>
      <p v-else-if="backupNotice" class="workspace-data__message">{{ backupNotice }}</p>
    </div>

    <p v-if="state.error" class="workspace-data__message is-error">{{ state.error }}</p>
    <p v-else-if="state.notice" class="workspace-data__message">{{ state.notice }}</p>
    <p v-else class="workspace-data__note">
      Empty folders create workspaces; valid workspace folders open directly. Export writes one .ditto file.
    </p>
  </section>
</template>

<style scoped>
.workspace-data {
  display: flex;
  flex-direction: column;
  gap: 0;
  border: 1px solid var(--line);
  background: var(--surface);
}

.workspace-data__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.workspace-data__title {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--text-soft);
}

.workspace-data__title svg {
  color: var(--accent);
}

.workspace-data__current {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.workspace-data__current > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.workspace-data__current strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.workspace-data__current small {
  display: block;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-data__list {
  display: flex;
  flex-direction: column;
  max-height: 150px;
  overflow: auto;
}

.workspace-data__row-wrap {
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid var(--line-soft);
}

.workspace-data__row {
  display: flex;
  flex: 1;
  gap: 7px;
  align-items: center;
  min-width: 0;
  min-height: 30px;
  padding: 4px 12px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  text-align: left;
}

.workspace-data__row:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}

.workspace-data__row.is-active {
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.workspace-data__row.is-missing {
  color: var(--text-faint);
}

.workspace-data__row.is-missing small {
  color: var(--danger);
}

.workspace-data__forget {
  flex: 0 0 auto;
  width: 23px;
  border-left: 1px solid var(--line-soft);
  color: var(--text-faint);
}

.workspace-data__forget:hover:not(:disabled) {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 6%, transparent);
}

.workspace-data__mark {
  display: grid;
  width: 13px;
  height: 13px;
  border: 1px solid var(--line-strong);
  color: var(--accent);
  place-items: center;
}

.workspace-data__row.is-active .workspace-data__mark {
  border-color: var(--accent);
}

.workspace-data__row > span:nth-child(2) {
  overflow: hidden;
  flex: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-data__row small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.workspace-data__create {
  display: flex;
  gap: 5px;
  padding: 8px 12px;
  border-top: 1px solid var(--line-soft);
}

.workspace-data__create input {
  flex: 1;
  min-width: 0;
  height: 27px;
  padding: 0 6px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 10px;
  outline: none;
}

.workspace-data__create input:focus {
  border-color: var(--accent);
}

.workspace-data__create button,
.workspace-data__new,
.workspace-data__actions button {
  display: flex;
  gap: 5px;
  align-items: center;
  justify-content: center;
  min-height: 27px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.workspace-data__new {
  width: calc(100% - 24px);
  margin: 8px 12px 0;
}

.workspace-data__create button:hover,
.workspace-data__new:hover,
.workspace-data__actions button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.workspace-data__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  padding: 8px 12px 0;
}

.workspace-data__actions button {
  min-height: 29px;
}

.workspace-data__modules {
  padding: 8px 12px 0;
  border-top: 1px solid var(--line);
}

.workspace-data__modules-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.workspace-data__module-row {
  display: flex;
  gap: 8px;
  align-items: center;
  padding-bottom: 7px;
}

.workspace-data__module-row > span {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.workspace-data__module-row strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  font-weight: 400;
  letter-spacing: 0.03em;
}

.workspace-data__module-row small {
  color: var(--text-faint);
  font-size: 8px;
  line-height: 1.35;
}

.workspace-data__module-row > div {
  display: flex;
  gap: 4px;
  flex: 0 0 auto;
}

.workspace-data__module-row button {
  height: 26px;
  padding: 0 6px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.03em;
}

.workspace-data__module-row button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.workspace-data__backups {
  padding: 8px 12px 0;
  border-top: 1px solid var(--line);
}

.workspace-data__backups-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.workspace-data__backups-tools {
  display: flex;
  gap: 6px;
  align-items: center;
}

.workspace-data__backups-tools button {
  display: grid;
  width: 20px;
  height: 20px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  place-items: center;
}

.workspace-data__backups-tools button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.workspace-data__backup-list {
  display: flex;
  flex-direction: column;
  max-height: 168px;
  overflow: auto;
  border-top: 1px solid var(--line-soft);
}

.workspace-data__backup-row {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}

.workspace-data__backup-row > span {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.workspace-data__backup-row strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  font-weight: 400;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workspace-data__backup-row small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.02em;
}

.workspace-data__backup-row button {
  flex: 0 0 auto;
  height: 25px;
  padding: 0 6px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.02em;
}

.workspace-data__backup-row button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.workspace-data__message,
.workspace-data__note {
  margin: 0;
  padding: 9px 12px 10px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  line-height: 1.5;
  letter-spacing: 0.02em;
}

.workspace-data__message.is-error {
  color: var(--danger);
}

.workspace-data :disabled {
  opacity: 0.45;
  cursor: wait;
}

/* Readability pass for the Settings side column. */
.workspace-data__head {
  min-height: 40px;
  font-size: 8px;
}

.workspace-data__current > span {
  font-size: 7px;
}

.workspace-data__current strong {
  font-size: 17px;
}

.workspace-data__current small {
  font-size: 7px;
}

.workspace-data__row {
  min-height: 32px;
  font-size: 11px;
}

.workspace-data__row small {
  font-size: 7px;
}

.workspace-data__new,
.workspace-data__actions button {
  min-height: 32px;
  font-size: 7px;
}

.workspace-data__modules-head {
  font-size: 7px;
}

.workspace-data__module-row strong {
  font-size: 8px;
}

.workspace-data__module-row small {
  font-size: 9px;
}

.workspace-data__module-row button {
  height: 28px;
  font-size: 6px;
}

.workspace-data__message,
.workspace-data__note {
  font-size: 7px;
}

.workspace-data__backups-head {
  font-size: 8px;
}

.workspace-data__backup-row strong {
  font-size: 8px;
}

.workspace-data__backup-row small {
  font-size: 7px;
}

.workspace-data__backup-row button {
  height: 27px;
  font-size: 6px;
}
</style>
