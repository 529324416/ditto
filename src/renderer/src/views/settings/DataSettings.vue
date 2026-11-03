<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Check, Database, Download, FolderOpen, RefreshCw, Upload, X } from '@lucide/vue'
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
import GitSyncPanel from '@renderer/components/GitSyncPanel.vue'
import CloudSyncPanel from '@renderer/components/CloudSyncPanel.vue'
import GitSyncModal from '@renderer/components/GitSyncModal.vue'

const { state, current, workspaces, workspaceLabel, clearWorkspaceMessage } = useWorkspaceStore()

const adoptOpen = ref(false)
const moduleBusy = ref(false)
const moduleError = ref<string | null>(null)
const moduleNotice = ref<string | null>(null)
const backups = ref<ModuleBackupEntry[]>([])
const backupBusy = ref(false)
const backupError = ref<string | null>(null)
const backupNotice = ref<string | null>(null)

const currentIsCloud = computed(() => current.value?.mode === 'cloud')
const localCount = computed(() => workspaces.value.filter((workspace) => workspace.mode === 'local').length)
const cloudCount = computed(() => workspaces.value.filter((workspace) => workspace.mode === 'cloud').length)
const workspaceCountLabel = computed(() => {
  const count = workspaces.value.length
  return `${count} ${count === 1 ? 'WORKSPACE' : 'WORKSPACES'}`
})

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

function modeLabel(workspace: WorkspaceSummary): string {
  return workspace.mode === 'cloud' ? 'CLOUD' : 'LOCAL'
}

