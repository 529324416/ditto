<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  WEB_SEARCH_ENGINES,
  createDefaultWebSearchConfig,
  webSearchProxyRules,
  type WebSearchConfig,
  type WebSearchEngine,
  type WebSearchOutcome,
  type WebSearchProviderId
} from '@shared/web-search'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'

const config = reactive<WebSearchConfig>(createDefaultWebSearchConfig())
const hydrated = ref(false)
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const saveError = ref('')
const showKey = ref(false)

const query = ref('Ditto Electron desktop app')
const testing = ref(false)
const outcome = ref<WebSearchOutcome | null>(null)
const testError = ref('')

let saveTimer: ReturnType<typeof setTimeout> | null = null
let savedTimer: ReturnType<typeof setTimeout> | null = null
let applying = false

const browserEnabled = computed(() => config.providers.includes('browser'))
const deepseekEnabled = computed(() => config.providers.includes('deepseek'))
const preferred = computed<WebSearchProviderId>(() => config.providers[0] ?? 'browser')
const hasFallback = computed(() => config.providers.length > 1)
const enabledCount = computed(() => config.providers.length)
const preferredLabel = computed(() =>
  preferred.value === 'browser' ? 'LOCAL BROWSER' : 'DEEPSEEK'
)
const maxResultsDraft = ref('6')
const timeoutDraft = ref('12')
const cacheDraft = ref('10')
const fetchDraft = ref('20000')
const baseUrlInvalid = computed(
  () => config.deepseek.baseUrl.trim() !== '' && !isHttpUrl(config.deepseek.baseUrl)
)
const proxyUrlInvalid = computed(
  () => config.proxy.mode === 'manual' && !webSearchProxyRules(config.proxy.url)
)
const saveLabel = computed(() => {
  if (saveState.value === 'saving') return 'SAVING…'
  if (saveState.value === 'saved') return 'SAVED'
  if (saveState.value === 'error') return 'SAVE FAILED'
  return 'LOCAL CONFIG'
})

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname)
    )
  } catch {
    return false
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function hydrate(): Promise<void> {
  const bridge = window.ditto?.webSearch
  if (!bridge) return
  try {
    const next = await bridge.get()
    applying = true
    try {
      Object.assign(config, next)
      maxResultsDraft.value = String(next.maxResults)
      timeoutDraft.value = String(Math.round(next.timeoutMs / 1000))
      cacheDraft.value = String(next.cacheTtlMinutes)
      fetchDraft.value = String(next.fetchMaxChars)
      await nextTick()
    } finally {
      applying = false
    }
    hydrated.value = true
  } catch (error) {
    saveError.value = errorMessage(error)
  }
}

function scheduleSave(): void {
  if (!hydrated.value || applying) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void saveNow()
  }, 500)
}

async function saveNow(): Promise<void> {
  if (!hydrated.value) return
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  const bridge = window.ditto?.webSearch
  if (!bridge) return
  saveState.value = 'saving'
  try {
    const next = await bridge.update(
      JSON.parse(JSON.stringify(config)) as WebSearchConfig
    )
    applying = true
    try {
      Object.assign(config, next)
      await nextTick()
    } finally {
      applying = false
    }
    saveState.value = 'saved'
    saveError.value = ''
    if (savedTimer) clearTimeout(savedTimer)
    savedTimer = setTimeout(() => {
      if (saveState.value === 'saved') saveState.value = 'idle'
    }, 1600)
  } catch (error) {
    saveState.value = 'error'
    saveError.value = errorMessage(error)
  }
}

function setProviderEnabled(id: WebSearchProviderId, enabled: boolean): void {
  if (enabled) {
    if (!config.providers.includes(id)) config.providers = [...config.providers, id]
    return
  }
  const next = config.providers.filter((provider) => provider !== id)
  // Keep at least one provider enabled; the chain cannot be empty.
  if (next.length > 0) config.providers = next
}

function onBrowserToggle(event: Event): void {
  setProviderEnabled('browser', (event.target as HTMLInputElement).checked)
}

function onDeepSeekToggle(event: Event): void {
  setProviderEnabled('deepseek', (event.target as HTMLInputElement).checked)
}

function onPreferredChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  const id: WebSearchProviderId = value === 'deepseek' ? 'deepseek' : 'browser'
  const rest = config.providers.filter((provider) => provider !== id)
  config.providers = [id, ...rest]
}

function onFallbackChange(event: Event): void {
  const enabled = (event.target as HTMLInputElement).checked
  const first = preferred.value
  const other: WebSearchProviderId = first === 'browser' ? 'deepseek' : 'browser'
  config.providers = enabled ? [first, other] : [first]
}

function onProxyModeChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  config.proxy.mode =
    value === 'manual' ? 'manual' : value === 'direct' ? 'direct' : 'system'
}

function onEngineChange(event: Event): void {
  config.engine = (event.target as HTMLSelectElement).value as WebSearchEngine
}

function commitNumbers(): void {
  const maxResults = clamp(Number(maxResultsDraft.value) || 6, 1, 10)
  const timeout = clamp(Number(timeoutDraft.value) || 12, 4, 30)
  const cacheTtl = clamp(Number(cacheDraft.value) || 0, 0, 120)
  const fetchChars = clamp(Number(fetchDraft.value) || 20_000, 2_000, 80_000)
  maxResultsDraft.value = String(maxResults)
  timeoutDraft.value = String(timeout)
  cacheDraft.value = String(cacheTtl)
  fetchDraft.value = String(fetchChars)
  config.maxResults = maxResults
  config.timeoutMs = timeout * 1000
  config.cacheTtlMinutes = cacheTtl
  config.fetchMaxChars = fetchChars
}

async function runTest(): Promise<void> {
  const value = query.value.trim()
  if (!value || testing.value || proxyUrlInvalid.value || !config.enabled) return
  commitNumbers()
  testing.value = true
  outcome.value = null
  testError.value = ''
  try {
    await saveNow()
    outcome.value = await window.ditto!.webSearch.test(value)
  } catch (error) {
    testError.value = errorMessage(error)
  } finally {
    testing.value = false
  }
}

function openResult(url: string): void {
  void window.ditto?.shell.openExternal(url)
}

watch(config, scheduleSave, { deep: true })

onMounted(() => {
  void hydrate()
})

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer)
  if (savedTimer) clearTimeout(savedTimer)
  if (hydrated.value) {
    commitNumbers()
    void saveNow()
  }
})
</script>

