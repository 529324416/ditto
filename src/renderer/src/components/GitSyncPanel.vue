<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  Cloud,
  KeyRound,
  Link2,
  Play,
  RefreshCw,
  Unlink,
  Upload
} from '@lucide/vue'
import { gitAuthOption, gitAuthOptionLabel } from '@shared/git-providers'
import { parseGitProxy } from '@shared/git-proxy'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import {
  clearGitSyncMessage,
  disconnectGitCloud,
  getGitProxy,
  refreshGitStatus,
  setGitProxy,
  syncGitNow,
  updateGitSyncConfig,
  useGitSyncStore,
  type GitSyncModalMode
} from '@renderer/stores/gitSync'
import GitSyncModal from './GitSyncModal.vue'

const { current } = useWorkspaceStore()
const state = useGitSyncStore()

const status = computed(() => state.status)
const mode = computed(() => status.value?.mode ?? current.value?.mode ?? 'local')
const isCloud = computed(() => mode.value === 'cloud')
const modalMode = ref<GitSyncModalMode | null>(null)
const proxyInput = ref('')
const proxyConfigured = ref(false)
const proxyOpen = ref(false)
const proxyBusy = ref(false)
const proxyMessage = ref('')
const authOption = computed(() =>
  status.value
    ? gitAuthOption(status.value.providerId ?? '', status.value.authOptionId ?? '')
    : null
)
const authLabel = computed(() => gitAuthOptionLabel(authOption.value))
const authReady = computed(() =>
  status.value?.authStrategyId === 'ssh-key'
    ? Boolean(status.value.hasSshKey)
    : Boolean(status.value?.hasToken)
)

const phaseLabel = computed(() => {
  if (!status.value) return 'LOADING'
  if (!isCloud.value) return 'LOCAL'
  switch (status.value.phase) {
    case 'checking':
      return 'CHECKING'
    case 'syncing':
      return 'SYNCING'
    case 'pulling':
      return 'PULLING'
    case 'pushing':
      return 'PUSHING'
    case 'offline':
      return 'OFFLINE'
    case 'error':
      return status.value.errorCode === 'AUTH' ? 'AUTH NEEDED' : 'ACTION NEEDED'
    case 'disabled':
      return 'LOCAL'
    default:
      return status.value.lastSyncedAt ? 'SYNCED' : 'READY'
  }
})

const phaseClass = computed(() => {
  if (!status.value) return 'is-idle'
  if (status.value.phase === 'offline') return 'is-offline'
  if (status.value.phase === 'error') return 'is-error'
  if (['checking', 'syncing', 'pulling', 'pushing'].includes(status.value.phase)) return 'is-busy'
  if (status.value.lastSyncedAt) return 'is-ok'
  return 'is-idle'
})

const needsReconnect = computed(
  () => isCloud.value && (!status.value?.configured || status.value?.errorCode === 'CONFIG')
)

const intervalOptions = computed(() => {
  const values = new Set<number>([5, 10, 15, 30, 60])
  if (status.value) values.add(status.value.intervalMinutes)
  return [...values].sort((a, b) => a - b)
})

