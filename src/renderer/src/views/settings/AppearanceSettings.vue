<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Check, ImagePlus, Lock, Palette, RotateCcw } from '@lucide/vue'
import { AVAILABLE_THEMES, type ColorMode, type ThemeId } from '@shared/theme'
import {
  activeTheme,
  clearUiFont,
  isLight,
  setMode,
  setTheme,
  setUiFontFallback,
  setUiFontFamily,
  state
} from '@renderer/stores/appearance'
import {
  clearBackdrop,
  hasBackdrop,
  setBackdrop,
  state as backdropState
} from '@renderer/stores/techwear-backdrop'
import {
  useStudioColors,
  type StudioColorKey
} from '@renderer/stores/studio-colors'
import { loadSystemFonts } from '@renderer/tools/fonts'
import UiFontPicker from '@renderer/ui/UiFontPicker.vue'

const backdropInput = ref<HTMLInputElement | null>(null)
const {
  colors: studioColors,
  hasCustom: hasCustomStudioColors,
  setColor: setStudioColor,
  reset: resetStudioPalette,
  readableInk
} = useStudioColors()

const STUDIO_COLOR_FIELDS: ReadonlyArray<{
  key: StudioColorKey
  label: string
  hint: string
}> = [
  { key: 'primary', label: 'PRIMARY', hint: 'Interaction / primary actions' },
  { key: 'accent', label: 'ACCENT', hint: 'Overdue / destructive emphasis' },
  { key: 'secondary', label: 'SECONDARY', hint: 'Completion / positive data' }
]

const UI_BODY_FONT_SUGGESTIONS = [
  'Space Grotesk',
  'Chakra Petch',
  'Inter',
  'Segoe UI',
  'Microsoft YaHei UI',
  'PingFang SC',
  'Georgia'
] as const

const UI_MONO_FONT_SUGGESTIONS = [
  'IBM Plex Mono',
  'Cascadia Mono',
  'Cascadia Code',
  'Consolas',
  'Fira Code',
  'JetBrains Mono',
  'SF Mono',
  'Microsoft YaHei UI'
] as const

const systemFonts = ref<string[]>([])

function uniqueFonts(fonts: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of fonts) {
    const name = value.trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    result.push(name)
  }
  return result
}

const bodyFontOptions = computed(() =>
  uniqueFonts([...UI_BODY_FONT_SUGGESTIONS, ...systemFonts.value])
)
const monoFontOptions = computed(() =>
  uniqueFonts([...UI_MONO_FONT_SUGGESTIONS, ...systemFonts.value])
)

const hasCustomUiFont = computed(() =>
  Boolean(
    state.uiFonts.body.font ||
      state.uiFonts.body.fallback ||
      state.uiFonts.mono.font ||
      state.uiFonts.mono.fallback
  )
)
const hasCustomBodyFont = computed(() =>
  Boolean(state.uiFonts.body.font || state.uiFonts.body.fallback)
)
const hasCustomMonoFont = computed(() =>
  Boolean(state.uiFonts.mono.font || state.uiFonts.mono.fallback)
)

function updateBodyFont(value: string): void {
  setUiFontFamily('body', value)
}

function updateBodyFallback(value: string): void {
  setUiFontFallback('body', value)
}

function updateMonoFont(value: string): void {
  setUiFontFamily('mono', value)
}

function updateMonoFallback(value: string): void {
  setUiFontFallback('mono', value)
}

onMounted(() => {
  void loadSystemFonts().then((fonts) => {
    systemFonts.value = uniqueFonts(fonts)
  })
})

const supportsLight = computed(() => activeTheme.value.modes.includes('light'))
const supportsDark = computed(() => activeTheme.value.modes.includes('dark'))

const modeCopy = computed(() => {
  const theme = activeTheme.value
  if (theme.modes.length > 1) {
    return `${theme.label} 支持 Dark / Light 双模式；切换会同步到主窗口底色。`
  }
  if (theme.modes[0] === 'light') {
    return `${theme.label} 是亮色单模式皮肤；暗色卡片保持锁定。`
  }
  return `${theme.label} 是暗色单模式皮肤；亮色卡片保持锁定。`
})

