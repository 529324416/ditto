<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import PanelShell from '@renderer/tools/panels/PanelShell.vue'
import UiButton from '@renderer/ui/UiButton.vue'
import UiFontPicker from '@renderer/ui/UiFontPicker.vue'
import UiRange from '@renderer/ui/UiRange.vue'
import UiSegmented from '@renderer/ui/UiSegmented.vue'
import { loadSystemFonts } from '@renderer/tools/fonts'
import {
  AI_CHAT_APPEARANCE_DEFAULTS,
  AI_CHAT_FONT_SIZE_LIMITS,
  AI_CHAT_PANEL_ALPHA_LIMITS,
  useAiChatAppearance
} from './appearance'

const props = defineProps<{ panelId: string }>()

const FONT_SUGGESTIONS = [
  'Inter',
  'Segoe UI',
  'Microsoft YaHei UI',
  'Noto Sans SC',
  'PingFang SC',
  'SF Pro Text',
  'Source Han Sans SC',
  'IBM Plex Sans'
] as const

const { appearance, update, reset } = useAiChatAppearance()
const systemFonts = ref<string[]>([])
const minAlphaPercent = Math.round(AI_CHAT_PANEL_ALPHA_LIMITS.min * 100)
const panelAlphaPercent = computed(() => Math.round(appearance.value.panelAlpha * 100))

const fontOptions = computed(() => {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of [...FONT_SUGGESTIONS, ...systemFonts.value]) {
    const name = value.trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    result.push(name)
  }
  return result
})

function hide(): void {
  void window.ditto?.panels?.hide(props.panelId)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') hide()
}

function resetUser(): void {
  update({
    userFont: AI_CHAT_APPEARANCE_DEFAULTS.userFont,
    userFallback: AI_CHAT_APPEARANCE_DEFAULTS.userFallback,
    userFontSize: AI_CHAT_APPEARANCE_DEFAULTS.userFontSize
  })
}

function resetAssistant(): void {
  update({
    assistantFont: AI_CHAT_APPEARANCE_DEFAULTS.assistantFont,
    assistantFallback: AI_CHAT_APPEARANCE_DEFAULTS.assistantFallback,
    assistantFontSize: AI_CHAT_APPEARANCE_DEFAULTS.assistantFontSize
  })
}

function resetMeta(): void {
  update({ metaFontSize: AI_CHAT_APPEARANCE_DEFAULTS.metaFontSize })
}

function setPanelAlpha(percent: number): void {
  update({ panelAlpha: percent / 100 })
}

function setGlass(enabled: boolean): void {
  update({ glassEnabled: enabled })
}

function setWebSearch(enabled: boolean): void {
  update({ webSearchEnabled: enabled })
}

function resetAll(): void {
  reset()
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  void loadSystemFonts().then((fonts) => {
    systemFonts.value = fonts
  })
})

onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <PanelShell
    :panel-id="panelId"
    title="AI CHAT SETTINGS"
    subtitle="PREFERENCES"
    @close="hide"
  >
    <div class="ai-settings">
      <header class="ai-settings__intro">
        <span class="ai-settings__kicker">AI CHAT / CONFIGURATION</span>
        <h1>Preferences</h1>
        <p>
          调整对话消息的字体与字号、磨砂玻璃与 Panel 背景，以及模型在对话中可用的联网工具。
        </p>
      </header>

      <section class="ai-settings__section">
        <header class="ai-settings__section-head">
          <span class="ai-settings__index">01</span>
          <div>
            <h2>Messages</h2>
            <p>用户与助手消息分别选择字体、fallback 与字号；思考与工具消息单独控制字号。</p>
          </div>
        </header>

        <div class="ai-settings__group">
          <header class="ai-settings__group-head">
            <div>
              <strong>USER MESSAGES</strong>
              <small>右侧发出的用户消息气泡。</small>
            </div>
            <button type="button" class="ai-settings__link" @click="resetUser">RESET</button>
          </header>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>FONT</strong>
              <small>留空时使用当前主题字体。</small>
            </div>
            <div class="ai-settings__control">
              <UiFontPicker
                :value="appearance.userFont"
                :options="fontOptions"
                label="User message font family"
                @update:value="update({ userFont: $event })"
              />
            </div>
          </div>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>FALLBACK</strong>
              <small>补足主字体缺少的字形。</small>
            </div>
            <div class="ai-settings__control">
              <UiFontPicker
                :value="appearance.userFallback"
                :options="fontOptions"
                label="User message fallback font family"
                empty-label="None"
                @update:value="update({ userFallback: $event })"
              />
            </div>
          </div>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>SIZE</strong>
              <small>{{ AI_CHAT_FONT_SIZE_LIMITS.user.min }}–{{ AI_CHAT_FONT_SIZE_LIMITS.user.max }} px</small>
            </div>
            <div class="ai-settings__control ai-settings__size">
              <UiRange
                :model-value="appearance.userFontSize"
                :min="AI_CHAT_FONT_SIZE_LIMITS.user.min"
                :max="AI_CHAT_FONT_SIZE_LIMITS.user.max"
                width="full"
                aria-label="User message font size"
                @update:model-value="update({ userFontSize: $event })"
              />
              <span>{{ appearance.userFontSize }} PX</span>
            </div>
          </div>
        </div>

        <div class="ai-settings__group">
          <header class="ai-settings__group-head">
            <div>
              <strong>ASSISTANT MESSAGES</strong>
              <small>助手正文，包含 Markdown 标题与行内代码。</small>
            </div>
            <button type="button" class="ai-settings__link" @click="resetAssistant">RESET</button>
          </header>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>FONT</strong>
              <small>留空时使用当前主题字体。</small>
            </div>
            <div class="ai-settings__control">
              <UiFontPicker
                :value="appearance.assistantFont"
                :options="fontOptions"
                label="Assistant message font family"
                @update:value="update({ assistantFont: $event })"
              />
            </div>
          </div>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>FALLBACK</strong>
              <small>补足主字体缺少的字形。</small>
            </div>
            <div class="ai-settings__control">
              <UiFontPicker
                :value="appearance.assistantFallback"
                :options="fontOptions"
                label="Assistant message fallback font family"
                empty-label="None"
                @update:value="update({ assistantFallback: $event })"
              />
            </div>
          </div>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>SIZE</strong>
              <small>{{ AI_CHAT_FONT_SIZE_LIMITS.assistant.min }}–{{ AI_CHAT_FONT_SIZE_LIMITS.assistant.max }} px</small>
            </div>
            <div class="ai-settings__control ai-settings__size">
              <UiRange
                :model-value="appearance.assistantFontSize"
                :min="AI_CHAT_FONT_SIZE_LIMITS.assistant.min"
                :max="AI_CHAT_FONT_SIZE_LIMITS.assistant.max"
                width="full"
                aria-label="Assistant message font size"
                @update:model-value="update({ assistantFontSize: $event })"
              />
              <span>{{ appearance.assistantFontSize }} PX</span>
            </div>
          </div>
        </div>

        <div class="ai-settings__group">
          <header class="ai-settings__group-head">
            <div>
              <strong>THINKING &amp; TOOL LOGS</strong>
              <small>折叠的思考内容与工具调用日志，保持主题等宽字体。</small>
            </div>
            <button type="button" class="ai-settings__link" @click="resetMeta">RESET</button>
          </header>

          <div class="ai-settings__row">
            <div class="ai-settings__copy">
              <strong>SIZE</strong>
              <small>{{ AI_CHAT_FONT_SIZE_LIMITS.meta.min }}–{{ AI_CHAT_FONT_SIZE_LIMITS.meta.max }} px</small>
            </div>
            <div class="ai-settings__control ai-settings__size">
              <UiRange
                :model-value="appearance.metaFontSize"
                :min="AI_CHAT_FONT_SIZE_LIMITS.meta.min"
                :max="AI_CHAT_FONT_SIZE_LIMITS.meta.max"
                width="full"
                aria-label="Thinking and tool message font size"
                @update:model-value="update({ metaFontSize: $event })"
              />
              <span>{{ appearance.metaFontSize }} PX</span>
            </div>
          </div>
        </div>
      </section>

      <section class="ai-settings__section">
        <header class="ai-settings__section-head">
          <span class="ai-settings__index">02</span>
          <div>
            <h2>AI tools</h2>
            <p>
              控制模型在 AI 会话中可以调用的本地工具；对所有会话后续发送的消息生效。
            </p>
          </div>
        </header>

        <div class="ai-settings__group">
          <header class="ai-settings__group-head">
            <div>
              <strong>WEB SEARCH</strong>
              <small>允许模型调用 web_search / web_fetch 获取实时网页信息。</small>
            </div>
            <button
              type="button"
              class="ai-settings__link"
              @click="setWebSearch(AI_CHAT_APPEARANCE_DEFAULTS.webSearchEnabled)"
            >
              RESET
            </button>
          </header>

          <div class="ai-settings__row ai-settings__row--last">
            <div class="ai-settings__copy">
              <strong>ALLOW WEB SEARCH</strong>
              <small>
                关闭后联网工具不会出现在工具列表中，模型也不会发起搜索；对所有 AI
                会话生效，并与 Footer 的 WEB 开关共享同一份设置。
              </small>
            </div>
            <div class="ai-settings__control ai-settings__toggle">
              <UiSegmented variant="separated" role="group" aria-label="Allow web search">
                <button
                  type="button"
                  :class="{ 'is-active': !appearance.webSearchEnabled }"
                  :aria-pressed="!appearance.webSearchEnabled"
                  @click="setWebSearch(false)"
                >
                  OFF
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': appearance.webSearchEnabled }"
                  :aria-pressed="appearance.webSearchEnabled"
                  @click="setWebSearch(true)"
                >
                  ON
                </button>
              </UiSegmented>
            </div>
          </div>
        </div>
      </section>

      <section class="ai-settings__section">
        <header class="ai-settings__section-head">
          <span class="ai-settings__index">03</span>
          <div>
            <h2>Panel background</h2>
            <p>
              磨砂玻璃开启时使用透明 Acrylic 面板；关闭时恢复不透明面板。只有面板主体背景受影响，
              header / footer、消息文字、图标与气泡保持不透明。
            </p>
          </div>
        </header>

        <div class="ai-settings__group">
          <div
            class="ai-settings__row"
            :class="{ 'ai-settings__row--last': !appearance.glassEnabled }"
          >
            <div class="ai-settings__copy">
              <strong>FROSTED GLASS</strong>
              <small>Windows 11 Acrylic；关闭后 Panel 完全不透明。</small>
            </div>
            <div class="ai-settings__control ai-settings__toggle">
              <UiSegmented
                variant="separated"
                role="group"
                aria-label="Frosted glass"
              >
                <button
                  type="button"
                  :class="{ 'is-active': !appearance.glassEnabled }"
                  :aria-pressed="!appearance.glassEnabled"
                  @click="setGlass(false)"
                >
                  OFF
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': appearance.glassEnabled }"
                  :aria-pressed="appearance.glassEnabled"
                  @click="setGlass(true)"
                >
                  ON
                </button>
              </UiSegmented>
            </div>
          </div>

          <div v-if="appearance.glassEnabled" class="ai-settings__row ai-settings__row--last">
            <div class="ai-settings__copy">
              <strong>BACKGROUND OPACITY</strong>
              <small>{{ minAlphaPercent }}–100%；100% 为完全不透明。</small>
            </div>
            <div class="ai-settings__control ai-settings__size">
              <UiRange
                :model-value="panelAlphaPercent"
                :min="minAlphaPercent"
                :max="100"
                :step="5"
                width="full"
                aria-label="Panel background opacity"
                @update:model-value="setPanelAlpha"
              />
              <span>{{ panelAlphaPercent }}%</span>
            </div>
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <UiButton size="xs" @click="resetAll">RESET ALL</UiButton>
      <span class="ai-settings__foot-note">Changes apply live</span>
      <UiButton size="xs" variant="primary" @click="hide">DONE</UiButton>
    </template>
  </PanelShell>
