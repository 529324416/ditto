<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { PythonEnvStatus, PythonPackageInfo } from '@shared/python-env'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'
import { notify } from '@renderer/stores/notices'

const status = ref<PythonEnvStatus | null>(null)
const packages = ref<PythonPackageInfo[]>([])
const busy = ref('')
const log = ref('')
const spec = ref('')
const indexUrl = ref('')
const timeoutSeconds = ref(60)
const confirmingRebuild = ref(false)

const envLabel = computed(() => {
  switch (status.value?.envState) {
    case 'ready':
      return 'READY'
    case 'creating':
      return 'INITIALIZING'
    case 'broken':
      return 'NEEDS REBUILD'
    default:
      return 'NOT INITIALIZED'
  }
})

const canRunPip = computed(() => status.value?.envState === 'ready' && !busy.value)

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function fail(title: string, error: unknown): void {
  notify({ level: 'error', title, message: errorMessage(error), source: 'PYTHON ENV' })
}

/** Surface pip's ERROR lines and the index instead of only its final line. */
function failureMessage(log: string): string {
  const lines = log
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const errors = lines.filter((line) => /^ERROR:/i.test(line))
  const detail = errors.slice(-2).join(' · ') || lines.slice(-1)[0] || 'Operation failed.'
  const index = status.value?.settings.pipIndexUrl || 'PyPI (default)'
  const hint = /No matching distribution|Could not find a version/i.test(detail)
    ? ` · index: ${index}`
    : ''
  return `${detail}${hint}`.slice(0, 600)
}

async function refresh(): Promise<void> {
  const bridge = window.ditto?.pythonEnv
  if (!bridge) return
  const next = await bridge.status()
  status.value = next
  indexUrl.value = next.settings.pipIndexUrl
  timeoutSeconds.value = Math.round(next.settings.defaultTimeoutMs / 1000)
  packages.value = next.envState === 'ready' ? await bridge.packages() : []
  if (next.envState === 'ready') {
    status.value = { ...next, packageCount: packages.value.length }
  }
}

async function runOperation(
  label: string,
  operation: () => Promise<{ ok: boolean; log: string }>
): Promise<boolean> {
  busy.value = label
  log.value = ''
  try {
    const result = await operation()
    log.value = result.log
    if (!result.ok) {
      notify({
        level: 'error',
        title: label,
        message: failureMessage(result.log),
        source: 'PYTHON ENV'
      })
    }
    await refresh()
    return result.ok
  } catch (error) {
    fail(label, error)
    return false
  } finally {
    busy.value = ''
  }
}

function initialize(): void {
  const bridge = window.ditto?.pythonEnv
  if (!bridge) return
  void runOperation('INITIALIZE ENVIRONMENT', () => bridge.initialize())
}

function rebuild(): void {
  const bridge = window.ditto?.pythonEnv
  if (!bridge) return
  confirmingRebuild.value = false
  void runOperation('REBUILD ENVIRONMENT', () => bridge.rebuild())
}

function install(): void {
  const bridge = window.ditto?.pythonEnv
  const value = spec.value.trim()
  if (!bridge || !value) return
  if (!canRunPip.value) return
  void (async () => {
    if (await runOperation('INSTALL PACKAGE', () => bridge.install([value]))) {
      spec.value = ''
    }
  })()
}

function uninstall(name: string): void {
  const bridge = window.ditto?.pythonEnv
  if (!bridge || !canRunPip.value) return
  void runOperation('UNINSTALL PACKAGE', () => bridge.uninstall(name))
}

async function saveSettings(): Promise<void> {
  const bridge = window.ditto?.pythonEnv
  if (!bridge) return
  try {
    const next = await bridge.updateSettings({
      pipIndexUrl: indexUrl.value,
      defaultTimeoutMs: Math.max(1, Math.round(timeoutSeconds.value || 60)) * 1000
    })
    indexUrl.value = next.pipIndexUrl
    timeoutSeconds.value = Math.round(next.defaultTimeoutMs / 1000)
    if (status.value) {
      status.value = { ...status.value, settings: next }
    }
    notify({ level: 'success', title: 'PYTHON SETTINGS SAVED', source: 'PYTHON ENV' })
  } catch (error) {
    fail('SAVE SETTINGS', error)
  }
}

