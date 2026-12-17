<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Eye, MousePointerClick } from '@lucide/vue'
import {
  GENERAL_TOOLBAR_ACTIONS,
  GENERAL_TOOLBAR_FONT_DEFAULT,
  GENERAL_TOOLBAR_FONT_MAX,
  GENERAL_TOOLBAR_FONT_MIN,
  GENERAL_TOOLBAR_TRIGGERS,
  type GeneralToolbarAppearance,
  type GeneralToolbarConfig,
  type GeneralToolbarState,
  type GeneralToolbarTrigger
} from '@shared/general-toolbar'
import UiRange from '@renderer/ui/UiRange.vue'

const TRIGGER_COPY: Record<GeneralToolbarTrigger, { label: string; zh: string; body: string }> = {
  auto: {
    label: 'AUTO',
    zh: '选中即弹出',
    body: '在任意应用松开鼠标完成选择后立即显示。'
  },
  'double-click': {
    label: 'DOUBLE CLICK',
    zh: '双击弹出',
    body: '只有双击选词才显示，避免拖选大段文字时打扰。'
  },
  hotkey: {
    label: 'HOTKEY',
    zh: '仅快捷键',
    body: '选中后按全局快捷键，才读取当前选区并显示。'
  }
}

const router = useRouter()
const state = ref<GeneralToolbarState | null>(null)
const hotkeyDraft = ref('')
const excludedDraft = ref('')
const fontDraft = ref(GENERAL_TOOLBAR_FONT_DEFAULT)
const explainDraft = ref('')
const webSearchProxy = ref<{ mode: string; url: string; engine: string } | null>(null)
const previewing = ref(false)
const notice = ref('')
const TONES: GeneralToolbarAppearance['tone'][] = ['dark', 'light']
const FONT_MIN = GENERAL_TOOLBAR_FONT_MIN
const FONT_MAX = GENERAL_TOOLBAR_FONT_MAX
let noticeTimer: ReturnType<typeof setTimeout> | null = null
let fontTimer: ReturnType<typeof setTimeout> | null = null

const config = computed(() => state.value?.config ?? null)

const statusLabel = computed(() => {
  const current = state.value
  if (!current) return 'LOADING'
  if (!current.config.enabled) return 'DISABLED'
  if (!current.available) return 'UNAVAILABLE'
  if (current.error) return 'ERROR'
  if (current.running) return 'MONITORING'
  return 'IDLE'
})

const sourceLabels = computed(() => {
  const current = state.value
  if (!current?.running) return 'NOT RUNNING'
  return current.config.trigger === 'hotkey' ? 'PASSIVE · HOTKEY' : 'ACTIVE'
})

const searchProxyLabel = computed(() => {
  const proxy = webSearchProxy.value
  if (!proxy) return 'UNKNOWN'
  const engine = proxy.engine ? proxy.engine.toUpperCase() : 'WEB SEARCH'
  if (proxy.mode === 'manual') return `${engine} · MANUAL ${proxy.url || '（未填写）'}`
  return `${engine} · ${proxy.mode.toUpperCase()}`
})

function openWebSearch(): void {
  void router.push('/tools/web-search')
}

function flash(message: string): void {
  notice.value = message
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = ''
    noticeTimer = null
  }, 3200)
}

async function refresh(): Promise<void> {
  const next = await window.ditto?.generalToolbar.state()
  if (!next) return
  state.value = next
  hotkeyDraft.value = next.config.hotkey
  excludedDraft.value = next.config.excludedPrograms.join('\n')
  fontDraft.value = next.config.appearance.fontSize
  explainDraft.value = next.config.explainPrompt
  const web = await window.ditto?.webSearch.get().catch(() => null)
  if (web) {
    webSearchProxy.value = { mode: web.proxy.mode, url: web.proxy.url, engine: web.engine }
  }
}

async function patch(next: Partial<GeneralToolbarConfig>): Promise<void> {
  const bridge = window.ditto?.generalToolbar
  if (!bridge) return
  const updated = await bridge.updateConfig(next)
  state.value = updated
  hotkeyDraft.value = updated.config.hotkey
  excludedDraft.value = updated.config.excludedPrograms.join('\n')
  fontDraft.value = updated.config.appearance.fontSize
  explainDraft.value = updated.config.explainPrompt
}