<template>
  <section class="web-search-page">
    <div class="web-search-page__inner">
      <header class="web-search-page__head">
        <div class="web-search-page__kicker">
          <span class="web-search-page__index">03</span>
          <span>TOOL LAYER</span>
          <span class="web-search-page__sep">/</span>
          <span class="web-search-page__muted">WEB SEARCH</span>
        </div>
        <div class="web-search-page__row">
          <div class="web-search-page__copy">
            <h1>网页搜索<span>WEB SEARCH</span></h1>
            <p>
              工具层对象，输出 <code>web_search</code> / <code>web_fetch</code> 两个 AI
              工具；本地浏览器与 DeepSeek 都是可选的 provider，AI 会话、MCP 和后续 Hot
              资讯共用同一个服务，不依赖任何 AI Provider 的 key。
            </p>
          </div>
          <div class="web-search-page__stats">
            <div class="web-search-page__stat">
              <span>PROVIDERS</span>
              <strong>{{ enabledCount }}</strong>
            </div>
            <div class="web-search-page__stat">
              <span>PREFERRED</span>
              <strong class="is-small">{{ preferredLabel }}</strong>
            </div>
            <div class="web-search-page__stat">
              <span>TOOLS</span>
              <strong>02</strong>
            </div>
          </div>
        </div>
      </header>

      <UiPanel class="web-search-page__panel">
        <div class="web-search-page__section-head">
          <div>
            <span class="web-search-page__label">PROXY</span>
            <span class="web-search-page__hint">shared by LOCAL BROWSER and DEEPSEEK</span>
          </div>
        </div>
        <div class="web-search-page__grid">
          <label class="web-search-page__field">
            <span>MODE</span>
            <UiSelect :value="config.proxy.mode" @change="onProxyModeChange">
              <option value="system">SYSTEM</option>
              <option value="direct">DIRECT</option>
              <option value="manual">MANUAL</option>
            </UiSelect>
          </label>
          <label class="web-search-page__field">
            <span>PROXY URL</span>
            <UiInput
              :model-value="config.proxy.url"
              mono
              :disabled="config.proxy.mode !== 'manual'"
              placeholder="http://127.0.0.1:7890"
              @update:model-value="(value) => (config.proxy.url = value)"
            />
          </label>
          <label class="web-search-page__field web-search-page__field--wide">
            <span>BYPASS</span>
            <UiInput
              :model-value="config.proxy.bypass"
              mono
              :disabled="config.proxy.mode !== 'manual'"
              placeholder="localhost,127.0.0.1"
              @update:model-value="(value) => (config.proxy.bypass = value)"
            />
          </label>
        </div>
        <p v-if="proxyUrlInvalid" class="web-search-page__error">
          MANUAL needs an http(s) or socks proxy URL, e.g. http://127.0.0.1:7890.
        </p>
        <p class="web-search-page__note">
          SYSTEM follows the OS proxy; DIRECT bypasses it; MANUAL applies the same proxy to the
          hidden browser and DeepSeek fetches. Credentials in the URL are not supported.
        </p>
      </UiPanel>

      <UiPanel class="web-search-page__panel">
        <div class="web-search-page__section-head">
          <div>
            <span class="web-search-page__label">LOCAL BROWSER</span>
            <span class="web-search-page__hint">dedicated hidden Chromium · no AI key</span>
          </div>
          <label class="web-search-page__toggle">
            <input type="checkbox" :checked="browserEnabled" @change="onBrowserToggle" />
            <span>{{ browserEnabled ? 'ENABLED' : 'DISABLED' }}</span>
          </label>
        </div>
        <div class="web-search-page__grid">
          <label class="web-search-page__field">
            <span>ENGINE</span>
            <UiSelect
              :value="config.engine"
              :disabled="!browserEnabled"
              @change="onEngineChange"
            >
              <option v-for="item in WEB_SEARCH_ENGINES" :key="item" :value="item">
                {{ item.toUpperCase() }}
              </option>
            </UiSelect>
          </label>
          <label class="web-search-page__toggle web-search-page__toggle--inline">
            <input
              type="checkbox"
              :checked="config.visible"
              :disabled="!browserEnabled"
              @change="config.visible = ($event.target as HTMLInputElement).checked"
            />
            <span>SHOW BROWSER WINDOW</span>
          </label>
        </div>
        <p class="web-search-page__note">
          每个搜索独占一个隐藏窗口；cookie / consent 保存在独立
          <code>persist:ditto-search</code> 分区。验证码时打开窗口手动处理。
        </p>
      </UiPanel>

      <UiPanel class="web-search-page__panel">
        <div class="web-search-page__section-head">
          <div>
            <span class="web-search-page__label">DEEPSEEK SEARCH</span>
            <span class="web-search-page__hint">optional · independent credentials</span>
          </div>
          <label class="web-search-page__toggle">
            <input type="checkbox" :checked="deepseekEnabled" @change="onDeepSeekToggle" />
            <span>{{ deepseekEnabled ? 'ENABLED' : 'DISABLED' }}</span>
          </label>
        </div>
        <div class="web-search-page__grid">
          <label class="web-search-page__field">
            <span>BASE URL</span>
            <UiInput
              :model-value="config.deepseek.baseUrl"
              mono
              :disabled="!deepseekEnabled"
              @update:model-value="(value) => (config.deepseek.baseUrl = value)"
            />
            <span v-if="baseUrlInvalid" class="web-search-page__error">
              Must be an absolute http(s) URL.
            </span>
          </label>
          <label class="web-search-page__field">
            <span>API KEY</span>
            <span class="web-search-page__with-button">
              <UiInput
                :model-value="config.deepseek.apiKey"
                :type="showKey ? 'text' : 'password'"
                mono
                :disabled="!deepseekEnabled"
                placeholder="sk-…"
                @update:model-value="(value) => (config.deepseek.apiKey = value)"
              />
              <UiButton size="xs" :disabled="!deepseekEnabled" @click="showKey = !showKey">
                {{ showKey ? 'HIDE' : 'SHOW' }}
              </UiButton>
            </span>
          </label>
        </div>
        <p class="web-search-page__note">
          与 AI Console 的 DeepSeek chat key 完全独立，可以填不同的 key（也可以相同）。旧配置升级时只继承一次。
        </p>
      </UiPanel>

      <UiPanel class="web-search-page__panel">
        <div class="web-search-page__section-head">
          <div>
            <span class="web-search-page__label">CHAIN &amp; LIMITS</span>
            <span class="web-search-page__hint">{{ saveLabel }}</span>
          </div>
        </div>
        <div class="web-search-page__grid">
          <label class="web-search-page__field">
            <span>PREFERRED PROVIDER</span>
            <UiSelect :value="preferred" @change="onPreferredChange">
              <option value="browser">LOCAL BROWSER</option>
              <option value="deepseek">DEEPSEEK</option>
            </UiSelect>
          </label>
          <label class="web-search-page__toggle web-search-page__toggle--inline">
            <input type="checkbox" :checked="hasFallback" @change="onFallbackChange" />
            <span>FALLBACK PROVIDER</span>
          </label>
          <label class="web-search-page__toggle web-search-page__toggle--inline">
            <input
              type="checkbox"
              :checked="config.enabled"
              @change="config.enabled = ($event.target as HTMLInputElement).checked"
            />
            <span>TOOL ENABLED</span>
          </label>
          <label class="web-search-page__field">
            <span>MAX RESULTS</span>
            <UiInput
              v-model="maxResultsDraft"
              type="number"
              mono
              @change="commitNumbers"
            />
          </label>
          <label class="web-search-page__field">
            <span>TIMEOUT (SECONDS)</span>
            <UiInput v-model="timeoutDraft" type="number" mono @change="commitNumbers" />
          </label>
          <label class="web-search-page__field">
            <span>CACHE TTL (MINUTES)</span>
            <UiInput v-model="cacheDraft" type="number" mono @change="commitNumbers" />
          </label>
          <label class="web-search-page__field">
            <span>FETCH MAX CHARS</span>
            <UiInput v-model="fetchDraft" type="number" mono @change="commitNumbers" />
          </label>
        </div>
        <p class="web-search-page__note">
          <code>site:</code> / <code>-site:</code> / 引号会原样传给 provider；带操作符或事实类查询优先
          DeepSeek，浏览器结果会做 host / 版本号 / 事实数字 / 覆盖率校验。
        </p>
        <p v-if="saveError" class="web-search-page__error">{{ saveError }}</p>
      </UiPanel>

      <UiPanel class="web-search-page__panel">
        <div class="web-search-page__section-head">
          <div>
            <span class="web-search-page__label">TEST</span>
            <span class="web-search-page__hint">
              {{ testing ? 'SEARCHING' : 'runs the configured chain' }}
            </span>
          </div>
        </div>
        <div class="web-search-page__test">
          <UiInput
            v-model="query"
            mono
            placeholder="site:doc.rust-lang.org ownership"
            @keyup.enter="runTest"
          />
          <UiButton
            variant="primary"
            :disabled="testing || !query.trim() || !config.enabled || proxyUrlInvalid"
            @click="runTest"
          >
            {{ testing ? 'SEARCHING…' : 'TEST SEARCH' }}
          </UiButton>
        </div>
        <p v-if="testError" class="web-search-page__error">{{ testError }}</p>
        <p
          v-if="outcome"
          class="web-search-page__note"
          :data-state="outcome.ok ? 'ok' : 'error'"
        >
          <template v-if="outcome.ok">
            {{ outcome.provider?.toUpperCase() }} · {{ outcome.results.length }} RESULTS
            <template v-if="outcome.engine"> · {{ outcome.engine.toUpperCase() }}</template>
            <template v-if="outcome.cached"> · CACHED</template>
          </template>
          <template v-else>{{ outcome.error }}</template>
        </p>
        <ul v-if="outcome?.attempts.length" class="web-search-page__attempts">
          <li v-for="attempt in outcome.attempts" :key="`${attempt.provider}-${attempt.error}`">
            <strong>{{ attempt.provider.toUpperCase() }}</strong>
            <span>{{ attempt.error }}</span>
          </li>
        </ul>
        <ul v-if="outcome?.ok" class="web-search-page__results">
          <li v-for="item in outcome.results" :key="item.url">
            <a :href="item.url" @click.prevent="openResult(item.url)">{{ item.title }}</a>
            <span class="web-search-page__url">{{ item.url }}</span>
            <span v-if="item.snippet" class="web-search-page__snippet">{{ item.snippet }}</span>
          </li>
        </ul>
      </UiPanel>

      <footer class="web-search-page__foot">
        <span>TOOL LAYER / WEB SEARCH · LOCAL + OPTIONAL DEEPSEEK</span>
        <span>OUTPUTS web_search / web_fetch · SHARED WITH HOT NEWS</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.web-search-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow-y: auto;
}

