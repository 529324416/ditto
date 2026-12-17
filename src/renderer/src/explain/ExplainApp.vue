<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AI_PROVIDERS, type AiConfig, type AiModelInfo, type AiProviderId } from '@shared/ai'
import type { AiChatEvent } from '@shared/ai-chat'
import {
  GENERAL_TOOLBAR_EXPLAIN_PROMPT_DEFAULT,
  type GeneralToolbarAppearance,
  type GeneralToolbarConfig
} from '@shared/general-toolbar'
import { renderAssistantMarkdown } from '@renderer/features/ai/chat/markdown'

const EXPLAIN_CONFIGURE_NAME = '划词解释'
const FALLBACK_APPEARANCE: GeneralToolbarAppearance = {
  followTheme: false,
  tone: 'dark',
  fontSize: 13
}

interface ChatLine {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const config = ref<GeneralToolbarConfig | null>(null)
const lines = ref<ChatLine[]>([])
const streaming = ref('')
const waiting = ref(false)
const running = ref(false)
const error = ref('')
const sessionId = ref('')
const providerId = ref<AiProviderId>('deepseek')
const model = ref('')
const models = ref<AiModelInfo[]>([])
const source = ref('')
const draft = ref('')
const body = ref<HTMLElement | null>(null)
const draftEl = ref<HTMLTextAreaElement | null>(null)
const openMenu = ref<'provider' | 'model' | null>(null)
const expectInitialUser = ref(false)
let chatListener: (() => void) | null = null
let explainListener: (() => void) | null = null
let lineSequence = 0
let explainSequence = 0

const appearance = computed<GeneralToolbarAppearance>(
  () => config.value?.appearance ?? FALLBACK_APPEARANCE
)
const providerLabel = computed(
  () => AI_PROVIDERS.find((provider) => provider.id === providerId.value)?.label ?? providerId.value
)
const modelLabel = computed(() => model.value || '未配置模型')
const modelOptions = computed(() => {
  const items = models.value.map((entry) => entry.id)
  if (model.value && !items.includes(model.value)) items.unshift(model.value)
  return items
})

function message(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const cleaned = raw.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  if (/select a model/i.test(cleaned)) {
    return `${cleaned}\n请先在 AI Console 里为当前 Provider 选择模型。`
  }
  if (/api key|unauthori[sz]ed|401/i.test(cleaned)) {
    return `${cleaned}\n请检查 AI Console 里当前 Provider 的密钥。`
  }
  return cleaned
}

function render(content: string): string {
  return renderAssistantMarkdown(content)
}

/**
 * Explain sessions are intentionally ephemeral: clear the id and ask main to
 * discard the in-memory runtime so nothing reaches the default session list.
 */
async function discardSession(): Promise<void> {
  const id = sessionId.value
  sessionId.value = ''
  if (!id) return
  const bridge = window.ditto
  if (!bridge) return
  await bridge.aiChat.close(id, { force: true }).catch(() => undefined)
}

async function scrollToBottom(): Promise<void> {
  await nextTick()
  if (body.value) body.value.scrollTop = body.value.scrollHeight
}

function finishRun(): void {
  const content = streaming.value.trim()
  if (content) {
    lineSequence += 1
    lines.value.push({ id: `assistant-${lineSequence}`, role: 'assistant', content })
  }
  streaming.value = ''
  waiting.value = false
  running.value = false
  void scrollToBottom()
}

function handleEvent(event: AiChatEvent & { sessionId: string }): void {
  if (!sessionId.value || event.sessionId !== sessionId.value) return
  switch (event.type) {
    case 'user':
      // The first message is the explanation request; the source block already
      // shows it, so only follow-up questions become bubbles.
      if (expectInitialUser.value) {
        expectInitialUser.value = false
        return
      }
      lineSequence += 1
      lines.value.push({ id: event.id, role: 'user', content: event.content })
      void scrollToBottom()
      break
    case 'token':
      if (event.thinking) {
        waiting.value = true
        return
      }
      waiting.value = false
      streaming.value += event.token
      void scrollToBottom()
      break
    case 'thinking-over':
      waiting.value = false
      break
    case 'state':
      running.value = event.state === 'running'
      if (!running.value) waiting.value = false
      break
    case 'error':
      error.value = event.message
      running.value = false
      waiting.value = false
      break
    case 'complete':
      finishRun()
      break
    default:
      break
  }
}

async function explain(text: string): Promise<void> {
  const bridge = window.ditto
  const content = text.trim()
  if (!bridge || !content) return
  const sequence = ++explainSequence
  await discardSession()
  if (sequence !== explainSequence) return
  source.value = content
  lines.value = []
  streaming.value = ''
  error.value = ''
  waiting.value = true
  running.value = true
  expectInitialUser.value = true
  try {
    const prompt = config.value?.explainPrompt?.trim() || GENERAL_TOOLBAR_EXPLAIN_PROMPT_DEFAULT
    // One stable configure: reuse (and update) the entry this window created
    // earlier instead of adding a new one for every explanation.
    const existing = (await bridge.aiConfigures.list().catch(() => [])) as Array<{
      id: string
      name: string
    }>
    const cached = existing.find((entry) => entry.name === EXPLAIN_CONFIGURE_NAME)
    const configure = await bridge.aiConfigures.save({
      ...(cached ? { id: cached.id } : {}),
      name: EXPLAIN_CONFIGURE_NAME,
      systemPrompt: prompt,
      providerId: providerId.value,
      model: model.value || null,
      thinking: null,
      thinkingLevel: null,
      // Explain is a reading tool: no tools, no approvals.
      toolScope: { tools: [] },
      permission: 'readonly'
    })
    if (sequence !== explainSequence) return
    // Explain is a temporary one-off chat. It is created in memory and never
    // appears in the default AI session list.
    const snapshot = await bridge.aiChat.openEphemeral(configure.id)
    if (sequence !== explainSequence) {
      await bridge.aiChat.close(snapshot.sessionId, { force: true }).catch(() => undefined)
      return
    }
    sessionId.value = snapshot.sessionId
    providerId.value = snapshot.info.providerId
    model.value = snapshot.info.model
    await bridge.aiChat.send(snapshot.sessionId, `请解释下面的文字：\n\n${content}`)
  } catch (issue) {
    if (sequence !== explainSequence) return
    error.value = message(issue)
    running.value = false
    waiting.value = false
  }
}

async function send(): Promise<void> {
  const bridge = window.ditto
  const text = draft.value.trim()
  if (!bridge || !text || !sessionId.value || running.value) return
  draft.value = ''
  error.value = ''
  try {
    await bridge.aiChat.send(sessionId.value, text)
  } catch (issue) {
    error.value = message(issue)
  }
}

function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey) return
  event.preventDefault()
  void send()
}