function rowState(workspace: WorkspaceSummary): string {
  if (!workspace.available) return 'LOCATE'
  if (workspace.id === current.value?.id) return 'CURRENT'
  return 'OPEN'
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

async function openFolder(): Promise<void> {
  clearWorkspaceMessage()
  await openWorkspaceFolder()
}

async function runExport(): Promise<void> {
  await exportWorkspace()
}

async function runImport(): Promise<void> {
  await importWorkspace()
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
      moduleNotice.value = 'TODO module imported. Previous data was backed up.'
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
  <section class="settings-panel data-panel">
    <header class="settings-panel__head">
      <div>
        <span class="settings-panel__kicker">
          <Database :size="12" :stroke-width="1.6" />
          DATA / 02
        </span>
        <h2>数据与存储<span>DATA &amp; STORAGE</span></h2>
        <p>
          查看并切换所有 Workspace，为当前工作区选择本地或 Git 云端存储，处理备份、恢复与
          可携带数据。选中工作区即切换为当前工作区，所有数据操作作用于它。
        </p>
      </div>
      <span class="settings-panel__meta">
        {{ workspaceCountLabel }} · {{ localCount }} LOCAL · {{ cloudCount }} CLOUD
      </span>
    </header>

    <div class="settings-panel__body">
      <div class="data-layout">
        <aside class="data-workspaces">
          <header class="data-workspaces__head">
            <span>WORKSPACES</span>
            <span>{{ String(workspaces.length).padStart(2, '0') }}</span>
          </header>

          <div class="data-workspaces__list">
            <div
              v-for="workspace in workspaces"
              :key="workspace.id"
              class="data-workspace-wrap"
            >
              <button
                type="button"
                class="data-workspace"
                :class="{ 'is-active': workspace.id === current?.id, 'is-missing': !workspace.available }"
                :disabled="state.busy"
                :title="workspace.rootPath"
                @click="choose(workspace)"
              >
                <span class="data-workspace__mark">
                  <Check v-if="workspace.id === current?.id" :size="10" :stroke-width="2" />
                </span>
                <span class="data-workspace__copy">
                  <strong>{{ workspace.name }}</strong>
                  <small>{{ workspace.rootPath }}</small>
                </span>
                <span class="settings-badge" :class="{ 'is-accent': workspace.mode === 'cloud' }">
                  {{ modeLabel(workspace) }}
                </span>
                <span class="data-workspace__state">{{ rowState(workspace) }}</span>
              </button>
              <button
                v-if="workspace.id !== current?.id"
                type="button"
                class="data-workspace__forget"
                :disabled="state.busy"
                title="Remove from registry; folder files are kept"
                aria-label="Remove workspace from registry"
                @click.stop="forget(workspace.id)"
              >
                <X :size="11" :stroke-width="1.6" />
              </button>
            </div>
          </div>

          <div class="data-workspaces__actions">
            <button type="button" class="settings-button" :disabled="state.busy" @click="openFolder">
              <FolderOpen :size="12" :stroke-width="1.7" />
              OPEN / NEW FOLDER
            </button>
            <button
              type="button"
              class="settings-button"
              :disabled="state.busy"
              @click="adoptOpen = true"
            >
              <Upload :size="12" :stroke-width="1.7" />
              ADD CLOUD WORKSPACE
            </button>
          </div>

          <p v-if="state.error" class="settings-error">{{ state.error }}</p>
          <p v-else-if="state.notice" class="settings-note">{{ state.notice }}</p>
          <p v-else class="settings-note">
            空文件夹创建本地 Workspace；已有 workspace.json 的文件夹直接打开。
          </p>
        </aside>

        <main class="data-detail">
          <header class="data-detail__head">
            <div class="data-detail__copy">
              <span>ACTIVE WORKSPACE</span>
              <strong>{{ workspaceLabel }}</strong>
              <small :title="current?.rootPath">{{ current?.rootPath ?? 'NO WORKSPACE' }}</small>
            </div>
            <span class="settings-badge" :class="{ 'is-accent': currentIsCloud }">
              {{ currentIsCloud ? 'GIT CLOUD' : 'LOCAL' }}
            </span>
          </header>

          <GitSyncPanel />

          <CloudSyncPanel v-if="!currentIsCloud" />

          <section class="settings-section data-backups">
            <header class="settings-section__head">
              <div>
                <h3>Backups</h3>
                <small>当前 Workspace 的模块备份；恢复前会再次备份当前数据。</small>
              </div>
              <button
                type="button"
                class="settings-button"
                :disabled="backupBusy"
                title="Refresh backups"
                @click="refreshBackups"
              >
                <RefreshCw :size="11" :stroke-width="1.6" />
                REFRESH · {{ backups.length }}
              </button>
            </header>

            <div v-if="backups.length" class="data-backup-list">
              <div v-for="backup in backups" :key="backup.fileName" class="data-backup">
                <span class="data-backup__copy">
                  <strong>{{ backup.moduleId.toUpperCase() }} / V{{ backup.schemaVersion }}</strong>
                  <small>{{ formatBackupTime(backup.createdAt) }} · {{ formatSize(backup.size) }}</small>
                </span>
                <button
                  type="button"
                  class="settings-button"
                  :disabled="backupBusy || state.busy"
                  @click="restoreBackup(backup)"
                >
                  RESTORE
                </button>
              </div>
            </div>
            <p v-else class="settings-empty">No module backups yet.</p>

            <p v-if="backupError" class="settings-error">{{ backupError }}</p>
            <p v-else-if="backupNotice" class="settings-note">{{ backupNotice }}</p>
          </section>

          <section class="settings-section">
            <header class="settings-section__head">
              <div>
                <h3>Portable data</h3>
                <small>导出整份 Workspace 或单个模块；Workspace 包含原生 Notes 文件与图标元数据。</small>
              </div>
              <span class="settings-badge">.ditto / .ditto-module</span>
            </header>

            <div class="data-portable">
              <div class="settings-card data-portable__card">
                <strong>Workspace</strong>
                <small>导出当前 Workspace 的模块、Notes 文件与元数据，或在空文件夹中导入一份。</small>
                <div class="settings-actions">
                  <button type="button" class="settings-button" :disabled="state.busy" @click="runExport">
                    <Download :size="11" :stroke-width="1.6" />
                    EXPORT
                  </button>
                  <button type="button" class="settings-button" :disabled="state.busy" @click="runImport">
                    <Upload :size="11" :stroke-width="1.6" />
                    IMPORT
                  </button>
                </div>
              </div>

              <div class="settings-card data-portable__card">
                <strong>Tasks / TODO module</strong>
                <small>单独导出或导入 TODO 模块。导入会询问 Merge 或 Replace。</small>
                <div class="settings-actions">
                  <button
                    type="button"
                    class="settings-button"
                    :disabled="moduleBusy || state.busy"
                    @click="exportTodoModule"
                  >
                    <Download :size="11" :stroke-width="1.6" />
                    EXPORT MODULE
                  </button>
                  <button
                    type="button"
                    class="settings-button"
                    :disabled="moduleBusy || state.busy"
                    @click="importTodoModule"
                  >
                    <Upload :size="11" :stroke-width="1.6" />
                    IMPORT MODULE
                  </button>
                </div>
              </div>
            </div>

            <p v-if="moduleError" class="settings-error">{{ moduleError }}</p>
            <p v-else-if="moduleNotice" class="settings-note">{{ moduleNotice }}</p>
            <p v-else class="settings-note">
              Workspace 导出包含 modules 与 notes/（含 .ditto/notes.json 图标元数据），不包含本机 Git 绑定、token、Worker 配置或图标池。
            </p>
          </section>
        </main>
      </div>
    </div>

    <GitSyncModal v-if="adoptOpen" mode="adopt" @close="adoptOpen = false" />
  </section>
</template>

<style scoped>
.data-panel .settings-panel__body {
  padding-top: 16px;
}

.data-layout {
  display: grid;
  grid-template-columns: minmax(280px, 0.82fr) minmax(0, 1.7fr);
  gap: 18px;
  align-items: start;
}

.data-workspaces {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-control);
  background: var(--bg);
}

.data-workspaces__head {
  display: flex;
  justify-content: space-between;
  padding: 0 2px 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
}

.data-workspaces__list {
  display: flex;
  flex-direction: column;
  max-height: 420px;
  overflow-y: auto;
  border-top: 1px solid var(--line-soft);
}

.data-workspace-wrap {
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid var(--line-soft);
}

.data-workspace {
  display: flex;
  flex: 1;
  gap: 7px;
  align-items: center;
  min-width: 0;
  padding: 9px 4px;
  color: var(--text-muted);
  text-align: left;
}

.data-workspace:hover:not(:disabled) {
  color: var(--text);
}

.data-workspace.is-active {
  color: var(--text);
}

.data-workspace.is-missing {
  color: var(--text-faint);
}

.data-workspace__mark {
  display: grid;
  flex: 0 0 auto;
  width: 15px;
  height: 15px;
  border: 1px solid var(--line-strong);
  color: var(--accent);
  place-items: center;
}

.data-workspace.is-active .data-workspace__mark {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.data-workspace__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.data-workspace__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.data-workspace__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.data-workspace__state {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.data-workspace.is-active .data-workspace__state {
  color: var(--accent);
}

.data-workspace__forget {
  flex: 0 0 auto;
  width: 28px;
  border-left: 1px solid var(--line-soft);
  color: var(--text-faint);
}

.data-workspace__forget:hover:not(:disabled) {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 6%, transparent);
}

.data-workspaces__actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.data-workspaces__actions .settings-button {
  justify-content: flex-start;
}

.data-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.data-detail__head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12px 14px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-control);
  background: var(--bg);
}

.data-detail__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.data-detail__copy > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}

.data-detail__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-body);
  font-size: 18px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.data-detail__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.data-backups {
  padding-top: 18px;
  border-top: 1px solid var(--line-soft);
}

.data-backup-list {
  display: flex;
  flex-direction: column;
  max-height: 280px;
  overflow-y: auto;
  border-top: 1px solid var(--line-soft);
}

.data-backup {
  display: flex;
  gap: 12px;
  align-items: center;
  min-height: 44px;
  border-bottom: 1px solid var(--line-soft);
}

.data-backup__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.data-backup__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.data-backup__copy small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
}

.data-backup .settings-button {
  min-height: 30px;
  font-size: 9px;
}

.data-portable {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.data-portable__card {
  gap: 6px;
}

.data-portable__card .settings-actions {
  margin-top: 4px;
}

.data-portable__card .settings-button {
  min-height: 32px;
  font-size: 9px;
}

@media (max-width: 1180px) {
  .data-layout {
    grid-template-columns: 1fr;
  }

  .data-workspaces__list {
    max-height: 260px;
  }

  .data-portable {
    grid-template-columns: 1fr;
  }
}
</style>