function toggleEnabled(event: Event): void {
  void patch({ enabled: (event.target as HTMLInputElement).checked })
}

function patchAppearance(next: Partial<GeneralToolbarAppearance>): void {
  const appearance = config.value?.appearance
  if (!appearance) return
  void patch({ appearance: { ...appearance, ...next } })
}

function toggleFollowTheme(event: Event): void {
  patchAppearance({ followTheme: (event.target as HTMLInputElement).checked })
}

function chooseTone(tone: GeneralToolbarAppearance['tone']): void {
  patchAppearance({ tone })
}

/**
 * The slider writes immediately in the UI, but only persists after a short
 * pause so dragging does not rewrite the config on every pixel.
 */
function setFontSize(value: number): void {
  fontDraft.value = value
  if (fontTimer) clearTimeout(fontTimer)
  fontTimer = setTimeout(() => {
    fontTimer = null
    void commitFontSize(value)
  }, 220)
}

async function commitFontSize(value: number): Promise<void> {
  const appearance = config.value?.appearance
  if (!appearance || appearance.fontSize === value) return
  await patch({ appearance: { ...appearance, fontSize: value } })
  flash(`FONT SIZE → ${value}px`)
}

function toggleInApp(event: Event): void {
  void patch({ inAppEnabled: (event.target as HTMLInputElement).checked })
}

function toggleClipboard(event: Event): void {
  void patch({ clipboardFallback: (event.target as HTMLInputElement).checked })
}

function chooseTrigger(trigger: GeneralToolbarTrigger): void {
  void patch({ trigger })
}

async function applyHotkey(): Promise<void> {
  const value = hotkeyDraft.value.trim()
  if (!value || value === config.value?.hotkey) return
  await patch({ hotkey: value })
  flash(`HOTKEY → ${value}`)
}

async function applyExplainPrompt(): Promise<void> {
  const value = explainDraft.value.trim()
  if (value === config.value?.explainPrompt) return
  await patch({ explainPrompt: value })
  flash('EXPLAIN PROMPT SAVED')
}

async function applyExcluded(): Promise<void> {  const list = excludedDraft.value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  await patch({ excludedPrograms: list })
  flash(list.length ? `${list.length} EXCLUDED PROGRAM(S)` : 'EXCLUSION LIST CLEARED')
}

async function preview(): Promise<void> {
  if (!config.value?.enabled) {
    flash('ENABLE THE TOOLBAR FIRST')
    return
  }
  if (fontTimer) {
    clearTimeout(fontTimer)
    fontTimer = null
    await commitFontSize(fontDraft.value)
  }
  previewing.value = true
  await window.ditto?.generalToolbar.preview()
  setTimeout(() => {
    previewing.value = false
  }, 600)
}

onMounted(() => {
  void refresh()
})