function changeMode(mode: ColorMode, event: MouseEvent): void {
  setMode(mode, { x: event.clientX, y: event.clientY })
}

function chooseTheme(themeId: ThemeId, event: MouseEvent): void {
  setTheme(themeId, { x: event.clientX, y: event.clientY })
}

function openBackdropPicker(): void {
  backdropInput.value?.click()
}

async function onBackdropChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) await setBackdrop(file)
  input.value = ''
}

function onStudioColorInput(key: StudioColorKey, event: Event): void {
  setStudioColor(key, (event.target as HTMLInputElement).value)
}

function onStudioHexChange(key: StudioColorKey, event: Event): void {
  const input = event.target as HTMLInputElement
  if (!setStudioColor(key, input.value)) input.value = studioColors.value[key]
}

function modeState(mode: 'light' | 'dark'): string {
  if (mode === 'light') {
    if (!supportsLight.value) return 'DARK ONLY'
    return isLight.value ? 'ACTIVE' : 'SWITCH'
  }
  if (!supportsDark.value) return 'LIGHT ONLY'
  return isLight.value ? 'SWITCH' : 'ACTIVE'
}
</script>

<template>
  <section class="settings-panel">
    <header class="settings-panel__head">
      <div>
        <span class="settings-panel__kicker">
          <Palette :size="12" :stroke-width="1.6" />
          APPEARANCE / 01
        </span>
        <h2>主题与外观<span>APPEARANCE</span></h2>
        <p>
          选择六套主题体验之一，调整明暗模式，并在 Techwear 下替换整个主题的背景图。
          主题 token 与字体样张在 System &amp; About → Developer 查看。
        </p>
      </div>
      <span class="settings-panel__meta">
        {{ activeTheme.label.toUpperCase() }} / {{ isLight ? 'LIGHT' : 'DARK' }}
      </span>
    </header>

    <div class="settings-panel__body">
      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Color mode</h3>
            <small>{{ modeCopy }}</small>
          </div>
        </header>

        <div class="appearance-mode-grid">
          <button
            type="button"
            class="settings-card appearance-mode"
            :class="{ 'is-active': isLight, 'is-disabled': !supportsLight }"
            :aria-pressed="isLight"
            :disabled="!supportsLight"
            @click="changeMode('light', $event)"
          >
            <span class="appearance-mode__top">
              <span>LIGHT / 01</span>
              <span class="appearance-mode__state">
                <Lock v-if="!supportsLight" :size="12" :stroke-width="1.6" />
                <Check v-else-if="isLight" :size="12" :stroke-width="2" />
                {{ modeState('light') }}
              </span>
            </span>
            <strong>Daylight surface</strong>
            <small>Paper / light surfaces with the same structure and accent rules.</small>
          </button>

          <button
            type="button"
            class="settings-card appearance-mode"
            :class="{ 'is-active': !isLight, 'is-disabled': !supportsDark }"
            :aria-pressed="!isLight"
            :disabled="!supportsDark"
            @click="changeMode('dark', $event)"
          >
            <span class="appearance-mode__top">
              <span>DARK / 02</span>
              <span class="appearance-mode__state">
                <Lock v-if="!supportsDark" :size="12" :stroke-width="1.6" />
                <Check v-else-if="!isLight" :size="12" :stroke-width="2" />
                {{ modeState('dark') }}
              </span>
            </span>
            <strong>Night surface</strong>
            <small>Dark surfaces and inverted chrome for the themes that support it.</small>
          </button>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Theme</h3>
            <small>当前开放七套体验；切换主题会保留当前 Workspace 与数据。</small>
          </div>
          <span class="settings-badge is-accent">{{ AVAILABLE_THEMES.length }} THEMES</span>
        </header>

        <div class="appearance-theme-grid">
          <button
            v-for="theme in AVAILABLE_THEMES"
            :key="theme.id"
            type="button"
            class="settings-card appearance-theme"
            :class="{ 'is-active': state.themeId === theme.id }"
            :aria-pressed="state.themeId === theme.id"
            @click="chooseTheme(theme.id, $event)"
          >
            <span class="appearance-theme__swatch" :class="`appearance-theme__swatch--${theme.id}`">
              <i v-for="dot in 4" :key="dot" />
            </span>
            <span class="appearance-theme__copy">
              <strong>{{ theme.label.toUpperCase() }}</strong>
              <small>{{ theme.caption }}</small>
              <em>GEN.0{{ theme.generation }} · {{ theme.modes.map((mode) => mode.toUpperCase()).join(' / ') }}</em>
            </span>
            <span class="appearance-theme__state">
              <Check v-if="state.themeId === theme.id" :size="12" :stroke-width="2" />
              {{ state.themeId === theme.id ? 'ACTIVE' : 'SWITCH' }}
            </span>
          </button>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Interface font</h3>
            <small>
              机器级偏好，不跟随主题切换；清除后回到当前主题自带的字体。Notes 正文 / 代码与
              主题标题字不受影响。
            </small>
          </div>
          <span class="settings-badge" :class="{ 'is-accent': hasCustomUiFont }">
            {{ hasCustomUiFont ? 'CUSTOM' : 'THEME DEFAULT' }}
          </span>
        </header>

        <div class="appearance-fonts">
          <div class="appearance-fonts__group">
            <div class="appearance-fonts__head">
              <div>
                <strong>BODY</strong>
                <small>标题、描述、表单与消息正文。</small>
              </div>
              <button
                type="button"
                class="settings-button"
                :disabled="!hasCustomBodyFont"
                @click="clearUiFont('body')"
              >
                <RotateCcw :size="12" :stroke-width="1.6" />
                CLEAR
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row__copy">
                <strong>FONT</strong>
                <small>Primary interface family.</small>
              </div>
              <div class="appearance-fonts__control">
                <UiFontPicker
                  :value="state.uiFonts.body.font"
                  :options="bodyFontOptions"
                  label="Interface body font family"
                  @update:value="updateBodyFont"
                />
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row__copy">
                <strong>FALLBACK</strong>
                <small>Fills glyphs the body font lacks.</small>
              </div>
              <div class="appearance-fonts__control">
                <UiFontPicker
                  :value="state.uiFonts.body.fallback"
                  :options="bodyFontOptions"
                  label="Interface body fallback font family"
                  empty-label="None"
                  @update:value="updateBodyFallback"
                />
              </div>
            </div>
          </div>

          <div class="appearance-fonts__group">
            <div class="appearance-fonts__head">
              <div>
                <strong>MONO</strong>
                <small>按钮、标签、状态与数字等等宽 UI 文本。</small>
              </div>
              <button
                type="button"
                class="settings-button"
                :disabled="!hasCustomMonoFont"
                @click="clearUiFont('mono')"
              >
                <RotateCcw :size="12" :stroke-width="1.6" />
                CLEAR
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row__copy">
                <strong>FONT</strong>
                <small>Primary monospace interface family.</small>
              </div>
              <div class="appearance-fonts__control">
                <UiFontPicker
                  :value="state.uiFonts.mono.font"
                  :options="monoFontOptions"
                  label="Interface mono font family"
                  @update:value="updateMonoFont"
                />
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row__copy">
                <strong>FALLBACK</strong>
                <small>Fills glyphs the mono font lacks.</small>
              </div>
              <div class="appearance-fonts__control">
                <UiFontPicker
                  :value="state.uiFonts.mono.fallback"
                  :options="monoFontOptions"
                  label="Interface mono fallback font family"
                  empty-label="None"
                  @update:value="updateMonoFallback"
                />
              </div>
            </div>
          </div>
        </div>

        <p class="settings-note">
          FALLBACK 在 FONT 之后按字形回退；两者留空时使用当前主题字体。设置在切换主题后仍然生效，
          保存在本机并随 App 配置导出。
        </p>
      </section>

      <section v-if="state.themeId === 'techwear'" class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Techwear backdrop</h3>
            <small>替换整个 Techwear 主题的背景图；图片自动降采样并只保存在本机。</small>
          </div>
          <span class="settings-badge">PNG / JPG / WEBP · 30 MB</span>
        </header>

        <div class="appearance-backdrop">
          <div
            class="appearance-backdrop__preview"
            :style="backdropState.dataUrl ? { backgroundImage: `url(${backdropState.dataUrl})` } : undefined"
          >
            <span v-if="!backdropState.dataUrl">DEFAULT / TACTICAL FIELD</span>
          </div>

          <div class="appearance-backdrop__copy">
            <strong>{{ backdropState.name ?? 'DEFAULT / GENERATED FIELD' }}</strong>
            <p>
              背景图是全局 Techwear 偏好，不写入 Workspace、备份或 .ditto 导出；面板外按原图显示。
            </p>
            <small v-if="backdropState.error" class="settings-error">{{ backdropState.error }}</small>
          </div>

          <div class="appearance-backdrop__actions">
            <button type="button" class="settings-button" @click="openBackdropPicker">
              <ImagePlus :size="12" :stroke-width="1.6" />
              CHOOSE IMAGE
            </button>
            <button
              v-if="hasBackdrop"
              type="button"
              class="settings-button"
              @click="clearBackdrop"
            >
              <RotateCcw :size="12" :stroke-width="1.6" />
              RESET
            </button>
            <input
              ref="backdropInput"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              class="appearance-backdrop__input"
              @change="onBackdropChange"
            />
          </div>
        </div>
      </section>

      <section v-if="state.themeId === 'studio'" class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Studio palette</h3>
            <small>
              调整当前 {{ isLight ? 'LIGHT' : 'DARK' }} 模式的三主题色；柔色、hover、focus
              与文字色会自动派生。
            </small>
          </div>
          <span class="settings-badge" :class="{ 'is-accent': hasCustomStudioColors }">
            {{ hasCustomStudioColors ? 'CUSTOM' : 'BUILT-IN' }}
          </span>
        </header>

        <div class="studio-palette">
          <label
            v-for="field in STUDIO_COLOR_FIELDS"
            :key="field.key"
            class="studio-palette__field"
          >
            <span class="studio-palette__label">{{ field.label }}</span>
            <span class="studio-palette__control">
              <input
                type="color"
                class="studio-palette__swatch"
                :value="studioColors[field.key]"
                :aria-label="`${field.label} colour`"
                @input="onStudioColorInput(field.key, $event)"
              />
              <input
                class="studio-palette__hex"
                type="text"
                :value="studioColors[field.key]"
                maxlength="7"
                spellcheck="false"
                :aria-label="`${field.label} hex value`"
                @change="onStudioHexChange(field.key, $event)"
              />
            </span>
            <small>{{ field.hint }}</small>
          </label>

          <div class="studio-palette__actions">
            <button
              type="button"
              class="settings-button"
              :disabled="!hasCustomStudioColors"
              @click="resetStudioPalette"
            >
              <RotateCcw :size="12" :stroke-width="1.6" />
              RESET CURRENT MODE
            </button>
          </div>
        </div>

        <div class="studio-palette__preview" aria-label="Studio palette preview">
          <span
            class="studio-palette__sample"
            :style="{
              background: studioColors.primary,
              color: readableInk(studioColors.primary)
            }"
          >
            PRIMARY
          </span>
          <span
            class="studio-palette__sample"
            :style="{
              background: studioColors.accent,
              color: readableInk(studioColors.accent)
            }"
          >
            ACCENT
          </span>
          <span
            class="studio-palette__sample"
            :style="{
              background: studioColors.secondary,
              color: readableInk(studioColors.secondary)
            }"
          >
            SECONDARY
          </span>
        </div>

        <p class="settings-note">
          每个明暗模式各自保存一套；仅保存在本机 localStorage，不写入 Workspace、备份或
          .ditto。未自定义时使用主题内置色。
        </p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.appearance-mode-grid,