const repoDisplay = computed(() =>
  (status.value?.repoUrl ?? '')
    .replace(/^https:\/\//i, '')
    .replace(/^git@([^:]+):/i, '$1/')
    .replace(/^ssh:\/\/([^/]+)\//i, '$1/')
    .replace(/\.git$/i, '')
)

const lastSyncLabel = computed(() => {
  const value = status.value?.lastSyncedAt
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
})

const shortCommit = computed(() => status.value?.lastCommit?.slice(0, 7) ?? '—')

const syncDisabled = computed(
  () =>
    state.busy ||
    !status.value?.configured ||
    !authReady.value ||
    !isCloud.value
)

function open(modeValue: GitSyncModalMode): void {
  clearGitSyncMessage()
  modalMode.value = modeValue
}

function closeModal(): void {
  modalMode.value = null
}

function refresh(): void {
  void refreshGitStatus()
}

async function syncNow(): Promise<void> {
  await syncGitNow()
}

async function disconnect(): Promise<void> {
  await disconnectGitCloud()
}

async function toggleAuto(): Promise<void> {
  if (!status.value) return
  await updateGitSyncConfig({ autoSync: !status.value.autoSync })
}

async function changeInterval(event: Event): Promise<void> {
  const value = Number((event.target as HTMLSelectElement).value)
  if (!Number.isFinite(value)) return
  await updateGitSyncConfig({ intervalMinutes: value })
}

async function loadProxy(): Promise<void> {
  const value = await getGitProxy()
  proxyInput.value = value ?? ''
  proxyConfigured.value = Boolean(value)
  if (value) proxyOpen.value = true
}

async function saveProxy(): Promise<void> {
  proxyBusy.value = true
  proxyMessage.value = ''
  try {
    const raw = proxyInput.value.trim()
    if (!raw) {
      await setGitProxy(null)
      proxyInput.value = ''
      proxyConfigured.value = false
      return
    }
    const parsed = parseGitProxy(raw)
    if (!parsed) {
      proxyMessage.value = 'Use http://, https://, socks5:// or socks5h:// with a host and port.'
      return
    }
    const saved = await setGitProxy(parsed.url)
    if (!saved) {
      proxyMessage.value = 'The proxy could not be saved.'
      return
    }
    proxyInput.value = saved
    proxyConfigured.value = true
  } finally {
    proxyBusy.value = false
  }
}

onMounted(() => {
  void refresh()
  void loadProxy()
})
watch(
  () => current.value?.id,
  () => {
    refresh()
  }
)
</script>

<template>
  <section class="git-sync">
    <header class="git-sync__head">
      <span class="git-sync__title">
        <Cloud :size="13" :stroke-width="1.5" />
        CLOUD / GIT
      </span>
      <button
        type="button"
        title="Refresh cloud status"
        aria-label="Refresh cloud status"
        @click="refresh"
      >
        <RefreshCw :size="10" :stroke-width="1.6" />
      </button>
    </header>

    <div class="git-sync__status">
      <span class="git-sync__mode">
        <i class="git-sync__dot" :class="phaseClass" />
        {{ isCloud ? 'GIT CLOUD' : 'LOCAL WORKSPACE' }} / {{ phaseLabel }}
      </span>
      <strong v-if="isCloud" :title="status?.repoUrl ?? ''">
        {{ repoDisplay || 'BINDING MISSING' }}
      </strong>
      <strong v-else>LOCAL FOLDER</strong>
      <small v-if="isCloud">
        BRANCH {{ status?.branch ?? '—' }} · {{ authLabel }} · {{ status?.autoSync ? 'AUTO ON' : 'AUTO OFF' }} ·
        EVERY {{ status?.intervalMinutes ?? 5 }} MIN
      </small>
      <small v-else>
        Publish this workspace to an empty GitHub / Gitee repository, or add an existing cloud
        workspace into an empty local folder.
      </small>
      <small v-if="isCloud && lastSyncLabel">
        LAST SYNC {{ lastSyncLabel }} · {{ shortCommit }}
      </small>
      <small v-if="isCloud && !authReady" class="is-warning">
        {{
          status?.authStrategyId === 'ssh-key'
            ? 'SSH KEY MISSING — RECONNECT OR ADD THE KEY BEFORE SYNCING.'
            : 'TOKEN MISSING — REPLACE IT BEFORE SYNCING.'
        }}
      </small>
    </div>

    <details
      class="git-sync__network"
      :open="proxyOpen"
      @toggle="proxyOpen = ($event.target as HTMLDetailsElement).open"
    >
      <summary>
        <span>NETWORK / PROXY</span>
        <em v-if="proxyConfigured">ON</em>
      </summary>
      <div class="git-sync__proxy">
        <label>
          <span>PROXY URL</span>
          <input
            v-model="proxyInput"
            type="text"
            spellcheck="false"
            placeholder="http://127.0.0.1:7890"
            aria-label="Git network proxy URL"
          />
        </label>
        <button type="button" :disabled="proxyBusy" @click="saveProxy">SAVE</button>
      </div>
      <p v-if="proxyMessage" class="git-sync__proxy-message is-error">{{ proxyMessage }}</p>
      <p v-else class="git-sync__proxy-note">
        HTTP / SOCKS5. HTTPS uses Git http.proxy; SSH uses Git for Windows connect.exe. Leave empty
        to connect directly. Host-key checks also use this proxy.
      </p>
    </details>

    <div v-if="isCloud" class="git-sync__controls">
      <button
        type="button"
        class="git-sync__auto"
        :class="{ 'is-on': status?.autoSync }"
        :aria-pressed="Boolean(status?.autoSync)"
        :disabled="state.busy"
        @click="toggleAuto"
      >
        {{ status?.autoSync ? 'AUTO ON' : 'AUTO OFF' }}
      </button>
      <label class="git-sync__interval">
        <span>EVERY</span>
        <select
          :value="status?.intervalMinutes ?? 5"
          :disabled="state.busy"
          aria-label="Cloud sync interval"
          @change="changeInterval"
        >
          <option v-for="value in intervalOptions" :key="value" :value="value">
            {{ value }}
          </option>
        </select>
        <span>MIN</span>
      </label>
    </div>

    <div v-if="isCloud" class="git-sync__actions">
      <button
        type="button"
        class="is-primary"
        :disabled="syncDisabled"
        @click="syncNow"
      >
        <Play :size="10" :stroke-width="1.8" />
        SYNC NOW
      </button>
      <button v-if="needsReconnect" type="button" :disabled="state.busy" @click="open('reconnect')">
        <Link2 :size="10" :stroke-width="1.7" />
        RECONNECT
      </button>
      <button
        v-if="status?.authStrategyId === 'https-token'"
        type="button"
        :disabled="state.busy"
        @click="open('token')"
      >
        <KeyRound :size="10" :stroke-width="1.7" />
        TOKEN
      </button>
      <button type="button" class="is-danger" :disabled="state.busy" @click="disconnect">
        <Unlink :size="10" :stroke-width="1.7" />
        DISCONNECT
      </button>
    </div>

    <div v-else class="git-sync__actions git-sync__actions--local">
      <button type="button" class="is-primary" :disabled="state.busy" @click="open('publish')">
        <Upload :size="10" :stroke-width="1.7" />
        PUBLISH TO EMPTY REPO
      </button>
      <button type="button" :disabled="state.busy" @click="open('reconnect')">
        <Link2 :size="10" :stroke-width="1.7" />
        RECONNECT REPOSITORY
      </button>
    </div>

    <p v-if="state.error || status?.message" class="git-sync__message is-error">
      {{ state.error ?? status?.message }}
    </p>
    <p v-else-if="state.notice" class="git-sync__message">{{ state.notice }}</p>
    <p v-else class="git-sync__note">
      Cloud data wins on conflict; unsynced local changes are backed up before a pull. Folder cloud
      sync stays available for local workspaces only.
    </p>

    <GitSyncModal v-if="modalMode" :mode="modalMode" @close="closeModal" />
  </section>
</template>

<style scoped>
.git-sync {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  background: var(--surface);
}

.git-sync__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 46px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
}

.git-sync__title {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.git-sync__title svg {
  color: var(--accent);
}

.git-sync__head button {
  display: grid;
  width: 24px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
}

.git-sync__head button:hover {
  color: var(--text);
}

.git-sync__status {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line-soft);
}

.git-sync__mode {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.git-sync__dot {
  width: 5px;
  height: 5px;
  background: var(--text-faint);
}

.git-sync__dot.is-ok {
  background: var(--accent);
}

.git-sync__dot.is-busy {
  background: var(--warm);
}

.git-sync__dot.is-offline {
  background: var(--text-muted);
}

.git-sync__dot.is-error {
  background: var(--danger);
}

.git-sync__status strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 400;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.git-sync__status small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.5;
  letter-spacing: 0.02em;
}

.git-sync__status small.is-warning {
  color: var(--danger);
}

.git-sync__network {
  border-bottom: 1px solid var(--line-soft);
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.git-sync__network summary {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.06em;
  cursor: pointer;
  list-style: none;
  text-transform: uppercase;
}

.git-sync__network summary::-webkit-details-marker {
  display: none;
}

.git-sync__network summary:hover {
  color: var(--text);
}

.git-sync__network summary em {
  padding: 1px 5px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 8.5px;
  font-style: normal;
  letter-spacing: 0.05em;
}

.git-sync__proxy {
  display: flex;
  gap: 6px;
  align-items: flex-end;
  padding: 0 14px 9px;
}

.git-sync__proxy label {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.git-sync__proxy label span {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}

.git-sync__proxy input {
  width: 100%;
  height: 34px;
  padding: 0 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--line));
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.git-sync__proxy input:focus {
  border-color: var(--accent);
  outline: none;
}

.git-sync__proxy button {
  height: 34px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 58%, var(--line));
  background: transparent;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
}

.git-sync__proxy button:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}