.web-search-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.web-search-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--text-faint);
}

.web-search-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.web-search-page__sep {
  color: var(--line-strong);
}

.web-search-page__muted {
  color: var(--text-faint);
}

.web-search-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.web-search-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.web-search-page h1 {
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

.web-search-page h1 span {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--text-faint);
}

.web-search-page p {
  max-width: 80ch;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.web-search-page code {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.web-search-page__stats {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  flex: 0 0 auto;
}

.web-search-page__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
}

.web-search-page__stat span {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.web-search-page__stat strong {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  color: var(--text);
}

.web-search-page__stat strong.is-small {
  font-size: 11px;
  letter-spacing: 0.06em;
}

.web-search-page__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.web-search-page__section-head {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
}

.web-search-page__label {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--text);
}

.web-search-page__hint {
  margin-left: 10px;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--text-faint);
}

.web-search-page__grid {
  display: grid;
  gap: 12px 18px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.web-search-page__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.web-search-page__field--wide {
  grid-column: 1 / -1;
}

.web-search-page__field > span:first-child {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.web-search-page__field :deep(.ui-input),
.web-search-page__field :deep(.ui-select) {
  width: 100%;
}

.web-search-page__with-button,
.web-search-page__test {
  display: flex;
  gap: 8px;
  align-items: center;
}

.web-search-page__with-button :deep(.ui-input),
.web-search-page__test :deep(.ui-input) {
  flex: 1 1 auto;
  min-width: 0;
}

.web-search-page__toggle {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--text-muted);
  cursor: pointer;
}

.web-search-page__toggle--inline {
  align-self: end;
  padding-bottom: 8px;
}

.web-search-page__toggle input {
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: var(--accent);
}

.web-search-page__note {
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-faint);
}

.web-search-page__note[data-state='ok'] {
  color: var(--accent);
}

.web-search-page__note[data-state='error'],
.web-search-page__error {
  color: var(--danger, var(--accent));
}

.web-search-page__error {
  font-family: var(--font-mono);
  font-size: 10px;
}

.web-search-page__attempts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.web-search-page__attempts li {
  display: flex;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.5;
  color: var(--text-faint);
}

.web-search-page__attempts strong {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-weight: 500;
}

.web-search-page__results {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 320px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.web-search-page__results li {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border: 1px solid var(--line-soft);
  background: var(--surface-sunken, var(--surface));
}

.web-search-page__results a {
  overflow: hidden;
  color: var(--text);
  font-size: 12px;
  line-height: 1.4;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.web-search-page__results a:hover {
  color: var(--accent);
}

.web-search-page__url {
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--text-faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.web-search-page__snippet {
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.5;
  color: var(--text-faint);
}

.web-search-page__foot {
  display: flex;
  gap: 12px;
  justify-content: space-between;
  padding-top: 6px;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}

@media (max-width: 920px) {
  .web-search-page__row {
    flex-direction: column;
    align-items: flex-start;
  }

  .web-search-page__stats {
    align-items: flex-start;
  }

  .web-search-page__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
