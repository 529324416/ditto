<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Check, Loader2, Play, X } from '@lucide/vue'
import {
  AI_PROVIDERS,
  aiProviderDefinition,
  isAiProviderId,
  type AiModelInfo,
  type AiProviderId,
  type AiProviderStatus
} from '@shared/ai'
import {
  WORKER_DEFINITIONS,
  WORKER_INTERVAL_OPTIONS,
  WORKER_MAX_CALLS_PER_DAY,
  type WorkerConfig,
  type WorkerId,
  type WorkerLogEntry,
  type WorkerStatus
} from '@shared/workers'
import { useWorkers, updateWorkerConfig, runWorkerNow } from '@renderer/workers/runtime'
import TodoSelect from '@renderer/views/todo/TodoSelect.vue'

const props = defineProps<{
  workerId: WorkerId
}>()

const emit = defineEmits<{
  close: []
}>()

const workers = useWorkers()
const definition = computed(
  () => WORKER_DEFINITIONS.find((entry) => entry.id === props.workerId) ?? WORKER_DEFINITIONS[0]
)
const status = computed<WorkerStatus | null>(
  () => workers.statuses.find((entry) => entry.workerId === props.workerId) ?? null
)
const sourceConfig = computed(() => workers.config.workers[props.workerId])
const draft = reactive<WorkerConfig>(cloneConfig(sourceConfig.value))

const saving = ref(false)
const saved = ref(false)
const error = ref('')
const models = ref<AiModelInfo[]>([])
const modelsLoading = ref(false)
const modelsError = ref('')
const aiStatus = ref<AiProviderStatus[]>([])
const logs = ref<WorkerLogEntry[]>([])
const logsLoading = ref(false)
const runRequested = ref(false)
let logTimer: ReturnType<typeof setInterval> | null = null
let statusWatch: (() => void) | null = null

const intervalOptions = WORKER_INTERVAL_OPTIONS.map((minutes) => ({
  value: String(minutes),
  label: `${minutes} MIN`
}))
const intervalValue = computed({
  get: () => String(draft.intervalMinutes),
  set: (value: string) => {
    draft.intervalMinutes = Number(value)
  }
})
const providerOptions = [
  { value: '', label: 'NOT CONFIGURED' },
  ...AI_PROVIDERS.map((provider) => ({ value: provider.id, label: provider.label }))
]
const providerValue = computed({
  get: () => draft.ai.providerId ?? '',
  set: (value: string) => {
    draft.ai.providerId = isAiProviderId(value) ? value : null
    draft.ai.model = null
    void refreshModels()
  }
})
const providerStatus = computed(
  () =>
    aiStatus.value.find((entry) => entry.providerId === draft.ai.providerId) ?? null
)
const providerLabel = computed(() =>
  draft.ai.providerId ? aiProviderDefinition(draft.ai.providerId).label : 'NOT CONFIGURED'
)

function cloneConfig(config: WorkerConfig | undefined): WorkerConfig {
  if (!config) {
    return {
      enabled: true,
      intervalMinutes: 60,
      powerMode: 'eco',
      maxCallsPerDay: 24,
      ai: { providerId: null, model: null },
      options: {}
    }
  }
  return JSON.parse(JSON.stringify(config)) as WorkerConfig
}

async function refreshModels(): Promise<void> {
  const providerId = draft.ai.providerId
  if (!providerId) {
    models.value = []
    return
  }
  modelsLoading.value = true
  modelsError.value = ''
  try {
    const response = await window.ditto!.ai.listModels(providerId)
    if (response.ok) models.value = response.models
    else modelsError.value = `${response.error.kind.toUpperCase()} — ${response.error.message}`
  } catch (cause) {
    modelsError.value = cause instanceof Error ? cause.message : 'Could not list models'
  } finally {
    modelsLoading.value = false
  }
}

async function refreshAiStatus(): Promise<void> {
  try {
    const response = await window.ditto!.ai.getStatus()
    aiStatus.value = response.statuses
  } catch {
    aiStatus.value = []
  }
}

async function refreshLogs(): Promise<void> {
  logsLoading.value = true
  try {
    logs.value = await window.ditto!.workers.listLogs(props.workerId, 30)
  } catch {
    logs.value = []
  } finally {
    logsLoading.value = false
  }
}

function selectModel(model: AiModelInfo): void {
  draft.ai.model = model.id
}

function setPowerMode(mode: 'eco' | 'realtime'): void {
  draft.powerMode = mode
}