.git-sync__proxy-note,
.git-sync__proxy-message {
  margin: 0;
  padding: 0 14px 10px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.6;
}

.git-sync__proxy-message.is-error {
  color: var(--danger);
}

.git-sync__controls {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 10px 14px 0;
}

.git-sync__auto {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.05em;
}

.git-sync__auto.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.git-sync__interval {
  display: flex;
  gap: 5px;
  align-items: center;
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.git-sync__interval select {
  height: 32px;
  padding: 0 4px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  outline: none;
}

.git-sync__interval select:focus {
  border-color: var(--accent);
}

.git-sync__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 10px 14px 0;
}

.git-sync__actions--local {
  grid-template-columns: 1fr;
}

.git-sync__actions button {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.04em;
  line-height: 1.3;
  text-align: center;
}

.git-sync__actions button:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.git-sync__actions button.is-primary {
  grid-column: span 2;
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.git-sync__actions--local button.is-primary {
  grid-column: auto;
}

.git-sync__actions button.is-primary:hover:not(:disabled) {
  filter: brightness(1.08);
}

.git-sync__actions button.is-danger {
  grid-column: span 2;
  color: var(--danger);
}

.git-sync__actions button.is-danger:hover:not(:disabled) {
  border-color: var(--danger);
}

.git-sync__message,
.git-sync__note {
  margin: 0;
  padding: 10px 14px 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.55;
  letter-spacing: 0.02em;
}

.git-sync__message.is-error {
  color: var(--danger);
}

.git-sync :disabled {
  opacity: 0.42;
  cursor: wait;
}
</style>
