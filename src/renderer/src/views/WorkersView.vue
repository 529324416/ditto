<script setup lang="ts">
import { computed, ref } from 'vue'
import { Bot, Boxes, Clock3, Settings2, Zap } from '@lucide/vue'
import {
  WORKER_DEFINITIONS,
  type WorkerId,
  type WorkerStatus
} from '@shared/workers'
import { aiProviderDefinition } from '@shared/ai'
import { useWorkers } from '@renderer/workers/runtime'
import WorkerConfigModal from './workers/WorkerConfigModal.vue'

const workers = useWorkers()
const activeId = ref<WorkerId | null>(null)

const runningCount = computed(
  () => workers.statuses.filter((status) => status.running).length
)
const callsToday = computed(() =>
  workers.statuses.reduce((sum, status) => sum + status.callsToday, 0)
)
const enabledCount = computed(
  () => workers.statuses.filter((status) => status.enabled).length
)

function statusFor(workerId: WorkerId): WorkerStatus | null {
  return workers.statuses.find((status) => status.workerId === workerId) ?? null
}

function configFor(workerId: WorkerId) {
  return workers.config.workers[workerId]
}

function providerLabel(workerId: WorkerId): string {
  const config = configFor(workerId)
  if (!config?.ai.providerId) return 'NOT CONFIGURED'
  return aiProviderDefinition(config.ai.providerId).label.toUpperCase()
}

function statusLabel(status: WorkerStatus | null): string {
  if (!status) return 'LOADING'
  if (!status.enabled) return 'OFF'
  if (status.running) return 'RUNNING'
  if (status.lastStatus === 'error') return 'ERROR'
  if (status.lastStatus === 'quota-exceeded') return 'QUOTA'
  return 'SCHEDULED'
}

function statusClass(status: WorkerStatus | null): string {
  if (!status) return 'is-idle'
  if (!status.enabled) return 'is-off'
  if (status.running) return 'is-running'
  if (status.lastStatus === 'error') return 'is-error'
  if (status.lastStatus === 'quota-exceeded') return 'is-warn'
  return 'is-idle'
}