function reveal(): void {
  void window.ditto?.pythonEnv.reveal()
}

onMounted(() => {
  refresh().catch((error) => fail('PYTHON ENV', error))
})
</script>

<template>
  <section class="python-env-page">
    <div class="python-env-page__inner">
      <header class="python-env-page__head">
        <div class="python-env-page__kicker">
          <span class="python-env-page__index">02</span>
          <span>TOOL LAYER</span>
          <span class="python-env-page__sep">/</span>
          <span class="python-env-page__muted">PYTHON</span>
        </div>
        <div class="python-env-page__row">
          <div class="python-env-page__copy">
            <h1>Python 环境<span>PYTHON ENV</span></h1>
            <p>
              Ditto 自带一份 Python 基础运行时，但不会自动创建环境。按下
              <b>INITIALIZE ENVIRONMENT</b> 后，Ditto 用内置 base 在
              <code>userData/python/env</code> 建一个独立 venv；库安装、重建都只通过这个
              venv 的 pip 执行。整个过程会显示在下方日志里。
            </p>
          </div>
          <div class="python-env-page__stats">
            <div class="python-env-page__stat">
              <span>BASE</span>
              <strong>{{ status?.baseFound ? 'FOUND' : 'MISSING' }}</strong>
            </div>
            <div class="python-env-page__stat">
              <span>ENV</span>
              <strong :data-state="status?.envState">{{ envLabel }}</strong>
            </div>
            <div class="python-env-page__stat">
              <span>PACKAGES</span>
              <strong>{{ packages.length }}</strong>
            </div>
          </div>
        </div>
      </header>

      <UiPanel class="python-env-page__section">
        <div class="python-env-page__section-head">
          <span class="python-env-page__label">ENVIRONMENT</span>
          <span class="python-env-page__hint">
            {{ busy || 'IDLE' }}
          </span>
        </div>

        <dl class="python-env-page__facts">
          <div>
            <dt>BASE INTERPRETER</dt>
            <dd>
              <template v-if="status?.baseFound">
                {{ status.baseVersion ?? 'bundled' }} · <code>{{ status.baseDir }}</code>
              </template>
              <template v-else>
                base 缺失 · 开发态运行 <code>npm run python:fetch</code>；安装版请重新安装 Ditto
              </template>
            </dd>
          </div>
          <div>
            <dt>ENVIRONMENT</dt>
            <dd>
              <code>{{ status?.envDir ?? '—' }}</code>
            </dd>
          </div>
          <div>
            <dt>INTERPRETER</dt>
            <dd>
              <code>{{ status?.interpreterPath ?? '—' }}</code>
            </dd>
          </div>
        </dl>

        <div class="python-env-page__actions">
          <UiButton
            v-if="status?.envState !== 'ready'"
            variant="primary"
            :disabled="Boolean(busy) || !status?.baseFound"
            @click="initialize"
          >
            {{ status?.envState === 'broken' ? 'REPAIR ENVIRONMENT' : 'INITIALIZE ENVIRONMENT' }}
          </UiButton>
          <template v-else>
            <UiButton :disabled="Boolean(busy)" @click="reveal">OPEN FOLDER</UiButton>
            <UiButton v-if="!confirmingRebuild" :disabled="Boolean(busy)" @click="confirmingRebuild = true">
              REBUILD…
            </UiButton>
            <template v-else>
              <span class="python-env-page__warn">
                会删除现有 venv，并按记录重装库。
              </span>
              <UiButton variant="danger" :disabled="Boolean(busy)" @click="rebuild">
                REBUILD
              </UiButton>
              <UiButton :disabled="Boolean(busy)" @click="confirmingRebuild = false">CANCEL</UiButton>
            </template>
          </template>
        </div>

        <pre v-if="log" class="python-env-page__log">{{ log }}</pre>
      </UiPanel>

      <UiPanel class="python-env-page__section">
        <div class="python-env-page__section-head">
          <span class="python-env-page__label">LIBRARIES</span>
          <span class="python-env-page__hint">venv pip · one operation at a time</span>
        </div>

        <div class="python-env-page__install">
          <UiInput
            v-model="spec"
            mono
            placeholder="requests==2.32.3"
            :disabled="!canRunPip"
            @keyup.enter="install"
          />
          <UiButton :disabled="!canRunPip || !spec.trim()" @click="install">INSTALL</UiButton>
        </div>

        <p v-if="status?.envState !== 'ready'" class="python-env-page__empty">
          先初始化环境，再安装库。
        </p>
        <p v-else-if="packages.length === 0" class="python-env-page__empty">
          还没有安装任何第三方库。
        </p>
        <ul v-else class="python-env-page__packages">
          <li v-for="entry in packages" :key="entry.name">
            <span class="python-env-page__package-name">{{ entry.name }}</span>
            <span class="python-env-page__package-version">{{ entry.version }}</span>
            <UiButton size="xs" :disabled="!canRunPip" @click="uninstall(entry.name)">
              UNINSTALL
            </UiButton>
          </li>
        </ul>
      </UiPanel>

      <UiPanel class="python-env-page__section">
        <div class="python-env-page__section-head">
          <span class="python-env-page__label">SETTINGS</span>
          <span class="python-env-page__hint">machine-level · not in Workspace</span>
        </div>

        <label class="python-env-page__field">
          <span>PIP INDEX URL</span>
          <UiInput v-model="indexUrl" mono placeholder="https://pypi.org/simple (empty = PyPI)" />
        </label>
        <label class="python-env-page__field">
          <span>DEFAULT SCRIPT TIMEOUT (SECONDS)</span>
          <UiInput v-model="timeoutSeconds" mono type="number" />
        </label>

        <div class="python-env-page__actions">
          <UiButton @click="saveSettings">SAVE SETTINGS</UiButton>
        </div>
      </UiPanel>

      <footer class="python-env-page__foot">
        <span>TOOL LAYER / PYTHON · LOCAL ONLY</span>
        <span>BASE SHIPS WITH THE INSTALLER · ENV LIVES IN USERDATA</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.python-env-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow-y: auto;
}