async function save(): Promise<boolean> {
  if (saving.value) return false
  saving.value = true
  error.value = ''
  try {
    await updateWorkerConfig(props.workerId, {
      ...draft,
      maxCallsPerDay: Math.min(
        WORKER_MAX_CALLS_PER_DAY,
        Math.max(1, Math.round(draft.maxCallsPerDay || 1))
      ),
      ai: { ...draft.ai },
      options: { ...draft.options }
    })
    saved.value = true
    setTimeout(() => {
      saved.value = false
    }, 1500)
    return true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not save Worker config'
    return false
  } finally {
    saving.value = false
  }
}

async function runNow(): Promise<void> {
  if (!(await save())) return
  runRequested.value = true
  try {
    const started = await runWorkerNow(props.workerId)
    if (!started) {
      error.value = 'Worker is disabled or already running.'
      runRequested.value = false
      return
    }
    window.setTimeout(() => {
      void refreshLogs()
    }, 1200)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not run Worker'
    runRequested.value = false
  }
}

function logStatusClass(statusValue: WorkerLogEntry['status']): string {
  if (statusValue === 'success') return 'is-ok'
  if (statusValue === 'error') return 'is-error'
  if (statusValue === 'quota-exceeded') return 'is-warn'
  return 'is-muted'
}

