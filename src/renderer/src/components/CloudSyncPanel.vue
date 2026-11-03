<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { Cloud, RefreshCw, Unlink, Upload, Download } from '@lucide/vue'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import {
  linkCloudFolder,
  pullCloud,
  pushCloud,
  refreshCloudStatus,
  unlinkCloudFolder,
  useCloudSyncStore
} from '@renderer/stores/cloudSync'

const { current } = useWorkspaceStore()
const { state } = useCloudSyncStore()

const status = computed(() => state.status)
const statusLabel = computed(() => {
  if (!status.value) return 'UNKNOWN'
  switch (status.value.state) {
    case 'not-linked':
      return 'NOT LINKED'
    case 'local-only':
      return 'LOCAL ONLY'
    case 'clean':
      return 'CLEAN'
    case 'local-ahead':
      return 'LOCAL AHEAD'
    case 'remote-ahead':
      return 'CLOUD AHEAD'
    case 'conflict':
      return 'CONFLICT'
    default:
      return 'ERROR'
  }
})
const canPull = computed(() => Boolean(status.value?.linked && status.value?.remoteUpdatedAt))

function refresh(): void {
  void refreshCloudStatus()
}

onMounted(refresh)
watch(() => current.value?.id, refresh)
</script>

<template>
  <section class="cloud-sync">
    <header class="cloud-sync__head">
      <span class="cloud-sync__title">
        <Cloud :size="13" :stroke-width="1.5" />
        CLOUD SYNC
      </span>
      <button type="button" title="Refresh cloud status" aria-label="Refresh cloud status" @click="refresh">
        <RefreshCw :size="10" :stroke-width="1.6" />
      </button>
    </header>

    <div class="cloud-sync__status">
      <span>FOLDER ADAPTER / {{ statusLabel }}</span>
      <strong>{{ status?.folderPath ?? 'NO FOLDER LINKED' }}</strong>
      <small v-if="status?.lastSyncedAt">
        LAST SYNC {{ new Date(status.lastSyncedAt).toLocaleString() }}
      </small>
      <small v-else>Manual push / pull. OneDrive or Dropbox folders work too.</small>
    </div>

    <div class="cloud-sync__actions">
      <button type="button" :disabled="state.busy" @click="linkCloudFolder">
        {{ status?.linked ? 'CHANGE FOLDER' : 'LINK FOLDER' }}
      </button>
      <button type="button" :disabled="state.busy || !status?.linked" @click="unlinkCloudFolder">
        <Unlink :size="10" :stroke-width="1.6" />
        UNLINK
      </button>
      <button type="button" :disabled="state.busy || !status?.linked" @click="pushCloud">
        <Upload :size="10" :stroke-width="1.6" />
        PUSH
      </button>
      <button type="button" :disabled="state.busy || !canPull" @click="pullCloud">
        <Download :size="10" :stroke-width="1.6" />
        PULL
      </button>
    </div>

    <p v-if="state.error" class="cloud-sync__message is-error">{{ state.error }}</p>
    <p v-else-if="state.notice" class="cloud-sync__message">{{ state.notice }}</p>
    <p v-else class="cloud-sync__message">
      Push writes a single .ditto snapshot; pull backs up local modules and Notes first.
    </p>
  </section>
</template>

<style scoped>
.cloud-sync {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  background: var(--surface);
}

.cloud-sync__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 46px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
}

.cloud-sync__title {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.cloud-sync__title svg {
  color: var(--accent);
}

.cloud-sync__head button {
  color: var(--text-faint);
}

.cloud-sync__head button:hover {
  color: var(--text);
}

.cloud-sync__status {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line-soft);
}

.cloud-sync__status > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.04em;
}

.cloud-sync__status strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cloud-sync__status small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.5;
}

.cloud-sync__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 10px 14px 0;
}

.cloud-sync__actions button {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.03em;
}

.cloud-sync__actions button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.cloud-sync__message {
  margin: 0;
  padding: 10px 14px 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.55;
}

.cloud-sync__message.is-error {
  color: var(--danger);
}

.cloud-sync :disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
</style>
