<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  createDefaultTranslateConfig,
  translateIsConfigured,
  translatePairLabel,
  type TranslateConfig,
  type TranslateOutcome
} from '@shared/translate'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'

const config = reactive<TranslateConfig>(createDefaultTranslateConfig())
const hydrated = ref(false)
const saving = ref(false)
const saveState = ref<'idle' | 'saved' | 'error'>('idle')
const saveError = ref('')
const showKey = ref(false)

const testText = ref('Hello, world. 你好，世界。')
const testing = ref(false)
const outcome = ref<TranslateOutcome | null>(null)

const configured = computed(() => translateIsConfigured(config))
const statusLabel = computed(() => (configured.value ? 'CONFIGURED' : 'NOT CONFIGURED'))
const pairLabel = computed(() => translatePairLabel(outcome.value?.direction ?? null))

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function hydrate(): Promise<void> {
  const bridge = window.ditto?.translate
  if (!bridge) return
  try {
    Object.assign(config, await bridge.get())
    hydrated.value = true
  } catch (error) {
    saveError.value = errorMessage(error)
  }
}

async function save(): Promise<void> {
  const bridge = window.ditto?.translate
  if (!bridge) return
  saving.value = true
  try {
    const next = await bridge.update(JSON.parse(JSON.stringify(config)) as TranslateConfig)
    Object.assign(config, next)
    saveState.value = 'saved'
    saveError.value = ''
    setTimeout(() => {
      if (saveState.value === 'saved') saveState.value = 'idle'
    }, 2200)
  } catch (error) {
    saveState.value = 'error'
    saveError.value = errorMessage(error)
  } finally {
    saving.value = false
  }
}

async function runTest(): Promise<void> {
  const bridge = window.ditto?.translate
  if (!bridge) return
  testing.value = true
  try {
    outcome.value = await bridge.test(testText.value)
  } catch (error) {
    outcome.value = {
      ok: false,
      source: testText.value,
      translation: '',
      direction: null,
      chunks: 0,
      cached: false,
      error: errorMessage(error)
    }
  } finally {
    testing.value = false
  }
}

onMounted(() => {
  void hydrate()
})
</script>

<template>
  <section class="translate-page">
    <div class="translate-page__inner">
      <header class="translate-page__head">
        <div class="translate-page__kicker">
          <span class="translate-page__index">09</span>
          <span>TOOL LAYER</span>
          <span class="translate-page__sep">/</span>
          <span class="translate-page__muted">TRANSLATE</span>
        </div>
        <div class="translate-page__row">
          <div class="translate-page__copy">
            <h1>翻译<span>TRANSLATE</span></h1>
            <p>
              工具层对象，用你自己的百度翻译 APPID / 密钥调用标准版 API；划词工具栏的「翻译」
              动作走同一套服务。密钥只保存在本机 <code>userData/translate.json</code>，不会进入
              Workspace、导出包或云同步。
            </p>
          </div>
          <div class="translate-page__stats">
            <div class="translate-page__stat">
              <span>PROVIDER</span>
              <strong>BAIDU</strong>
            </div>
            <div class="translate-page__stat">
              <span>STATUS</span>
              <strong class="is-small" :data-ok="configured">{{ statusLabel }}</strong>
            </div>
            <div class="translate-page__stat">
              <span>LIMIT</span>
              <strong class="is-small">1 QPS</strong>
            </div>
          </div>
        </div>
      </header>

      <UiPanel class="translate-page__panel">
        <div class="translate-page__section-head">
          <div>
            <span class="translate-page__label">BAIDU TRANSLATE</span>
            <span class="translate-page__hint">标准版 · 免费额度 · 中英互译</span>
          </div>
          <span class="translate-page__save" :data-state="saveState">
            {{ saveState === 'saved' ? 'SAVED' : saveState === 'error' ? 'SAVE FAILED' : 'LOCAL CONFIG' }}
          </span>
        </div>

        <div class="translate-page__grid">
          <label class="translate-page__field">
            <span>APPID</span>
            <UiInput
              :model-value="config.appId"
              mono
              placeholder="百度翻译开放平台的 APPID"
              @update:model-value="(value) => (config.appId = value)"
            />
          </label>
          <label class="translate-page__field">
            <span>密钥 / SECRET KEY</span>
            <div class="translate-page__secret">
              <input
                class="ui-input"
                :type="showKey ? 'text' : 'password'"
                :value="config.secretKey"
                spellcheck="false"
                autocomplete="off"
                placeholder="百度翻译开放平台的密钥"
                @input="config.secretKey = ($event.target as HTMLInputElement).value"
              />
              <button type="button" class="translate-page__reveal" @click="showKey = !showKey">
                {{ showKey ? 'HIDE' : 'SHOW' }}
              </button>
            </div>
          </label>
        </div>

        <div class="translate-page__actions">
          <UiButton :disabled="saving || !hydrated" @click="save">
            {{ saving ? 'SAVING…' : 'SAVE CREDENTIALS' }}
          </UiButton>
          <span class="translate-page__note">
            免费版每月有字符额度、标准版限 1 QPS；长文本自动按 1800 字符分片，请求之间会等待约
            1.1 秒。额度用尽或密钥无效时，结果窗口会显示百度返回的错误码。
          </span>
        </div>
        <p v-if="saveError" class="translate-page__error">{{ saveError }}</p>
      </UiPanel>

      <UiPanel class="translate-page__panel">
        <div class="translate-page__section-head">
          <div>
            <span class="translate-page__label">TEST</span>
            <span class="translate-page__hint">走真实的百度翻译接口，消耗一次额度</span>
          </div>
        </div>
        <div class="translate-page__grid">
          <label class="translate-page__field translate-page__field--wide">
            <span>SOURCE TEXT</span>
            <UiInput
              :model-value="testText"
              placeholder="要翻译的文字"
              @update:model-value="(value) => (testText = value)"
            />
          </label>
        </div>
        <div class="translate-page__actions">
          <UiButton
            variant="primary"
            :disabled="testing || !configured || testText.trim() === ''"
            @click="runTest"
          >
            {{ testing ? 'TRANSLATING…' : 'TRANSLATE' }}
          </UiButton>
          <span v-if="!configured" class="translate-page__note">
            先保存 APPID 与密钥，才能测试。
          </span>
          <span v-else-if="outcome?.ok" class="translate-page__note">
            {{ pairLabel }} · {{ outcome.chunks }} 片 · {{ outcome.cached ? 'CACHED' : 'LIVE' }}
          </span>
        </div>

        <div v-if="outcome" class="translate-page__result" :data-ok="outcome.ok">
          <template v-if="outcome.ok">
            <div class="translate-page__result-label">译文</div>
            <p>{{ outcome.translation }}</p>
          </template>
          <template v-else>
            <div class="translate-page__result-label">错误</div>
            <p class="translate-page__result-error">{{ outcome.error }}</p>
          </template>
        </div>
      </UiPanel>
    </div>
  </section>