function formatLast(value: string | null): string {
  if (!value) return 'NEVER'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'UNKNOWN'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatNext(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <section class="workers-page">
    <div class="workers-page__inner">
      <header class="workers-page__head">
        <div class="workers-page__kicker">
          <span class="workers-page__index">04</span>
          <span>SYSTEM</span>
          <span class="workers-page__sep">/</span>
          <span class="workers-page__muted">WORKERS</span>
        </div>
        <div class="workers-page__row">
          <div class="workers-page__copy">
            <h1>Worker Hub<span>BACKGROUND SERVICES</span></h1>
            <p>
              隐式后台功能的注册与运行中心。Worker 由主进程唤醒、在软件运行期间工作；
              配置、AI 绑定、运行日志和每日调用上限都在这里管理。
            </p>
          </div>
          <div class="workers-page__stats">
            <div><span>WORKERS</span><strong>{{ String(WORKER_DEFINITIONS.length).padStart(2, '0') }}</strong></div>
            <div><span>ENABLED</span><strong>{{ enabledCount }}</strong></div>
            <div><span>RUNNING</span><strong>{{ runningCount }}</strong></div>
            <div><span>CALLS TODAY</span><strong>{{ callsToday }}</strong></div>
          </div>
        </div>
      </header>

      <p v-if="workers.error" class="workers-page__banner">{{ workers.error }}</p>
      <p v-if="workers.loading" class="workers-page__banner">CONNECTING TO WORKER RUNTIME…</p>

      <div class="workers-list">
        <button
          v-for="(definition, index) in WORKER_DEFINITIONS"
          :key="definition.id"
          type="button"
          class="worker-card"
          :class="statusClass(statusFor(definition.id))"
          @click="activeId = definition.id"
        >
          <span class="worker-card__index">W/{{ String(index + 1).padStart(2, '0') }}</span>
          <span class="worker-card__status">{{ statusLabel(statusFor(definition.id)) }}</span>

          <span class="worker-card__icon">
            <Bot :size="18" :stroke-width="1.4" />
          </span>

          <span class="worker-card__body">
            <strong>{{ definition.label }}</strong>
            <span>{{ definition.description }}</span>
          </span>

          <span class="worker-card__meta">
            <span><Clock3 :size="11" /> {{ configFor(definition.id)?.intervalMinutes ?? 60 }} MIN / {{ (configFor(definition.id)?.powerMode ?? 'eco').toUpperCase() }}</span>
            <span><Zap :size="11" /> {{ providerLabel(definition.id) }}<template v-if="configFor(definition.id)?.ai.model"> / {{ configFor(definition.id)?.ai.model }}</template></span>
            <span><Boxes :size="11" /> {{ statusFor(definition.id)?.callsToday ?? 0 }} / {{ configFor(definition.id)?.maxCallsPerDay ?? 0 }} CALLS</span>
            <span><Clock3 :size="11" /> NEXT {{ formatNext(statusFor(definition.id)?.nextRunAt ?? null) }} · LAST {{ formatLast(statusFor(definition.id)?.lastRunAt ?? null) }}</span>
          </span>

          <span class="worker-card__error" v-if="statusFor(definition.id)?.lastError">
            {{ statusFor(definition.id)?.lastError }}
          </span>

          <span class="worker-card__open">
            <Settings2 :size="13" />
            CONFIGURE
          </span>
        </button>
      </div>

      <footer class="workers-page__foot">
        <span>WORKER HUB / MAIN-PROCESS SCHEDULER / RENDERER RUNTIME</span>
        <span>OPEN VIA CTRL K → WORKER HUB</span>
      </footer>
    </div>

    <WorkerConfigModal
      v-if="activeId"
      :worker-id="activeId"
      @close="activeId = null"
    />
  </section>
</template>

<style scoped>
.workers-page {
  width: 100%;
  height: 100%;
  padding: 24px var(--page-pad) 40px;
  overflow-y: auto;
}

.workers-page__inner {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.workers-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.workers-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.workers-page__sep {
  color: var(--line-strong);
}

.workers-page__muted {
  color: var(--text-faint);
}

.workers-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.workers-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.workers-page h1 {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 36px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.workers-page h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.14em;
}

.workers-page p {
  max-width: 78ch;
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.65;
}

.workers-page__stats {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
}

.workers-page__stats div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  align-items: flex-end;
}

.workers-page__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.workers-page__stats strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  line-height: 1;
}

.workers-page__banner {
  padding: 10px 14px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
}

.workers-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.worker-card {
  position: relative;
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) minmax(280px, 1.2fr) auto;
  gap: 16px;
  align-items: center;
  padding: 16px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms var(--ease-out),
    background-color 140ms var(--ease-out);
}

.worker-card:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.worker-card.is-running {
  border-left-color: var(--accent);
}

.worker-card.is-error {
  border-left-color: var(--danger);
}

.worker-card.is-warn {
  border-left-color: var(--success);
}

.worker-card.is-off {
  opacity: 0.62;
}

.worker-card__index {
  grid-column: 1;
  align-self: start;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
}

.worker-card__status {
  position: absolute;
  top: 14px;
  right: 16px;
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.worker-card.is-running .worker-card__status {
  color: var(--accent);
}

.worker-card.is-error .worker-card__status {
  color: var(--danger);
}

.worker-card__icon {
  display: grid;
  grid-column: 1;
  width: 42px;
  height: 42px;
  border: 1px solid var(--line);
  color: var(--accent);
  place-items: center;
}

.worker-card__body {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.worker-card__body strong {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.worker-card__body span {
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.55;
}

.worker-card__meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
  min-width: 0;
}

.worker-card__meta span {
  display: flex;
  gap: 5px;
  align-items: center;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.worker-card__error {
  grid-column: 2 / 4;
  overflow: hidden;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.worker-card__open {
  display: inline-flex;
  grid-column: 4;
  grid-row: 1 / span 2;
  gap: 6px;
  align-items: center;
  align-self: center;
  padding: 7px 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.worker-card:hover .worker-card__open {
  border-color: var(--accent);
  color: var(--text);
}

.workers-page__foot {
  display: flex;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

@media (max-width: 1080px) {
  .workers-page__row {
    flex-direction: column;
    align-items: flex-start;
  }

  .worker-card {
    grid-template-columns: 42px minmax(0, 1fr);
  }

  .worker-card__meta,
  .worker-card__error,
  .worker-card__open {
    grid-column: 1 / -1;
  }

  .worker-card__open {
    justify-self: start;
  }

  .worker-card__status {
    position: static;
    grid-column: 2;
    margin: 0;
  }
}
</style>