function newSession(): void {
  if (source.value) void explain(source.value)
}

async function stop(): Promise<void> {
  if (!sessionId.value) return
  await window.ditto?.aiChat.abort(sessionId.value).catch(() => false)
}

function toggleMenu(kind: 'provider' | 'model'): void {
  openMenu.value = openMenu.value === kind ? null : kind
}

function closeMenus(): void {
  openMenu.value = null
}

function onDocumentPointer(event: MouseEvent): void {
  const target = event.target
  if (target instanceof Element && target.closest('.ex-picker')) return
  openMenu.value = null
}

async function pickProvider(id: AiProviderId): Promise<void> {
  openMenu.value = null
  if (id === providerId.value) return
  providerId.value = id
  models.value = []
  model.value = ''
  const result = await window.ditto?.ai.listModels(id).catch(() => null)
  if (result?.ok) models.value = result.models
  model.value = models.value[0]?.id ?? ''
  await applyModel()
}

async function pickModel(id: string): Promise<void> {
  openMenu.value = null
  if (!id || id === model.value) return
  model.value = id
  await applyModel()
}

async function applyModel(): Promise<void> {
  if (!sessionId.value || running.value) return
  try {
    await window.ditto?.aiChat.setModel(sessionId.value, providerId.value, model.value)
  } catch (issue) {
    error.value = message(issue)
  }
}