function logStatusLabel(statusValue: WorkerLogEntry['status']): string {
  return statusValue === 'quota-exceeded' ? 'QUOTA' : statusValue.toUpperCase()
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

function statusLabel(statusValue: WorkerStatus | null): string {
  if (!statusValue) return 'LOADING'
  if (!statusValue.enabled) return 'OFF'
  if (statusValue.running) return 'RUNNING'
  if (statusValue.lastStatus === 'error') return 'ERROR'
  if (statusValue.lastStatus === 'quota-exceeded') return 'QUOTA'
  return 'SCHEDULED'
}

watch(
  () => status.value?.running,
  (running, previous) => {
    if (previous && !running) {
      runRequested.value = false
      void refreshLogs()
      void refreshAiStatus()
    }
  }
)

onMounted(() => {
  void refreshModels()
  void refreshAiStatus()
  void refreshLogs()
  statusWatch = (() => {
    const handle = watch(
      () => workers.config.workers[props.workerId],
      (config) => {
        if (config) Object.assign(draft, cloneConfig(config))
      }
    )
    return () => handle.stop()
  })()
  logTimer = setInterval(() => {
    if (status.value?.running) void refreshLogs()
  }, 5000)
})

onBeforeUnmount(() => {
  if (logTimer) clearInterval(logTimer)
  statusWatch?.()
})

function close(): void {
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div class="worker-modal-backdrop" @mousedown.self="close">
      <section class="worker-modal" role="dialog" aria-modal="true" :aria-label="`${definition.label} settings`">
        <header class="worker-modal__head">
          <div class="worker-modal__identity">
            <span class="worker-modal__kicker">WORKER / {{ definition.id }}</span>
            <h2>{{ definition.label }}</h2>
            <span class="worker-modal__sub">
              {{ statusLabel(status) }} · {{ status?.callsToday ?? 0 }} / {{ draft.maxCallsPerDay }} CALLS TODAY
            </span>
          </div>
          <div class="worker-modal__head-actions">
            <button
              type="button"
              class="worker-btn"
              @click="runNow"
              :disabled="runRequested || status?.running || !draft.enabled"
            >
              <Play :size="12" />
              {{ runRequested || status?.running ? 'RUNNING' : 'RUN NOW' }}
            </button>
            <button type="button" class="worker-icon" aria-label="Close" @click="close">
              <X :size="15" />
            </button>
          </div>
        </header>

        <div class="worker-modal__body">
          <div class="worker-modal__config">
            <div class="worker-field worker-field--inline">
              <span class="worker-field__label">ENABLED</span>
              <button
                type="button"
                class="worker-toggle"
                :class="{ 'is-on': draft.enabled }"
                :aria-pressed="draft.enabled"
                @click="draft.enabled = !draft.enabled"
              >
                {{ draft.enabled ? 'ON' : 'OFF' }}
              </button>
            </div>

            <div class="worker-field">
              <span class="worker-field__label">POWER MODE</span>
              <div class="worker-segment">
                <button
                  type="button"
                  :class="{ 'is-active': draft.powerMode === 'eco' }"
                  @click="setPowerMode('eco')"
                >
                  ECO
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': draft.powerMode === 'realtime' }"
                  @click="setPowerMode('realtime')"
                >
                  REALTIME
                </button>
              </div>
              <span class="worker-field__hint">
                ECO 在窗口隐藏 / 最小化时暂停；REALTIME 在托盘状态下也按计划唤醒。
              </span>
            </div>

            <div class="worker-field">
              <span class="worker-field__label">REFRESH EVERY</span>
              <TodoSelect
                v-model="intervalValue"
                :options="intervalOptions"
                variant="business"
                label="Worker interval"
              />
            </div>

            <div class="worker-field">
              <span class="worker-field__label">MAX AI CALLS / DAY</span>
              <input v-model.number="draft.maxCallsPerDay" type="number" min="1" :max="WORKER_MAX_CALLS_PER_DAY" />
            </div>

            <div class="worker-field">
              <span class="worker-field__label">AI PROVIDER</span>
              <TodoSelect
                v-model="providerValue"
                :options="providerOptions"
                variant="business"
                label="Worker AI provider"
              />
              <span
                v-if="providerStatus"
                class="worker-field__hint"
                :class="providerStatus.checkedAt ? (providerStatus.ok ? 'is-ok' : 'is-error') : ''"
              >
                {{ providerStatus.ok ? 'PROVIDER OK' : providerStatus.checkedAt ? 'PROVIDER UNAVAILABLE' : 'PROVIDER UNCHECKED' }}
                <template v-if="providerStatus.checkedAt"> · checked {{ formatTime(providerStatus.checkedAt) }}</template>
                <template v-if="providerStatus.error"> · {{ providerStatus.error.message }}</template>
              </span>
            </div>

            <div class="worker-field">
              <span class="worker-field__label">MODEL</span>
              <div class="worker-field__row">
                <input v-model="draft.ai.model" type="text" spellcheck="false" placeholder="model id" />
                <button type="button" class="worker-btn" :disabled="modelsLoading" @click="refreshModels">
                  <Loader2 v-if="modelsLoading" :size="12" class="is-spinning" />
                  <Check v-else :size="12" />
                  FETCH
                </button>
              </div>
              <span v-if="modelsError" class="worker-field__hint is-error">{{ modelsError }}</span>
              <div v-if="models.length" class="worker-models">
                <button
                  v-for="model in models"
                  :key="model.id"
                  type="button"
                  :class="{ 'is-selected': draft.ai.model === model.id }"
                  @click="selectModel(model)"
                >
                  {{ model.id }}
                </button>
              </div>
            </div>

            <div class="worker-field worker-field--actions">
              <button type="button" class="worker-btn worker-btn--primary" :disabled="saving" @click="save">
                {{ saving ? 'SAVING' : saved ? 'SAVED' : 'SAVE CONFIG' }}
              </button>
              <span v-if="error" class="worker-field__hint is-error">{{ error }}</span>
              <span v-else-if="!draft.ai.providerId || !draft.ai.model" class="worker-field__hint is-error">
                需要选择 Provider 和 Model，Worker 才会调用 AI。
              </span>
            </div>
          </div>

          <div class="worker-modal__logs">
            <div class="worker-logs__head">
              <span>WORKER LOG</span>
              <span>{{ logs.length }} / 30 RECENT · NO AI OUTPUT STORED</span>
            </div>
            <div v-if="logs.length" class="worker-logs__table">
              <div class="worker-logs__row worker-logs__row--head">
                <span>TIME</span>
                <span>TRIGGER</span>
                <span>STATUS</span>
                <span>CALLS</span>
                <span>DURATION</span>
                <span>TOKENS</span>
                <span>DETAIL</span>
              </div>
              <div v-for="entry in logs" :key="entry.id" class="worker-logs__row">
                <span>{{ formatTime(entry.createdAt) }}</span>
                <span>{{ entry.trigger.toUpperCase() }}</span>
                <span :class="logStatusClass(entry.status)">{{ logStatusLabel(entry.status) }}</span>
                <span>{{ entry.aiCalls }}</span>
                <span>{{ Math.round(entry.durationMs / 1000) }}s</span>
                <span>{{ entry.promptTokens }} / {{ entry.completionTokens }}</span>
                <span class="worker-logs__detail">
                  <span v-if="entry.providerId">{{ entry.providerId }}<template v-if="entry.model"> / {{ entry.model }}</template></span>
                  <span v-if="entry.httpStatus"> · HTTP {{ entry.httpStatus }}</span>
                  <span v-if="entry.error"> · {{ entry.error }}</span>
                  <span v-else-if="entry.message"> · {{ entry.message }}</span>
                </span>
              </div>
            </div>
            <div v-else class="worker-logs__empty">
              <span>{{ logsLoading ? 'READING WORKER LOG…' : 'NO RUNS YET' }}</span>
              <p>运行一次 Worker 后，这里会出现机械日志：触发方式、AI 调用次数、耗时、token 和错误状态。</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.worker-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 210;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 6vh 24px 24px;
  background: var(--overlay);
  backdrop-filter: blur(5px);
}

.worker-modal {
  display: flex;
  flex-direction: column;
  width: min(1160px, 100%);
  max-height: 90vh;
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
}

.worker-modal__head {
  display: flex;
  flex: 0 0 auto;
  gap: 18px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 18px 20px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-sunken);
}