.appearance-theme-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.appearance-mode {
  gap: 8px;
  min-height: 132px;
  justify-content: space-between;
}

.appearance-mode.is-disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

.appearance-mode__top {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.05em;
}

.appearance-mode__state {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-faint);
}

.appearance-mode.is-active .appearance-mode__state {
  color: var(--accent);
}

.appearance-mode strong {
  font-size: 16px;
}

.appearance-theme {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  min-height: 82px;
}

.appearance-theme__swatch {
  display: flex;
  overflow: hidden;
  flex-direction: column;
  gap: 2px;
  width: 52px;
  height: 38px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: #0c0d0f;
}

.appearance-theme__swatch i {
  flex: 1;
  background: #1a1d21;
}

.appearance-theme__swatch i:nth-child(2) {
  background: #5d7590;
}

.appearance-theme__swatch i:nth-child(3) {
  background: #cec7b8;
}

.appearance-theme__swatch i:nth-child(4) {
  background: #30353b;
}

.appearance-theme__swatch--scifi {
  background: #050505;
  border-color: #3a3a38;
}

.appearance-theme__swatch--scifi i {
  background: #1a1a1a;
}

.appearance-theme__swatch--scifi i:nth-child(2) {
  background: #ad1723;
}

.appearance-theme__swatch--scifi i:nth-child(3) {
  background: #f2f2ef;
}