</template>

<style scoped>
.ai-settings {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 26px;
  min-height: 0;
  padding: 18px 20px 30px;
  overflow: auto;
}

.ai-settings__intro {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}

.ai-settings__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.14em;
}

.ai-settings__intro h1 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.05;
}

.ai-settings__intro p,
.ai-settings__section-head p {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.ai-settings__section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ai-settings__section-head {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}

.ai-settings__index {
  padding-top: 4px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-settings__section-head h2 {
  margin: 0 0 3px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.ai-settings__group {
  display: flex;
  flex-direction: column;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
}

.ai-settings__group-head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 11px 0 10px;
  border-bottom: 1px solid var(--line-soft);
}

.ai-settings__group-head > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ai-settings__group-head strong {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
}

.ai-settings__group-head small {
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.ai-settings__link {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid transparent;
  border-radius: var(--radius-chip);
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.ai-settings__link:hover {
  border-color: var(--line);
  color: var(--accent);
}

.ai-settings__row {
  display: flex;
  gap: 20px;
  align-items: center;
  justify-content: space-between;
  padding: 11px 0;
  border-bottom: 1px solid var(--line-soft);
}

.ai-settings__group > .ai-settings__row:last-child,
.ai-settings__row--last {
  border-bottom: 0;
}

.ai-settings__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ai-settings__copy strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.07em;
}

.ai-settings__copy small {
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.ai-settings__control {
  display: flex;
  flex: 0 0 240px;
  align-items: center;
  width: 240px;
}

.ai-settings__size {
  gap: 10px;
}

.ai-settings__toggle {
  justify-content: flex-end;
}

.ai-settings__size > span {
  flex: 0 0 44px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  text-align: right;
}

.ai-settings__foot-note {
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

@media (max-width: 560px) {
  .ai-settings__row {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .ai-settings__control {
    flex: 1 1 auto;
    width: 100%;
  }
}
</style>