.worker-modal__identity {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.worker-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.12em;
}

.worker-modal h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.worker-modal__sub {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  letter-spacing: 0.04em;
}

.worker-modal__head-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.worker-btn,
.worker-icon {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 13px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-raised);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11.5px;
  letter-spacing: 0.06em;
  cursor: pointer;
}

.worker-icon {
  width: 38px;
  padding: 0;
}

.worker-btn:hover:not(:disabled),
.worker-icon:hover {
  border-color: var(--accent);
  color: var(--text);
}

.worker-btn:disabled {
  cursor: default;
  opacity: 0.5;
}

.worker-btn--primary {
  border-color: var(--accent);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.worker-btn--primary:hover:not(:disabled) {
  color: var(--on-accent);
}

.worker-modal__body {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: 400px minmax(0, 1fr);
  min-height: 0;
  overflow: hidden;
}

.worker-modal__config {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px 20px;
  overflow-y: auto;
  border-right: 1px solid var(--line);
}

.worker-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.worker-field--inline {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.worker-field__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  letter-spacing: 0.07em;
}

.worker-field input[type='text'],
.worker-field input[type='number'] {
  width: 100%;
  box-sizing: border-box;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  outline: 0;
  background: var(--surface-sunken);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 15px;
}

.worker-field input:focus {
  border-color: var(--accent);
}

.worker-field__row {
  display: flex;
  gap: 7px;
  align-items: center;
}

.worker-field__row input {
  flex: 1;
  min-width: 0;
}

.worker-field__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.6;
}

.worker-field__hint.is-ok {
  color: var(--success);
}

.worker-field__hint.is-error {
  color: var(--danger);
}

.worker-field--actions {
  position: sticky;
  bottom: -16px;
  z-index: 1;
  margin-bottom: -16px;
  padding: 4px 0 16px;
  background: var(--surface-raised);
}

.worker-toggle {
  width: 68px;
  height: 32px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-raised);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  cursor: pointer;
}

.worker-toggle.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.worker-segment {
  display: flex;
  width: 100%;
}

.worker-segment button {
  flex: 1;
  height: 38px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  cursor: pointer;
}

.worker-segment button + button {
  border-left: 0;
}

.worker-segment button.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text);
}

.worker-models {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 100px;
  overflow-y: auto;
}

.worker-models button {
  max-width: 100%;
  overflow: hidden;
  padding: 4px 7px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.worker-models button.is-selected,
.worker-models button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.worker-modal__logs {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.worker-logs__head {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11.5px;
  letter-spacing: 0.05em;
}

.worker-logs__table {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.worker-logs__row {
  display: grid;
  grid-template-columns: 132px 72px 82px 40px 66px 92px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  min-height: 38px;
  padding: 0 16px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.worker-logs__row--head {
  position: sticky;
  top: 0;
  z-index: 1;
  min-height: 30px;
  background: var(--surface-sunken);
  color: var(--text-faint);
  letter-spacing: 0.04em;
}

.worker-logs__row span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.worker-logs__detail {
  color: var(--text-soft);
}

.worker-logs__row .is-ok {
  color: var(--success);
}

.worker-logs__row .is-error {
  color: var(--danger);
}

.worker-logs__row .is-warn {
  color: var(--accent);
}

.worker-logs__row .is-muted {
  color: var(--text-faint);
}

.worker-logs__empty {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  padding: 24px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  text-align: center;
}

.worker-logs__empty p {
  max-width: 48ch;
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.6;
}

.is-spinning {
  animation: worker-spin 900ms linear infinite;
}

@keyframes worker-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-spinning {
    animation: none;
  }
}

@media (max-width: 980px) {
  .worker-modal__body {
    grid-template-columns: minmax(0, 1fr);
    overflow-y: auto;
  }

  .worker-modal__config {
    border-right: 0;
    border-bottom: 1px solid var(--line);
    overflow: visible;
  }

  .worker-modal__logs {
    min-height: 260px;
  }
}
</style>