.appearance-theme__swatch--scifi i:nth-child(4) {
  background: #5d5d5a;
}

.appearance-theme__swatch--hangar {
  background: #ffffff;
  border-color: #1a1a21;
}

.appearance-theme__swatch--hangar i {
  background: #1a1a21;
}

.appearance-theme__swatch--hangar i:nth-child(2) {
  background: #1a1a21;
}

.appearance-theme__swatch--hangar i:nth-child(3) {
  background: #c9c9ce;
}

.appearance-theme__swatch--hangar i:nth-child(4) {
  background: #ffffff;
}

.appearance-theme__swatch--retro-futurism {
  background: #e7dfcc;
  border-color: #111111;
}

.appearance-theme__swatch--retro-futurism i {
  background: #111111;
}

.appearance-theme__swatch--retro-futurism i:nth-child(2) {
  background: #d9341b;
}

.appearance-theme__swatch--retro-futurism i:nth-child(3) {
  background: #f4eddd;
}

.appearance-theme__swatch--retro-futurism i:nth-child(4) {
  background: #5f5a4e;
}

.appearance-theme__swatch--techwear {
  background:
    radial-gradient(circle at 74% 20%, rgb(216 255 63 / 24%), transparent 52%),
    #070a09;
  border-color: rgb(216 255 63 / 28%);
}