onBeforeUnmount(() => {
  if (fontTimer) clearTimeout(fontTimer)
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <section class="settings-panel">
    <header class="settings-panel__head">
      <div>
        <span class="settings-panel__kicker">
          <MousePointerClick :size="12" :stroke-width="1.6" />
          TOOLS / GENERAL TOOLBAR
        </span>
        <h2>划词工具栏<span>GENERAL TOOLBAR</span></h2>
        <p>
          在任意应用中选中文字后弹出一条紧凑的动作栏。本轮只跑通「选中 → 唤起 → 动作 → 结果」的框架：
          复制会真的写入剪贴板，翻译 / 解释 / 搜索 / 保存会打开一个可拖拽、自动钉住的结果窗口（内容为占位）。
        </p>
      </div>
      <span class="settings-panel__meta">{{ statusLabel }}</span>
    </header>

    <div class="settings-panel__body">
      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Status</h3>
            <small>原生取词钩子、窗口与全局快捷键的当前状态。</small>
          </div>
          <span class="settings-panel__meta">{{ sourceLabels }}</span>
        </header>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Enable General Toolbar</strong>
            <small>关闭时不启动原生钩子，也不创建弹窗窗口。</small>
          </div>
          <label class="gt-check">
            <input type="checkbox" :checked="config?.enabled ?? false" @change="toggleEnabled" />
            <span>{{ config?.enabled ? 'ON' : 'OFF' }}</span>
          </label>
        </div>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Preview</strong>
            <small>在鼠标位置显示一次工具栏（使用示例文字，便于验收外观）。</small>
          </div>
          <button type="button" class="settings-button" :disabled="!config?.enabled || previewing" @click="preview">
            <Eye :size="12" :stroke-width="1.7" />
            PREVIEW
          </button>
        </div>

        <p v-if="state?.error" class="settings-note gt-error">{{ state.error }}</p>
        <p v-else-if="state && !state.available" class="settings-note">
          当前平台没有可用的 selection-hook 预编译二进制；工具栏只能在 Ditto 窗口内生效。
        </p>
        <p v-if="notice" class="settings-note">{{ notice }}</p>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Appearance</h3>
            <small>默认使用工具栏自己的中性配色，不跟随 Ditto 主题（与 Message Box 一致）。</small>
          </div>
        </header>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Follow app theme</strong>
            <small>打开后胶囊栏与结果卡改用当前主题的 surface / text / accent token。</small>
          </div>
          <label class="gt-check">
            <input
              type="checkbox"
              :checked="config?.appearance.followTheme ?? false"
              @change="toggleFollowTheme"
            />
            <span>{{ config?.appearance.followTheme ? 'ON' : 'OFF' }}</span>
          </label>
        </div>

        <div v-if="config && !config.appearance.followTheme" class="settings-row">
          <div class="settings-row__copy">
            <strong>Tone</strong>
            <small>独立配色下的明暗；深色更适合压在网页与文档上。</small>
          </div>
          <div class="gt-tone">
            <button
              v-for="tone in TONES"
              :key="tone"
              type="button"
              class="settings-button"
              :class="{ 'is-primary': config.appearance.tone === tone }"
              @click="chooseTone(tone)"
            >
              {{ tone.toUpperCase() }}
            </button>
          </div>
        </div>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Font size</strong>
            <small>工具栏与结果窗口一起缩放：字号越大越易读，胶囊也越占横向空间。</small>
          </div>
          <div class="gt-font">
            <UiRange
              :model-value="fontDraft"
              :min="FONT_MIN"
              :max="FONT_MAX"
              :step="1"
              width="md"
              aria-label="工具栏字号"
              @update:model-value="setFontSize"
            />
            <span class="gt-font__value">{{ fontDraft }}px</span>
          </div>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Explain</h3>
            <small>「解释」动作打开的独立 AI 窗口使用的系统提示词；留空时使用内置默认。</small>
          </div>
        </header>

        <div class="gt-field">
          <span>SYSTEM PROMPT</span>
          <textarea
            v-model="explainDraft"
            rows="4"
            spellcheck="false"
            placeholder="你是 Ditto 的划词解释助手……"
            @blur="applyExplainPrompt"
          />
          <small>
            保存后下一次「解释」生效。窗口内可以继续追问、切换 Provider / 模型，或用 ↻ 新建会话（不提供历史会话切换）。
          </small>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Search</h3>
            <small>「搜索」用 Electron 内置 Chromium 打开结果页，引擎与代理跟随 Web Search 设置。</small>
          </div>
        </header>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Proxy</strong>
            <small>{{ searchProxyLabel }}</small>
          </div>
          <button type="button" class="settings-button" @click="openWebSearch">
            WEB SEARCH 设置
          </button>
        </div>
        <p class="settings-note">
          在 Web Search → PROXY 选择 SYSTEM / DIRECT / MANUAL；访问不了 Google 时用 MANUAL 填
          http://127.0.0.1:7890 之类的代理。搜索窗口与 Web Search 共用同一个会话，保存后下一次
          「搜索」生效。
        </p>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Trigger</h3>
            <small>什么时候弹出。系统级选区由原生钩子给出，Ditto 内部选区走 DOM。</small>
          </div>
        </header>

        <div class="settings-grid settings-grid--three">
          <button
            v-for="trigger in GENERAL_TOOLBAR_TRIGGERS"
            :key="trigger"
            type="button"
            class="settings-card gt-trigger"
            :class="{ 'is-active': config?.trigger === trigger }"
            @click="chooseTrigger(trigger)"
          >
            <span class="gt-trigger__label">{{ TRIGGER_COPY[trigger].label }}</span>
            <strong>{{ TRIGGER_COPY[trigger].zh }}</strong>
            <small>{{ TRIGGER_COPY[trigger].body }}</small>
          </button>
        </div>

        <div v-if="config?.trigger === 'hotkey'" class="settings-row gt-hotkey">
          <div class="settings-row__copy">
            <strong>Global shortcut</strong>
            <small>Electron accelerator，例如 CommandOrControl+Shift+D。</small>
          </div>
          <div class="settings-field gt-hotkey__field">
            <input v-model="hotkeyDraft" type="text" spellcheck="false" @keyup.enter="applyHotkey" />
            <button type="button" class="settings-button" @click="applyHotkey">APPLY</button>
          </div>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Sources</h3>
            <small>Ditto 内部选区、剪贴板兜底与按程序排除。</small>
          </div>
        </header>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Ditto windows</strong>
            <small>在 Notes、AI 对话等 Ditto 窗口内选中文字也显示工具栏。</small>
          </div>
          <label class="gt-check">
            <input type="checkbox" :checked="config?.inAppEnabled ?? false" @change="toggleInApp" />
            <span>{{ config?.inAppEnabled ? 'ON' : 'OFF' }}</span>
          </label>
        </div>

        <div class="settings-row">
          <div class="settings-row__copy">
            <strong>Clipboard fallback</strong>
            <small>
              UIA 取不到选区时模拟 Ctrl+C，并临时保存 / 清空 / 恢复剪贴板。默认关闭：截图等
              剪贴板写入恰好发生在恢复窗口内时，会被旧内容覆盖，导致截图没有进入剪贴板。
            </small>
          </div>
          <label class="gt-check">
            <input
              type="checkbox"
              :checked="config?.clipboardFallback ?? false"
              @change="toggleClipboard"
            />
            <span>{{ config?.clipboardFallback ? 'ON' : 'OFF' }}</span>
          </label>
        </div>

        <div class="gt-field">
          <span>EXCLUDED PROGRAMS</span>
          <textarea
            v-model="excludedDraft"
            rows="3"
            spellcheck="false"
            placeholder="每行一个程序名，例如 chrome / Code / WeChat"
            @blur="applyExcluded"
          />
          <small>程序名匹配原生钩子报告的进程名；为空表示不排除任何程序。</small>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Actions</h3>
            <small>动作集合是扩展点；真实 provider 接入后替换占位结果。</small>
          </div>
        </header>
        <div class="gt-actions">
          <article v-for="action in GENERAL_TOOLBAR_ACTIONS" :key="action.id" class="settings-card gt-action">
            <div class="gt-action__head">
              <span>{{ action.label }}</span>
              <span class="gt-action__badge" :class="{ 'is-real': !action.fake }">
                {{ action.fake ? 'PLACEHOLDER' : 'LIVE' }}
              </span>
            </div>
            <strong>{{ action.zh }}</strong>
            <small>
              {{
                action.id === 'copy'
                  ? '把选区写入剪贴板。'
                  : '打开钉住的结果窗口，内容标明为占位。'
              }}
            </small>
          </article>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.gt-check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  cursor: pointer;
}

.gt-check input {
  width: 14px;
  height: 14px;
  accent-color: var(--accent);
  cursor: pointer;
}

.gt-trigger {
  gap: 6px;
}

.gt-tone {
  display: flex;
  gap: 6px;
}

.gt-font {
  display: flex;
  align-items: center;
  gap: 10px;
}

.gt-font__value {
  width: 34px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: right;
}

.gt-trigger__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.1em;
}

.gt-hotkey {
  padding-top: 4px;
}

.gt-hotkey__field {
  display: flex;
  gap: 8px;
  align-items: center;
}

.gt-hotkey__field input {
  width: 220px;
}

.gt-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 12px;
}

.gt-field > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.1em;
}

.gt-field textarea {
  width: 100%;
  min-height: 64px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.5;
  resize: vertical;
}

.gt-field textarea:focus {
  border-color: var(--accent);
  outline: none;
}

.gt-field small {
  color: var(--text-faint);
  font-size: 10.5px;
}

.gt-actions {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 10px;
}

.gt-action {
  gap: 5px;
}

.gt-action__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.09em;
}

.gt-action__badge {
  padding: 1px 5px;
  border: 1px solid var(--line);
  border-radius: 3px;
  font-size: 8.5px;
  letter-spacing: 0.08em;
}

.gt-action__badge.is-real {
  border-color: color-mix(in srgb, var(--success) 45%, var(--line));
  color: var(--success);
}

.gt-error {
  color: var(--danger);
}
</style>