.python-env-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.python-env-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--text-faint);
}

.python-env-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.python-env-page__sep {
  color: var(--line-strong);
}

.python-env-page__muted {
  color: var(--text-faint);
}

.python-env-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.python-env-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.python-env-page h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text);
}

.python-env-page h1 span {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--text-faint);
}

.python-env-page p {
  max-width: 80ch;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.python-env-page code {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.python-env-page__stats {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  flex: 0 0 auto;
}

.python-env-page__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
}

.python-env-page__stat span {
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.python-env-page__stat strong {
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  line-height: 1.1;
  color: var(--text-soft);
}

.python-env-page__stat strong[data-state='ready'] {
  color: var(--accent);
}

.python-env-page__stat strong[data-state='broken'] {
  color: var(--danger);
}

.python-env-page__section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
}

.python-env-page__section-head {
  display: flex;
  gap: 12px;
  align-items: baseline;
  justify-content: space-between;
}

.python-env-page__label {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.python-env-page__hint {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--text-faint);
}

.python-env-page__facts {
  display: grid;
  gap: 10px;
  margin: 0;
}

.python-env-page__facts dt {
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.python-env-page__facts dd {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.python-env-page__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.python-env-page__warn {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--danger);
}

.python-env-page__log {
  max-height: 240px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.55;
  white-space: pre-wrap;
  color: var(--text-muted);
  background: var(--surface-sunken, var(--surface));
  border: 1px solid var(--line-soft);
}

.python-env-page__install {
  display: flex;
  gap: 8px;
}

.python-env-page__install :deep(.ui-input) {
  flex: 1 1 auto;
}

.python-env-page__empty {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-faint);
}

.python-env-page__packages {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.python-env-page__packages li {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 6px 0;
  border-top: 1px solid var(--line-soft);
}

.python-env-page__package-name {
  flex: 1 1 auto;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text);
  overflow-wrap: anywhere;
}

.python-env-page__package-version {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-faint);
}

.python-env-page__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.python-env-page__foot {
  display: flex;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

@media (max-width: 900px) {
  .python-env-page__row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