.appearance-theme__swatch--techwear i {
  background: rgb(255 255 255 / 12%);
}

.appearance-theme__swatch--techwear i:nth-child(2) {
  background: rgb(255 255 255 / 26%);
}

.appearance-theme__swatch--techwear i:nth-child(3) {
  background: #d8ff3f;
}

.appearance-theme__swatch--techwear i:nth-child(4) {
  background: rgb(216 255 63 / 34%);
}

.appearance-theme__swatch--studio {
  border-color: #252c38;
  border-radius: 6px;
  background: #08090c;
}

.appearance-theme__swatch--studio i {
  background: #11141a;
}

.appearance-theme__swatch--studio i:nth-child(2) {
  background: #5b8dff;
}

.appearance-theme__swatch--studio i:nth-child(3) {
  background: #ff6b6b;
}

.appearance-theme__swatch--studio i:nth-child(4) {
  background: #35d0b0;
}

.appearance-theme__swatch--echo {
  border-color: rgb(233 228 219 / 18%);
  background: #060607;
}

.appearance-theme__swatch--echo i {
  background: #0d0d10;
}

.appearance-theme__swatch--echo i:nth-child(2) {
  background: #ba466b;
}

.appearance-theme__swatch--echo i:nth-child(3) {
  background: #e9e4db;
}