</template>

<style scoped>
.translate-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow-y: auto;
}

.translate-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.translate-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.translate-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.translate-page__sep {
  color: var(--line-strong);
}

.translate-page__muted {
  color: var(--text-faint);
}

.translate-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.translate-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.translate-page h1 {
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

.translate-page h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
}

.translate-page__copy p {
  max-width: 720px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.65;
}

.translate-page__copy code {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
}

.translate-page__stats {
  display: flex;
  gap: 22px;
}

.translate-page__stat {
  display: flex;
  flex-direction: column;
  gap: 3px;
  align-items: flex-end;
}

.translate-page__stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.translate-page__stat strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 600;
}

.translate-page__stat strong.is-small {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.06em;
}

.translate-page__stat strong.is-small[data-ok='true'] {
  color: var(--success);
}

.translate-page__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
}

.translate-page__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.translate-page__label {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.translate-page__hint {
  margin-left: 10px;
  color: var(--text-faint);
  font-size: 11px;
}

.translate-page__save {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.translate-page__save[data-state='saved'] {
  color: var(--success);
}

.translate-page__save[data-state='error'] {
  color: var(--danger);
}

.translate-page__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.translate-page__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.translate-page__field--wide {
  grid-column: 1 / -1;
}

.translate-page__field > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.translate-page__secret {
  display: flex;
  gap: 8px;
  align-items: center;
}

.translate-page__secret .ui-input {
  flex: 1;
  min-width: 0;
}

.translate-page__reveal {
  padding: 0 8px;
  height: 32px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  cursor: pointer;
}

.translate-page__reveal:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.translate-page__actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.translate-page__note {
  color: var(--text-faint);
  font-size: 11.5px;
  line-height: 1.55;
}

.translate-page__error {
  margin: 0;
  color: var(--danger);
  font-size: 12px;
}

.translate-page__result {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-card);
  background: var(--bg);
}

.translate-page__result[data-ok='false'] {
  border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
}

.translate-page__result-label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.translate-page__result p {
  margin: 0;
  color: var(--text-soft);
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  user-select: text;
}

.translate-page__result-error {
  color: var(--danger) !important;
}
</style>
