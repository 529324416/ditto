<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { LocalServerRouteId, LocalServerStatus } from '@shared/local-server'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'

const status = ref<LocalServerStatus | null>(null)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const showToken = ref(false)
const portDraft = ref('43110')
let pollTimer: ReturnType<typeof setInterval> | null = null

const endpoint = computed(() => status.value?.endpoint ?? '—')
const running = computed(() => status.value?.running === true)
const routes = computed(() => status.value?.routes ?? [])
const recent = computed(() => status.value?.recent ?? [])

function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value)
}

async function refresh(quiet = false): Promise<void> {
  try {
    const next = await window.ditto!.localServer.status()
    status.value = next
    if (!quiet) portDraft.value = String(next.port)
    error.value = ''
  } catch (value) {
    error.value = errorMessage(value)
  }
}

async function run(action: () => Promise<LocalServerStatus>, message: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    status.value = await action()
    portDraft.value = String(status.value.port)
    notice.value = message
  } catch (value) {
    error.value = errorMessage(value)
  } finally {
    busy.value = false
  }
}

function toggleServer(): void {
  if (!status.value) return
  const enabling = !status.value.running
  void run(
    () => window.ditto!.localServer.setEnabled(enabling),
    enabling ? 'SERVER STARTED' : 'SERVER STOPPED'
  )
}

function rotateToken(): void {
  void run(() => window.ditto!.localServer.rotateToken(), 'TOKEN ROTATED')
}

function applyPort(): void {
  const port = Number(portDraft.value)
  void run(() => window.ditto!.localServer.setPort(port), 'PORT UPDATED')
}

function toggleRoute(id: LocalServerRouteId, enabled: boolean): void {
  void run(
    () => window.ditto!.localServer.setRouteEnabled(id, enabled),
    enabled ? 'ROUTE ENABLED' : 'ROUTE DISABLED'
  )
}

function clearLog(): void {
  void run(() => window.ditto!.localServer.clearLog(), 'REQUEST LOG CLEARED')
}

async function copy(value: string, label: string): Promise<void> {
  if (!value) return
  const ok = await window.ditto!.clipboard.writeText(value)
  if (ok) notice.value = `${label} COPIED`
  else error.value = 'COPY FAILED'
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString(undefined, { hour12: false })
}