function autoGrow(): void {
  const element = draftEl.value
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${Math.min(element.scrollHeight, 96)}px`
}

watch(draft, () => {
  void nextTick(autoGrow)
})

function close(): void {
  explainSequence += 1
  void discardSession()
  void window.ditto?.generalToolbar.closeExplain()
}

function onLink(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof HTMLAnchorElement)) return
  event.preventDefault()
  const href = target.getAttribute('href')
  if (href) void window.ditto?.shell.openExternal(href)
}

async function boot(): Promise<void> {
  const configNext = await window.ditto?.generalToolbar.getConfig()
  if (configNext) config.value = configNext
  const ai: AiConfig | null = (await window.ditto?.ai.getConfig().catch(() => null)) ?? null
  if (ai) {
    providerId.value = ai.activeProvider
    model.value = ai.providers[ai.activeProvider]?.model ?? ''
    const listed = await window.ditto?.ai.listModels(providerId.value).catch(() => null)
    if (listed?.ok) models.value = listed.models
  }
  explainListener = window.ditto?.generalToolbar.onExplain((payload) => {
    void explain(payload.text)
  }) ?? null
  const pending = await window.ditto?.generalToolbar.currentExplain()
  if (pending && !source.value) void explain(pending.text)
}

onMounted(() => {
  chatListener = window.ditto?.aiChat.onEvent((event) => handleEvent(event)) ?? null
  document.addEventListener('mousedown', onDocumentPointer)
  void boot()
})

onBeforeUnmount(() => {
  explainSequence += 1
  void discardSession()
  document.removeEventListener('mousedown', onDocumentPointer)
  chatListener?.()
  chatListener = null
  explainListener?.()
  explainListener = null
})
</script>

<template>
  <div
    class="ex-root"
    :data-gt-follow="appearance.followTheme ? '1' : '0'"
    :data-gt-tone="appearance.tone"
    :style="{ '--gt-font': `${appearance.fontSize}px` }"
  >
    <section class="ex-card">
      <header class="ex-head">
        <span class="ex-title">解释</span>
        <div class="ex-picker">
          <button
            type="button"
            class="ex-picker__button"
            :disabled="running"
            @click="toggleMenu('provider')"
          >
            {{ providerLabel }}<span class="ex-caret">▾</span>
          </button>
          <div v-if="openMenu === 'provider'" class="ex-menu ex-menu--provider">
            <button
              v-for="provider in AI_PROVIDERS"
              :key="provider.id"
              type="button"
              class="ex-menu__item"
              :class="{ 'is-active': provider.id === providerId }"
              @click="pickProvider(provider.id)"
            >
              {{ provider.label }}
            </button>
          </div>
        </div>
        <div class="ex-picker ex-picker--model">
          <button
            type="button"
            class="ex-picker__button"
            :disabled="running"
            @click="toggleMenu('model')"
          >
            <span class="ex-picker__label">{{ modelLabel }}</span><span class="ex-caret">▾</span>
          </button>
          <div v-if="openMenu === 'model'" class="ex-menu ex-menu--model">
            <button
              v-for="entry in modelOptions"
              :key="entry"
              type="button"
              class="ex-menu__item"
              :class="{ 'is-active': entry === model }"
              @click="pickModel(entry)"
            >
              {{ entry }}
            </button>
            <div v-if="!modelOptions.length" class="ex-menu__empty">未配置模型</div>
          </div>
        </div>
        <button v-if="running" type="button" class="ex-icon" title="停止" @click="stop">
          ■
        </button>
        <button type="button" class="ex-icon" title="新会话" @click="newSession">↻</button>
        <button type="button" class="ex-icon" title="关闭" @click="close">×</button>
      </header>

      <div ref="body" class="ex-body" @click="onLink">
        <div v-if="source" class="ex-source">
          <div class="ex-source-label">原文</div>
          <p class="ex-source-text">{{ source }}</p>
        </div>
        <div v-for="line in lines" :key="line.id" class="ex-line" :class="`is-${line.role}`">
          <div v-if="line.role === 'assistant'" class="ex-md" v-html="render(line.content)" />
          <p v-else class="ex-user">{{ line.content }}</p>
        </div>
        <div v-if="streaming" class="ex-line is-assistant">
          <div class="ex-md" v-html="render(streaming)" />
        </div>
        <p v-else-if="waiting" class="ex-hint">思考中…</p>
        <p v-if="error" class="ex-error">{{ error }}</p>
        <p v-if="!lines.length && !streaming && !waiting && !error" class="ex-hint">
          选中的文字会在这里被解释；也可以直接追问。
        </p>
      </div>

      <footer class="ex-input">
        <textarea
          ref="draftEl"
          v-model="draft"
          class="ex-textarea"
          rows="1"
          placeholder="追问…（Enter 发送，Shift+Enter 换行）"
          @input="autoGrow"
          @keydown.enter="onEnter"
        />
        <button
          type="button"
          class="ex-send"
          :disabled="running || !draft.trim()"
          @click="send"
        >
          发送
        </button>
      </footer>
    </section>
  </div>
</template>