.appearance-theme__swatch--echo i:nth-child(4) {
  background: #514c47;
}

.appearance-theme__swatch--paper {
  border-color: rgb(28 29 25 / 10%);
  background: #f1f0ea;
}

.appearance-theme__swatch--paper i {
  background: #1c1d19;
}

.appearance-theme__swatch--paper i:nth-child(2) {
  background: #a4492f;
}

.appearance-theme__swatch--paper i:nth-child(3) {
  background: #e7e5dc;
}

.appearance-theme__swatch--paper i:nth-child(4) {
  background: #7b7d73;
}

.appearance-theme__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.appearance-theme__copy strong {
  overflow: hidden;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appearance-theme__copy small {
  overflow: hidden;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appearance-theme__copy em {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  font-style: normal;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appearance-theme__state {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.appearance-theme.is-active .appearance-theme__state {
  color: var(--accent);
}

.appearance-backdrop {
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr) auto;
  gap: 16px;
  align-items: center;
  padding: 14px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-control);
  background: var(--bg);
}

.appearance-backdrop__preview {
  display: grid;
  width: 168px;
  height: 96px;
  border: 1px solid var(--line);
  background-color: #050505;
  background-image: var(--tw-wallpaper);
  background-position: center;
  background-size: cover;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
  place-items: center;
}

.appearance-backdrop__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.appearance-backdrop__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.appearance-backdrop__copy p {
  margin: 0;
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.appearance-backdrop__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
}

.appearance-backdrop__input {
  display: none;
}

.studio-palette {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  gap: 10px;
  align-items: stretch;
}

.studio-palette__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: var(--bg);
}

.studio-palette__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.studio-palette__control {
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
}

.studio-palette__swatch {
  flex: 0 0 auto;
  width: 42px;
  height: 38px;
  padding: 2px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  cursor: pointer;
}

.studio-palette__swatch::-webkit-color-swatch-wrapper {
  padding: 0;
}

.studio-palette__swatch::-webkit-color-swatch {
  border: 0;
  border-radius: 3px;
}

.studio-palette__hex {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 6px;
  outline: 0;
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.02em;
}

.studio-palette__hex:focus {
  border-color: var(--st-primary);
  box-shadow: 0 0 0 3px var(--st-primary-soft);
}

.studio-palette__field small {
  color: var(--text-faint);
  font-size: 10px;
  line-height: 1.4;
}

.studio-palette__actions {
  display: flex;
  align-items: flex-end;
}

.studio-palette__actions .settings-button {
  height: 38px;
  white-space: nowrap;
}

.studio-palette__preview {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.studio-palette__sample {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 112px;
  height: 36px;
  padding: 0 14px;
  border-radius: 6px;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.appearance-fonts {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.appearance-fonts__group {
  display: flex;
  flex-direction: column;
}

.appearance-fonts__head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding-bottom: 4px;
}

.appearance-fonts__head > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.appearance-fonts__head strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.appearance-fonts__head small {
  color: var(--text-faint);
  font-size: 11px;
}

.appearance-fonts__control {
  display: flex;
  flex: 0 1 340px;
  min-width: 190px;
}

@media (max-width: 1180px) {
  .appearance-fonts__control {
    flex-basis: 250px;
  }

  .appearance-mode-grid,
  .appearance-theme-grid {
    grid-template-columns: 1fr;
  }

  .studio-palette {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .studio-palette__actions {
    grid-column: 1 / -1;
  }

  .appearance-backdrop {
    grid-template-columns: 120px minmax(0, 1fr);
  }

  .appearance-backdrop__preview {
    width: 120px;
    height: 76px;
  }

  .appearance-backdrop__actions {
    grid-column: 1 / -1;
    justify-content: flex-start;
  }
}
</style>