onMounted(() => {
  void refresh()
  pollTimer = setInterval(() => void refresh(true), 2500)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <section class="local-server-page">
    <div class="local-server-page__inner">
      <header class="local-server-page__head">
        <div class="local-server-page__kicker">
          <span class="local-server-page__index">04</span>
          <span>TOOL LAYER</span>
          <span class="local-server-page__sep">/</span>
          <span class="local-server-page__muted">LOCAL SERVER</span>
        </div>
        <div class="local-server-page__row">
          <div class="local-server-page__copy">
            <h1>本地服务 <span>LOCAL SERVER</span></h1>
            <p>
              一个只绑定 <code>127.0.0.1</code> 的 HTTP 入口，托管 MCP 与后续的
              <code>/api/v1/*</code> 工具路由。外部脚本和桌面客户端共用同一个 Bearer
              token；端口、token 与路由开关都在这里管理。
            </p>
          </div>
          <div class="local-server-page__stats">
            <div class="local-server-page__stat">
              <span>STATUS</span>
              <strong>{{ running ? 'RUNNING' : 'STOPPED' }}</strong>
            </div>
            <div class="local-server-page__stat">
              <span>PORT</span>
              <strong>{{ status?.port ?? '—' }}</strong>
            </div>
            <div class="local-server-page__stat">
              <span>ROUTES</span>
              <strong>{{ routes.length }}</strong>
            </div>
          </div>
        </div>
      </header>

      <UiPanel class="local-server-page__panel">
        <div class="local-server-page__section-head">
          <div>
            <span class="local-server-page__label">LISTENER</span>
            <span class="local-server-page__hint">loopback only · shared bearer token</span>
          </div>
          <UiButton
            size="sm"
            variant="primary"
            :disabled="busy || !status"
            @click="toggleServer"
          >
            {{ running ? 'STOP SERVER' : 'START SERVER' }}
          </UiButton>
        </div>

        <div class="local-server-page__grid">
          <label class="local-server-page__field local-server-page__field--wide">
            <span>ENDPOINT</span>
            <span class="local-server-page__with-button">
              <UiInput :model-value="endpoint" readonly mono />
              <UiButton size="xs" :disabled="!status" @click="copy(endpoint, 'ENDPOINT')">
                COPY
              </UiButton>
            </span>
          </label>

          <label class="local-server-page__field local-server-page__field--wide">
            <span>BEARER TOKEN <em>shared by every route</em></span>
            <span class="local-server-page__with-button">
              <UiInput
                :model-value="showToken ? (status?.token ?? '') : '••••••••••••••••'"
                readonly
                mono
              />
              <UiButton size="xs" @click="showToken = !showToken">
                {{ showToken ? 'HIDE' : 'SHOW' }}
              </UiButton>
              <UiButton
                size="xs"
                :disabled="!status"
                @click="copy(status?.token ?? '', 'TOKEN')"
              >
                COPY
              </UiButton>
              <UiButton size="xs" :disabled="busy || !status" @click="rotateToken">
                ROTATE
              </UiButton>
            </span>
          </label>

          <label class="local-server-page__field">
            <span>PREFERRED PORT</span>
            <span class="local-server-page__with-button">
              <UiInput v-model="portDraft" type="number" mono />
              <UiButton size="xs" :disabled="busy || !status" @click="applyPort">
                APPLY
              </UiButton>
            </span>
          </label>

          <div class="local-server-page__field">
            <span>STARTUP</span>
            <strong class="local-server-page__value">
              {{ status?.enabled ? 'ENABLED AT LAUNCH' : 'MANUAL START' }}
            </strong>
          </div>
        </div>

        <p v-if="notice" class="local-server-page__note is-ok">{{ notice }}</p>
        <p v-if="error || status?.lastError" class="local-server-page__error">
          {{ error || status?.lastError }}
        </p>
        <p class="local-server-page__note">
          Token 与端口保存在 <code>userData/local-server.json</code>，不进入 Workspace、
          <code>.ditto</code> 或 <code>ditto-config</code>。端口被占用时会自动尝试后续 9 个端口。
        </p>
      </UiPanel>

      <UiPanel class="local-server-page__panel">
        <div class="local-server-page__section-head">
          <div>
            <span class="local-server-page__label">ROUTES</span>
            <span class="local-server-page__hint">enable only what you need</span>
          </div>
        </div>

        <div v-if="routes.length" class="local-server-page__routes">
          <article
            v-for="route in routes"
            :key="route.id"
            class="local-server-page__route"
          >
            <div class="local-server-page__route-main">
              <div class="local-server-page__route-title">
                <strong>{{ route.label }}</strong>
                <span class="local-server-page__chip" :data-on="route.enabled">
                  {{ route.enabled ? 'ENABLED' : 'DISABLED' }}
                </span>
                <span class="local-server-page__chip" :data-on="route.running">
                  {{ route.running ? 'RUNNING' : 'STOPPED' }}
                </span>
              </div>
              <span class="local-server-page__route-path">
                {{ route.methods.join(' / ') }} {{ route.path }}
              </span>
              <p>{{ route.description }}</p>
              <p v-if="route.lastError" class="local-server-page__error">
                {{ route.lastError }}
              </p>
            </div>
            <UiButton
              size="sm"
              :variant="route.enabled ? 'danger' : 'primary'"
              :disabled="busy"
              @click="toggleRoute(route.id, !route.enabled)"
            >
              {{ route.enabled ? 'DISABLE' : 'ENABLE' }}
            </UiButton>
          </article>
        </div>
        <p v-else class="local-server-page__empty">No routes are registered.</p>
      </UiPanel>

      <UiPanel class="local-server-page__panel">
        <div class="local-server-page__section-head">
          <div>
            <span class="local-server-page__label">RECENT REQUESTS</span>
            <span class="local-server-page__hint">{{ recent.length }} / 50</span>
          </div>
          <UiButton size="xs" :disabled="busy || !recent.length" @click="clearLog">
            CLEAR
          </UiButton>
        </div>

        <div v-if="recent.length" class="local-server-page__log">
          <div class="local-server-page__log-row local-server-page__log-row--head">
            <span>TIME</span>
            <span>METHOD</span>
            <span>PATH</span>
            <span>STATUS</span>
            <span>MS</span>
            <span>ROUTE</span>
          </div>
          <div
            v-for="entry in recent"
            :key="entry.id"
            class="local-server-page__log-row"
          >
            <span class="is-mono">{{ formatTime(entry.at) }}</span>
            <span class="is-mono">{{ entry.method }}</span>
            <span class="is-mono">{{ entry.path }}</span>
            <span class="is-mono" :data-ok="entry.status < 400">{{ entry.status }}</span>
            <span class="is-mono">{{ entry.durationMs }}</span>
            <span class="is-mono">{{ entry.route }}</span>
          </div>
        </div>
        <p v-else class="local-server-page__empty">
          No requests yet. Call <code>/api/v1/health</code> with the bearer token to test the
          listener.
        </p>
        <p class="local-server-page__note">
          <code>GET /api/v1/health</code> 与 <code>GET /api/v1/capabilities</code> 在监听器运行时
          始终可用；具体 route 只在启用时可访问。
        </p>
      </UiPanel>

      <footer class="local-server-page__foot">
        <span>TOOL LAYER / LOCAL SERVER</span>
        <span>LOOPBACK ONLY · BEARER TOKEN · NO CORS</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.local-server-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow-y: auto;
}

.local-server-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.local-server-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.local-server-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.local-server-page__sep {
  color: var(--line-strong);
}

.local-server-page__muted {
  color: var(--text-faint);
}

.local-server-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.local-server-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.local-server-page h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.local-server-page h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
}

.local-server-page p {
  max-width: 82ch;
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.local-server-page code {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.local-server-page__stats {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  flex: 0 0 auto;
}

.local-server-page__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
}

.local-server-page__stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.local-server-page__stat strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
}

.local-server-page__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.local-server-page__section-head {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
}

.local-server-page__label {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.local-server-page__hint {
  margin-left: 10px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.local-server-page__grid {
  display: grid;
  gap: 12px 18px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.local-server-page__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.local-server-page__field--wide {
  grid-column: 1 / -1;
}

.local-server-page__field > span:first-child {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.local-server-page__field em {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  font-style: normal;
  letter-spacing: 0;
}

.local-server-page__field :deep(.ui-input) {
  width: 100%;
}

.local-server-page__with-button {
  display: flex;
  gap: 6px;
  align-items: center;
}

.local-server-page__with-button :deep(.ui-input) {
  flex: 1 1 auto;
  min-width: 0;
}

.local-server-page__value {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.04em;
}

.local-server-page__note,
.local-server-page__error,
.local-server-page__empty {
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.55;
}

.local-server-page__note.is-ok {
  color: var(--success);
}

.local-server-page__error {
  color: var(--danger);
}

.local-server-page__empty {
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: var(--radius-card);
}

.local-server-page__routes {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.local-server-page__route {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface-sunken);
}

.local-server-page__route-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.local-server-page__route-title {
  display: flex;
  gap: 8px;
  align-items: center;
}

.local-server-page__route-title strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
}

.local-server-page__chip {
  padding: 1px 5px;
  border: 1px solid var(--line);
  border-radius: 3px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.local-server-page__chip[data-on='true'] {
  border-color: color-mix(in srgb, var(--success) 42%, var(--line));
  color: var(--success);
}

.local-server-page__route-path {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.local-server-page__route-main p {
  max-width: 70ch;
  font-size: 11px;
}

.local-server-page__log {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
}

.local-server-page__log-row {
  display: grid;
  gap: 12px;
  grid-template-columns: 86px 62px minmax(120px, 1fr) 54px 54px 96px;
  align-items: center;
  padding: 7px 12px;
  border-top: 1px solid var(--line);
  color: var(--text-muted);
  font-size: 11px;
}

.local-server-page__log-row--head {
  border-top: 0;
  background: var(--surface-sunken);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.local-server-page__log-row .is-mono {
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.local-server-page__log-row [data-ok='true'] {
  color: var(--success);
}

.local-server-page__log-row [data-ok='false'] {
  color: var(--danger);
}

.local-server-page__foot {
  display: flex;
  gap: 16px;
  justify-content: space-between;
  padding-top: 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

@media (max-width: 820px) {
  .local-server-page__row {
    align-items: flex-start;
    flex-direction: column;
  }

  .local-server-page__stats {
    align-items: flex-start;
  }

  .local-server-page__grid {
    grid-template-columns: 1fr;
  }

  .local-server-page__log {
    overflow-x: auto;
  }

  .local-server-page__log-row {
    min-width: 620px;
  }
}
</style>
