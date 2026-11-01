<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArrowUpRight,
  Check,
  Cpu,
  ImagePlus,
  Keyboard,
  Layers,
  Lock,
  Monitor,
  Palette,
  RotateCcw,
  ShieldCheck
} from '@lucide/vue'
import { AVAILABLE_THEMES, type ColorMode, type ThemeId } from '@shared/theme'
import {
  activeTheme,
  appMeta,
  isLight,
  setMode,
  setTheme,
  state
} from '@renderer/stores/appearance'
import { themePage } from '@renderer/themes/experiences'
import {
  clearBackdrop,
  hasBackdrop,
  setBackdrop,
  state as backdropState
} from '@renderer/stores/techwear-backdrop'
import WorkspaceDataPanel from '@renderer/components/WorkspaceDataPanel.vue'
import CloudSyncPanel from '@renderer/components/CloudSyncPanel.vue'

const backdropInput = ref<HTMLInputElement | null>(null)

const platformLabel = computed(() => {
  if (appMeta.platform === 'win32') return 'WINDOWS'
  if (appMeta.platform === 'darwin') return 'MACOS'
  if (appMeta.platform === 'linux') return 'LINUX'
  return appMeta.platform.toUpperCase()
})

const themeNumber = computed(() => {
  const index = AVAILABLE_THEMES.findIndex((theme) => theme.id === state.themeId)
  return String(index + 1).padStart(2, '0')
})

const supportsLight = computed(() => activeTheme.value.modes.includes('light'))
const supportsDark = computed(() => activeTheme.value.modes.includes('dark'))
const settingsPage = computed(() => themePage(state.themeId, 'settings'))

const fontLabel = computed(() => {
  if (state.themeId === 'scifi') return 'DISPLAY / MICHROMA'
  if (state.themeId === 'hangar') return 'DISPLAY / CHAKRA PETCH'
  if (state.themeId === 'retro-futurism') return 'DISPLAY / ANTON + IBM PLEX MONO'
  if (state.themeId === 'techwear') return 'DISPLAY / CHAKRA PETCH + IBM PLEX MONO'
  return 'DISPLAY / SPACE GROTESK'
})

const modeCopy = computed(() => {
  const theme = activeTheme.value
  if (theme.modes.length > 1) {
    return `${theme.label} 支持 Dark / Light 双模式，切换会同步到主进程窗口底色。`
  }
  if (theme.modes[0] === 'light') {
    return `${theme.label} 是亮色单模式皮肤，切入时会自动落到 LIGHT；暗色卡片保留为锁定状态。`
  }
  return `${theme.label} 是暗色单模式皮肤，切入时会自动落到 DARK。`
})

const shortcuts = [
  { keys: 'CTRL K', label: 'COMMAND PALETTE', zh: '全局命令' },
  { keys: 'CTRL SHIFT L', label: 'TOGGLE MODE', zh: '明暗切换' },
  { keys: 'ESC', label: 'CLOSE LAYER', zh: '关闭浮层' }
]

const architecture = [
  {
    index: '01',
    name: 'CARRIER SHELL',
    zh: '载体界面',
    body: 'Electron 窗口、Vue 路由、主题体验注册表。主题会同时绑定 token 与 Dashboard 骨架。',
    state: 'ONLINE'
  },
  {
    index: '02',
    name: 'CAPABILITY LAYER',
    zh: '全局功能层',
    body: 'preload 安全桥接文件、配置与系统能力。模块只能通过受限门面访问。',
    state: 'SEEDED'
  },
  {
    index: '03',
    name: 'EXTENSION LAYER',
    zh: '扩展模块层',
    body: '静态 registry 已注册 06 个模块外壳。接口保留动态加载的演进空间。',
    state: '06 MODULES'
  }
]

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
</script>

<template>
  <component :is="settingsPage" v-if="settingsPage" :key="state.themeId" />
  <section v-else class="settings-view">
    <header class="page-head">
      <div>
        <div class="kicker">
          <span class="kicker__index">03</span>
          <span>SETTINGS</span>
          <span class="kicker__sep">/</span>
          <span class="kicker__muted">PREFERENCES</span>
        </div>
        <h1>设置与外观<span>SETTINGS</span></h1>
        <p>
          当前开放 Business、Sci-Fi、实验性的 Hangar、Retro-Futurism 与全新的 Techwear 五套体验。其他
          主题作为检查点保留，不进入切换器与设置页。Sci-Fi 提供 Dark / Light 反色，Hangar 是亮色单模式，
          Retro-Futurism 是米黄图纸底 + 黑红信号的亮色单模式；Techwear 是可替换背景 + 硬切角装甲板 +
          中性磨砂玻璃，并把绿色压缩到主按钮与极少数关键状态。
        </p>
      </div>
      <div class="page-stats">
        <div class="stat">
          <span>THEME</span>
          <strong>{{ themeNumber }}<small>/ {{ String(AVAILABLE_THEMES.length).padStart(2, '0') }}</small></strong>
        </div>
        <div class="stat">
          <span>MODE</span>
          <strong>{{ isLight ? 'LIGHT' : 'DARK' }}</strong>
        </div>
        <div class="stat">
          <span>STORAGE</span>
          <strong>LOCAL</strong>
        </div>
      </div>
    </header>

    <div class="settings-layout">
      <div class="settings-main">
        <section class="panel panel--appearance">
          <div class="panel-head">
            <div class="panel-head__title">
              <Palette :size="14" :stroke-width="1.5" />
              <span>APPEARANCE</span>
              <span class="panel-head__zh">外观</span>
            </div>
            <span class="panel-head__meta">01 / THEME ENGINE</span>
          </div>

          <div class="panel-body">
            <div class="section-copy">
              <h2>Color mode</h2>
              <p>{{ modeCopy }}</p>
            </div>

            <div class="mode-cards">
              <button
                type="button"
                class="mode-card"
                :class="{ 'is-active': isLight, 'is-disabled': !supportsLight }"
                :aria-pressed="isLight"
                :disabled="!supportsLight"
                @click="changeMode('light', $event)"
              >
                <div
                  class="mode-canvas"
                  :class="[`mode-canvas--${state.themeId}`, `mode-canvas--${state.themeId}-light`]"
                  aria-hidden="true"
                >
                  <span class="canvas-top" />
                  <span class="canvas-side" />
                  <span class="canvas-hero">02</span>
                  <span class="canvas-block canvas-block--a" />
                  <span class="canvas-block canvas-block--b" />
                  <span class="canvas-warm" />
                  <span class="canvas-line" />
                  <span v-if="!supportsLight" class="mode-lock">
                    <Lock :size="10" :stroke-width="1.6" />
                    DARK ONLY
                  </span>
                </div>
                <div class="mode-card__foot">
                  <span class="mode-card__name">LIGHT / 01</span>
                  <span class="mode-card__state">
                    <Lock v-if="!supportsLight" :size="11" :stroke-width="1.6" />
                    <Check v-else-if="isLight" :size="11" :stroke-width="2" />
                    {{ !supportsLight ? 'DARK ONLY' : isLight ? 'ACTIVE' : 'SWITCH' }}
                  </span>
                </div>
              </button>

              <button
                type="button"
                class="mode-card"
                :class="{ 'is-active': !isLight, 'is-disabled': !supportsDark }"
                :aria-pressed="!isLight"
                :disabled="!supportsDark"
                @click="changeMode('dark', $event)"
              >
                <div
                  class="mode-canvas"
                  :class="[`mode-canvas--${state.themeId}`, `mode-canvas--${state.themeId}-dark`]"
                  aria-hidden="true"
                >
                  <span class="canvas-top" />
                  <span class="canvas-side" />
                  <span class="canvas-hero">02</span>
                  <span class="canvas-block canvas-block--a" />
                  <span class="canvas-block canvas-block--b" />
                  <span class="canvas-warm" />
                  <span class="canvas-line" />
                  <span v-if="!supportsDark" class="mode-lock">
                    <Lock :size="10" :stroke-width="1.6" />
                    LIGHT ONLY
                  </span>
                </div>
                <div class="mode-card__foot">
                  <span class="mode-card__name">DARK / 02</span>
                  <span class="mode-card__state">
                    <Lock v-if="!supportsDark" :size="11" :stroke-width="1.6" />
                    <Check v-else-if="!isLight" :size="11" :stroke-width="2" />
                    {{ !supportsDark ? 'LIGHT ONLY' : !isLight ? 'ACTIVE' : 'SWITCH' }}
                  </span>
                </div>
              </button>
            </div>

            <div class="theme-slots">
              <div class="slots-head">
                <span>THEME SLOTS</span>
                <span>新增皮肤 = token 文件 + Dashboard experience 绑定</span>
              </div>
              <div class="slot-grid">
                <button
                  v-for="theme in AVAILABLE_THEMES"
                  :key="theme.id"
                  type="button"
                  class="slot"
                  :class="[`slot--${theme.id}`, { 'is-active': state.themeId === theme.id }]"
                  :aria-pressed="state.themeId === theme.id"
                  @click="chooseTheme(theme.id, $event)"
                >
                  <span class="slot__swatch" :class="`slot__swatch--${theme.id}`">
                    <i v-for="dot in 4" :key="dot" />
                  </span>
                  <span class="slot__copy">
                    <strong>{{ theme.label.toUpperCase() }}</strong>
                    <small>{{ theme.caption }} · GEN.0{{ theme.generation }}</small>
                  </span>
                  <span class="slot__state">
                    <Check v-if="state.themeId === theme.id" :size="10" :stroke-width="2" />
                    {{ state.themeId === theme.id ? 'ACTIVE' : 'AVAILABLE' }}
                  </span>
                </button>
              </div>
            </div>

            <div v-if="state.themeId === 'techwear'" class="techwear-backdrop">
              <div class="techwear-backdrop__preview"
                :style="backdropState.dataUrl ? { backgroundImage: `url(${backdropState.dataUrl})` } : undefined"
              >
                <span v-if="!backdropState.dataUrl">DEFAULT / TACTICAL FIELD</span>
              </div>

              <div class="techwear-backdrop__copy">
                <span class="techwear-backdrop__kicker">
                  <ImagePlus :size="12" :stroke-width="1.5" />
                  TECHWEAR BACKDROP
                </span>
                <strong>{{ backdropState.name ?? 'DEFAULT / GENERATED FIELD' }}</strong>
                <p>替换整个 Techwear 主题的背景图，大图会自动降采样压缩。只保存在本机 localStorage，不进入 Workspace 或 .ditto 导出。</p>
                <small v-if="backdropState.error">{{ backdropState.error }}</small>
              </div>

              <div class="techwear-backdrop__actions">
                <button type="button" @click="openBackdropPicker">
                  <ImagePlus :size="12" :stroke-width="1.6" />
                  CHOOSE IMAGE
                </button>
                <button v-if="hasBackdrop" type="button" class="is-quiet" @click="clearBackdrop">
                  <RotateCcw :size="12" :stroke-width="1.6" />
                  RESET
                </button>
                <input
                  ref="backdropInput"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  class="techwear-backdrop__input"
                  @change="onBackdropChange"
                />
              </div>
            </div>

            <div class="token-preview">
              <div class="type-specimen">
                <span class="specimen-label">{{ fontLabel }}</span>
                <span class="specimen-type">Aa<span>02</span></span>
                <div class="specimen-scale">
                  <span>DISPLAY 54</span>
                  <span>BODY 12</span>
                  <span>MONO 08</span>
                </div>
              </div>
              <div class="swatch-board">
                <span class="specimen-label">SEMANTIC TOKENS</span>
                <div class="swatches">
                  <span class="swatch"><i class="swatch__bg" />BG</span>
                  <span class="swatch"><i class="swatch__surface" />SURFACE</span>
                  <span class="swatch"><i class="swatch__line" />LINE</span>
                  <span class="swatch"><i class="swatch__text" />TEXT</span>
                  <span class="swatch"><i class="swatch__accent" />ACCENT</span>
                  <span class="swatch"><i class="swatch__warm" />WARM</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="panel panel--architecture">
          <div class="panel-head">
            <div class="panel-head__title">
              <Layers :size="14" :stroke-width="1.5" />
              <span>ARCHITECTURE</span>
              <span class="panel-head__zh">三层底座</span>
            </div>
            <span class="panel-head__meta">03 / SEED BUILD</span>
          </div>
          <div class="architecture-grid">
            <article v-for="layer in architecture" :key="layer.index" class="layer">
              <div class="layer-head">
                <span class="layer-index">{{ layer.index }}</span>
                <span class="layer-state">{{ layer.state }}</span>
              </div>
              <h3>{{ layer.name }}</h3>
              <span class="layer-zh">{{ layer.zh }}</span>
              <p>{{ layer.body }}</p>
            </article>
          </div>
        </section>
      </div>

      <aside class="settings-side">
        <WorkspaceDataPanel />
        <CloudSyncPanel />

        <section class="panel">
          <div class="panel-head">
            <div class="panel-head__title">
              <Monitor :size="14" :stroke-width="1.5" />
              <span>RUNTIME</span>
            </div>
            <span class="panel-head__meta">LIVE</span>
          </div>
          <dl class="runtime">
            <div><dt>APP</dt><dd>DITTO V{{ appMeta.version }}</dd></div>
            <div><dt>ELECTRON</dt><dd>{{ appMeta.electron }}</dd></div>
            <div><dt>PLATFORM</dt><dd>{{ platformLabel }}</dd></div>
            <div><dt>THEME</dt><dd>{{ activeTheme.label.toUpperCase() }}.{{ state.mode.toUpperCase() }}</dd></div>
            <div><dt>DATA</dt><dd>LOCAL JSON</dd></div>
            <div><dt>NETWORK</dt><dd class="is-muted">NOT REQUIRED</dd></div>
          </dl>
          <div class="runtime-note">
            <ShieldCheck :size="13" :stroke-width="1.5" />
            <span>contextIsolation / sandbox / typed IPC</span>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div class="panel-head__title">
              <Keyboard :size="14" :stroke-width="1.5" />
              <span>SHORTCUTS</span>
            </div>
            <span class="panel-head__meta">GLOBAL</span>
          </div>
          <ul class="shortcuts">
            <li v-for="shortcut in shortcuts" :key="shortcut.keys">
              <span class="keys">
                <kbd v-for="key in shortcut.keys.split(' ')" :key="key">{{ key }}</kbd>
              </span>
              <span class="shortcut-copy">
                <span>{{ shortcut.label }}</span>
                <small>{{ shortcut.zh }}</small>
              </span>
            </li>
          </ul>
        </section>

        <section class="panel panel--about">
          <div class="about-mark">
            <span v-for="dot in 9" :key="dot" :class="{ 'is-lit': dot === 3 || dot === 7 }" />
          </div>
          <h3>DITTO</h3>
          <p>
            一个给自己用的桌面工具载体。先有壳与秩序，再慢慢长出真正有用的模块。
          </p>
          <div class="about-foot">
            <span>SEED BUILD / 0.1.0</span>
            <Cpu :size="12" :stroke-width="1.4" />
          </div>
        </section>

        <RouterLink class="modules-link" to="/modules">
          <span>
            <span class="modules-link__kicker">EXTENSION LAYER</span>
            <span class="modules-link__title">BROWSE MODULES</span>
          </span>
          <ArrowUpRight :size="16" :stroke-width="1.4" />
        </RouterLink>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.settings-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  min-height: 0;
  padding: 22px var(--page-pad) 18px;
  overflow: auto;
}

.page-head {
  display: flex;
  gap: 32px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}

.kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.13em;
}

.kicker__index {
  color: var(--accent);
}

.kicker__sep {
  color: var(--line-strong);
}

.kicker__muted {
  color: var(--text-faint);
}

h1 {
  display: flex;
  gap: 14px;
  align-items: baseline;
  margin: 15px 0 10px;
  font-family: var(--font-display);
  font-size: clamp(34px, 4vw, 54px);
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 0.95;
}

h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.15em;
}

.page-head > div > p {
  max-width: 540px;
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.8;
}

.page-stats {
  display: flex;
  flex: 0 0 auto;
  padding-bottom: 3px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 82px;
  padding: 0 16px;
  border-left: 1px solid var(--line);
}

.stat:first-child {
  border-left: 0;
}

.stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.11em;
}

.stat strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1;
}

.stat small {
  margin-left: 3px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
}

.settings-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: var(--gap);
  align-items: start;
}

.settings-main,
.settings-side {
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  min-width: 0;
}

.panel {
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 36px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
}

.panel-head__title {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.panel-head__title svg {
  color: var(--accent);
}

.panel-head__zh {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  letter-spacing: 0.02em;
}

.panel-head__meta {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.panel-body {
  padding: 18px;
}

.section-copy {
  display: flex;
  gap: 18px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 13px;
}

.section-copy h2 {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: -0.015em;
}

.section-copy p {
  max-width: 430px;
  margin: 0;
  color: var(--text-faint);
  font-size: 10px;
  line-height: 1.6;
  text-align: right;
}

.mode-cards {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.mode-card {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 1px;
  background: var(--bg);
  text-align: left;
  transition:
    border-color 180ms var(--ease-out),
    transform 180ms var(--ease-out);
}

.mode-card:hover:not(:disabled) {
  border-color: var(--line-strong);
}

.mode-card.is-active {
  border-color: var(--accent);
}

.mode-card.is-disabled {
  cursor: not-allowed;
}

.mode-card.is-disabled:hover {
  border-color: var(--line);
}

.mode-canvas {
  --p-bg: #0c0d0f;
  --p-surface: #141619;
  --p-line: #292d32;
  --p-soft: #20242a;
  --p-text: #eeede8;
  --p-accent: #5d7590;
  --p-warm: #cec7b8;
  position: relative;
  height: 133px;
  overflow: hidden;
  background: var(--p-bg);
  transition:
    filter 220ms var(--ease-out),
    opacity 220ms var(--ease-out);
}

.mode-canvas--business-light {
  --p-bg: #efede7;
  --p-surface: #f8f6f1;
  --p-line: #d3cfc4;
  --p-soft: #e4e0d7;
  --p-text: #17191c;
  --p-accent: #5b7390;
  --p-warm: #d4cdbd;
}

.mode-canvas--industrial-light,
.mode-canvas--industrial-dark {
  --p-bg: #07111a;
  --p-surface: #0b1822;
  --p-line: #284553;
  --p-soft: #122632;
  --p-text: #d7e2e6;
  --p-accent: #e46b3a;
  --p-warm: #c65f34;
}

.mode-canvas--terminal-light,
.mode-canvas--terminal-dark {
  --p-bg: #080604;
  --p-surface: #0d0a07;
  --p-line: #4a301b;
  --p-soft: #1d140c;
  --p-text: #e6b979;
  --p-accent: #ff9d42;
  --p-warm: #d07b32;
}

.mode-canvas--blackline-light,
.mode-canvas--blackline-dark {
  --p-bg: #030505;
  --p-surface: #060909;
  --p-line: #284342;
  --p-soft: #0a1010;
  --p-text: #f1f5f3;
  --p-accent: #83f5e5;
  --p-warm: #dbe7e3;
}

.mode-canvas--thermal-light,
.mode-canvas--thermal-dark {
  --p-bg: #050505;
  --p-surface: #0b0b0b;
  --p-line: #393936;
  --p-soft: #151515;
  --p-text: #f4f1e9;
  --p-accent: #ff4438;
  --p-warm: #f2efe6;
}

.mode-canvas--glass-light,
.mode-canvas--glass-dark {
  --p-bg: #425a58;
  --p-surface: rgb(255 255 255 / 14%);
  --p-line: rgb(255 255 255 / 28%);
  --p-soft: rgb(255 255 255 / 9%);
  --p-text: #f4f7f5;
  --p-accent: rgb(222 236 255 / 84%);
  --p-warm: rgb(239 237 230 / 90%);
  background:
    radial-gradient(circle at 76% 16%, #d8ded0 0, transparent 46%),
    linear-gradient(148deg, #3c5555, #87968d 54%, #223a40);
}

.mode-canvas--scifi-light,
.mode-canvas--scifi-dark {
  --p-bg: #050505;
  --p-surface: #0a0a0a;
  --p-line: #3a3a38;
  --p-soft: #151515;
  --p-text: #f2f2ef;
  --p-accent: #ad1723;
  --p-warm: #f2f2ef;
  background:
    linear-gradient(135deg, transparent 0 66%, rgb(255 255 255 / 9%) 66% 67%, transparent 67%),
    #050505;
}

.mode-canvas--hangar-light,
.mode-canvas--hangar-dark {
  --p-bg: color-mix(in srgb, #1a1a21 4%, #ffffff);
  --p-surface: #ffffff;
  --p-line: #1a1a21;
  --p-soft: color-mix(in srgb, #1a1a21 8%, #ffffff);
  --p-text: #1a1a21;
  --p-accent: #1a1a21;
  --p-warm: color-mix(in srgb, #1a1a21 18%, #ffffff);
  background:
    linear-gradient(90deg, transparent 0 49.6%, rgb(26 26 33 / 7%) 50%, transparent 50.4%)
      0 0 / 32px 32px,
    linear-gradient(rgb(26 26 33 / 7%) 1px, transparent 1px) 0 0 / 32px 32px,
    var(--p-bg);
}

.mode-canvas--retro-futurism-light,
.mode-canvas--retro-futurism-dark {
  --p-bg: #e7dfcc;
  --p-surface: #f1ead9;
  --p-line: #111111;
  --p-soft: #d8cdb7;
  --p-text: #111111;
  --p-accent: #d9341b;
  --p-warm: #111111;
  background:
    linear-gradient(rgb(17 17 17 / 7%) 1px, transparent 1px) 0 0 / 16px 16px,
    linear-gradient(90deg, rgb(17 17 17 / 7%) 1px, transparent 1px) 0 0 / 16px 16px,
    var(--p-bg);
}

.mode-canvas--retro-futurism-light .canvas-hero,
.mode-canvas--retro-futurism-dark .canvas-hero {
  background: #111111;
  color: #f4eddd;
  box-shadow: inset -4px 0 0 #d9341b;
}

.mode-canvas--retro-futurism-light .canvas-line,
.mode-canvas--retro-futurism-dark .canvas-line {
  background: #111111;
  opacity: 0.9;
}

.mode-canvas--retro-futurism-light .canvas-block,
.mode-canvas--retro-futurism-dark .canvas-block {
  border: 1px solid #111111;
  border-radius: 0;
}

.mode-canvas--retro-futurism-light .canvas-warm,
.mode-canvas--retro-futurism-dark .canvas-warm {
  border-radius: 0;
  background: #d9341b;
}

.mode-canvas--techwear-light,
.mode-canvas--techwear-dark {
  --p-bg: #070a09;
  --p-surface: rgb(255 255 255 / 6%);
  --p-line: rgb(255 255 255 / 14%);
  --p-soft: rgb(255 255 255 / 8%);
  --p-text: #eff6ee;
  --p-accent: #d8ff3f;
  --p-warm: #d8ff3f;
  background:
    radial-gradient(circle at 76% 16%, rgb(216 255 63 / 18%), transparent 48%),
    linear-gradient(148deg, #1a211c, #070a09 66%);
}

.mode-canvas--techwear-light .canvas-hero,
.mode-canvas--techwear-dark .canvas-hero {
  color: rgb(216 255 63 / 22%);
}

.mode-canvas--techwear-light .canvas-block,
.mode-canvas--techwear-dark .canvas-block {
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 8px;
  background: rgb(255 255 255 / 6%);
}

.mode-canvas--techwear-light .canvas-warm,
.mode-canvas--techwear-dark .canvas-warm {
  border-radius: 8px;
  background: #d8ff3f;
}

.mode-card.is-disabled .mode-canvas {
  filter: grayscale(0.7) brightness(0.55);
  opacity: 0.52;
}

.mode-canvas--industrial-light .canvas-hero,
.mode-canvas--industrial-dark .canvas-hero,
.mode-canvas--terminal-light .canvas-hero,
.mode-canvas--terminal-dark .canvas-hero,
.mode-canvas--blackline-light .canvas-hero,
.mode-canvas--blackline-dark .canvas-hero,
.mode-canvas--thermal-light .canvas-hero,
.mode-canvas--thermal-dark .canvas-hero,
.mode-canvas--glass-light .canvas-hero,
.mode-canvas--glass-dark .canvas-hero,
.mode-canvas--scifi-light .canvas-hero,
.mode-canvas--scifi-dark .canvas-hero {
  color: #0a0d0f;
}

.mode-canvas--scifi-light .canvas-hero,
.mode-canvas--scifi-dark .canvas-hero {
  color: #f2f2ef;
}

.mode-lock {
  position: absolute;
  inset: 0;
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  background: rgb(0 0 0 / 32%);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.canvas-top {
  position: absolute;
  top: 8px;
  right: 8px;
  left: 8px;
  height: 9px;
  border-bottom: 1px solid var(--p-line);
}

.canvas-side {
  position: absolute;
  top: 25px;
  bottom: 8px;
  left: 8px;
  width: 19px;
  border-right: 1px solid var(--p-line);
}

.canvas-hero {
  position: absolute;
  top: 29px;
  left: 35px;
  width: 46%;
  height: 54px;
  padding: 10px 6px 0;
  background: var(--p-accent);
  color: #f4f2ed;
  font-family: var(--font-display);
  font-size: 32px;
  letter-spacing: -0.06em;
  line-height: 1;
}

.canvas-block {
  position: absolute;
  border: 1px solid var(--p-line);
  background: var(--p-surface);
}

.canvas-block--a {
  top: 29px;
  right: 8px;
  width: 34%;
  height: 25px;
}

.canvas-block--b {
  top: 59px;
  right: 8px;
  width: 34%;
  height: 24px;
}

.canvas-warm {
  position: absolute;
  right: 8px;
  bottom: 8px;
  left: 35px;
  height: 23px;
  background: var(--p-warm);
}

.canvas-line {
  position: absolute;
  bottom: 14px;
  left: 43px;
  width: 28%;
  height: 1px;
  background: color-mix(in srgb, var(--p-text) 26%, transparent);
}

.mode-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 31px;
  padding: 0 10px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.mode-card__name {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.mode-card__state {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.mode-card.is-active .mode-card__state {
  color: var(--accent);
}

.theme-slots {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.techwear-backdrop {
  display: grid;
  grid-template-columns: 154px minmax(0, 1fr) auto;
  gap: 14px;
  align-items: center;
  margin-top: 12px;
  padding: 11px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: var(--surface);
}

.techwear-backdrop__preview {
  display: grid;
  height: 82px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 2px;
  background-color: #080a09;
  background-position: center;
  background-size: cover;
  place-items: center;
}

.techwear-backdrop__preview span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.12em;
}

.techwear-backdrop__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.techwear-backdrop__kicker {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.12em;
}

.techwear-backdrop__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.techwear-backdrop__copy p {
  margin: 0;
  color: var(--text-muted);
  font-size: 9px;
  line-height: 1.55;
}

.techwear-backdrop__copy small {
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.techwear-backdrop__actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: stretch;
}

.techwear-backdrop__actions button {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  height: 29px;
  padding: 0 11px;
  border: 1px solid var(--line-strong);
  border-radius: 2px;
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  cursor: pointer;
}

.techwear-backdrop__actions button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.techwear-backdrop__actions button.is-quiet {
  border-color: var(--line);
  color: var(--text-muted);
}

.techwear-backdrop__input {
  display: none;
}

@media (max-width: 900px) {
  .techwear-backdrop {
    grid-template-columns: 120px minmax(0, 1fr);
  }

  .techwear-backdrop__actions {
    grid-column: 1 / 3;
    flex-direction: row;
  }
}

.slots-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 9px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.slots-head span:last-child {
  font-family: var(--font-body);
  font-size: 9px;
  letter-spacing: 0.01em;
}

.slot-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.slot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 1px;
  background: transparent;
  text-align: left;
  transition:
    border-color 160ms var(--ease-out),
    background-color 160ms var(--ease-out);
}

.slot:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.slot.is-active {
  border-color: var(--accent);
  background: var(--surface-hover);
}

.slot__swatch {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 24px;
  height: 24px;
  padding: 3px;
  border: 1px solid var(--line);
  background: #0c0d0f;
}

.slot__swatch i {
  flex: 1;
  background: #1a1d21;
}

.slot__swatch i:nth-child(2) {
  background: #5d7590;
}

.slot__swatch i:nth-child(3) {
  background: #cec7b8;
}

.slot__swatch i:nth-child(4) {
  background: #30353b;
}

.slot__swatch--industrial {
  background: #101b26;
}

.slot__swatch--industrial i {
  background: #1a2e3e;
}

.slot__swatch--industrial i:nth-child(2) {
  background: #e2663a;
}

.slot__swatch--industrial i:nth-child(3) {
  background: #9eb3c4;
}

.slot__swatch--industrial i:nth-child(4) {
  background: #2f4a5d;
}

.slot__swatch--terminal {
  background: #0a0907;
}

.slot__swatch--terminal i {
  background: #2e2117;
}

.slot__swatch--terminal i:nth-child(2) {
  background: #d28b45;
}

.slot__swatch--terminal i:nth-child(3) {
  background: #7d572f;
}

.slot__swatch--terminal i:nth-child(4) {
  background: #4b3522;
}

.slot__swatch--blackline {
  background: #020404;
}

.slot__swatch--blackline i {
  background: #0a1313;
}

.slot__swatch--blackline i:nth-child(2) {
  background: #83f5e5;
}

.slot__swatch--blackline i:nth-child(3) {
  background: #f1f5f3;
}

.slot__swatch--blackline i:nth-child(4) {
  background: #284342;
}

.slot__swatch--thermal {
  background: #050505;
}

.slot__swatch--thermal i {
  background: #151515;
}

.slot__swatch--thermal i:nth-child(2) {
  background: #f4f1e9;
}

.slot__swatch--thermal i:nth-child(3) {
  background: #ff4438;
}

.slot__swatch--thermal i:nth-child(4) {
  background: #393936;
}

.slot__swatch--glass {
  background:
    radial-gradient(circle at 72% 15%, #d8ded0 0, transparent 48%),
    linear-gradient(145deg, #3c5555, #87968d 55%, #223a40);
  border-color: rgb(255 255 255 / 30%);
}

.slot__swatch--glass i {
  background: rgb(255 255 255 / 18%);
}

.slot__swatch--glass i:nth-child(2) {
  background: rgb(255 255 255 / 52%);
}

.slot__swatch--glass i:nth-child(3) {
  background: rgb(226 236 255 / 42%);
}

.slot__swatch--glass i:nth-child(4) {
  background: rgb(255 255 255 / 9%);
}

.slot__swatch--scifi {
  background: #050505;
  border-color: #3a3a38;
}

.slot__swatch--scifi i {
  background: #1a1a1a;
}

.slot__swatch--scifi i:nth-child(2) {
  background: #ad1723;
}

.slot__swatch--scifi i:nth-child(3) {
  background: #f2f2ef;
}

.slot__swatch--scifi i:nth-child(4) {
  background: #5d5d5a;
}

.slot__swatch--hangar {
  background: #ffffff;
  border-color: #1a1a21;
}

.slot__swatch--hangar i {
  background: #1a1a21;
}

.slot__swatch--hangar i:nth-child(2) {
  background: #1a1a21;
}

.slot__swatch--hangar i:nth-child(3) {
  background: #c9c9ce;
}

.slot__swatch--hangar i:nth-child(4) {
  background: #ffffff;
}

.slot__swatch--retro-futurism {
  background: #e7dfcc;
  border-color: #111111;
}

.slot__swatch--retro-futurism i {
  background: #111111;
}

.slot__swatch--retro-futurism i:nth-child(2) {
  background: #d9341b;
}

.slot__swatch--retro-futurism i:nth-child(3) {
  background: #f4eddd;
}

.slot__swatch--techwear {
  background:
    radial-gradient(circle at 74% 20%, rgb(216 255 63 / 24%), transparent 52%),
    #070a09;
  border-color: rgb(216 255 63 / 28%);
}

.slot__swatch--techwear i {
  background: rgb(255 255 255 / 12%);
}

.slot__swatch--techwear i:nth-child(2) {
  background: rgb(255 255 255 / 26%);
}

.slot__swatch--techwear i:nth-child(3) {
  background: #d8ff3f;
}

.slot__swatch--techwear i:nth-child(4) {
  background: rgb(216 255 63 / 34%);
}

.slot__swatch--retro-futurism i:nth-child(4) {
  background: #5f5a4e;
}

.slot__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.slot__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  font-weight: 400;
  letter-spacing: 0.07em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slot__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.slot__state {
  display: flex;
  gap: 4px;
  align-items: center;
  width: 100%;
  padding-top: 5px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.slot.is-active .slot__state {
  color: var(--accent);
}

.token-preview {
  display: grid;
  grid-template-columns: 1fr 1.2fr;
  gap: 0;
  margin-top: 18px;
  border: 1px solid var(--line);
}

.type-specimen {
  display: flex;
  flex-direction: column;
  padding: 13px;
  border-right: 1px solid var(--line);
}

.specimen-label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.11em;
}

.specimen-type {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding: 7px 0 4px;
  font-family: var(--font-display);
  font-size: 47px;
  font-weight: 400;
  letter-spacing: -0.07em;
  line-height: 0.9;
}

.specimen-type span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0;
}

.specimen-scale {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.swatch-board {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 13px;
}

.swatches {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.swatch {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.swatch i {
  display: block;
  height: 21px;
  border: 1px solid var(--line);
}

.swatch__bg {
  background: var(--bg);
}

.swatch__surface {
  background: var(--surface);
}

.swatch__line {
  background: var(--line);
}

.swatch__text {
  background: var(--text);
}

.swatch__accent {
  background: var(--accent-fill);
}

.swatch__warm {
  background: var(--warm);
}

.architecture-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--line);
}

.layer {
  display: flex;
  flex-direction: column;
  min-height: 150px;
  padding: 14px;
  background: var(--surface);
}

.layer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.layer-index {
  color: var(--accent);
}

.layer-state {
  color: var(--text-faint);
}

.layer h3 {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.08em;
}

.layer-zh {
  padding-top: 2px;
  color: var(--text-faint);
  font-size: 9px;
}

.layer p {
  flex: 1;
  margin: 13px 0 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.65;
}

.runtime {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 5px 13px;
}

.runtime div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}

.runtime div:last-child {
  border-bottom: 0;
}

.runtime dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.runtime dd {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.runtime dd.is-muted {
  color: var(--text-faint);
}

.runtime-note {
  display: flex;
  gap: 7px;
  align-items: center;
  padding: 10px 13px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.02em;
}

.runtime-note svg {
  color: var(--accent);
}

.shortcuts {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 5px 13px;
  list-style: none;
}

.shortcuts li {
  display: flex;
  gap: 9px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid var(--line-soft);
}

.shortcuts li:last-child {
  border-bottom: 0;
}

.keys {
  display: flex;
  gap: 3px;
}

.keys kbd {
  padding: 2px 4px;
  border: 1px solid var(--line);
  border-radius: 1px;
  background: var(--surface-sunken);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  line-height: 1.2;
}

.shortcut-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  text-align: right;
}

.shortcut-copy span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.shortcut-copy small {
  color: var(--text-faint);
  font-size: 8px;
  opacity: 0.62;
}

.panel--about {
  padding: 16px;
}

.about-mark {
  display: grid;
  grid-template-columns: repeat(3, 4px);
  gap: 3px;
  margin-bottom: 14px;
}

.about-mark span {
  width: 4px;
  height: 4px;
  background: var(--line-strong);
}

.about-mark span.is-lit {
  background: var(--accent);
}

.panel--about h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.16em;
}

.panel--about p {
  margin: 8px 0 14px;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.7;
}

.about-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.modules-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px;
  border: 1px solid var(--accent-fill);
  border-radius: var(--radius-card);
  background: var(--accent-fill);
  color: var(--on-accent);
  transition:
    background-color 180ms var(--ease-out),
    transform 180ms var(--ease-out);
}

.modules-link:hover {
  background: var(--accent-fill-hover);
  transform: translateY(-1px);
}

.modules-link > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.modules-link__kicker {
  color: color-mix(in srgb, var(--on-accent) 55%, transparent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.1em;
}

.modules-link__title {
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

@media (max-width: 1180px) {
  .page-stats {
    display: none;
  }

  .settings-layout {
    grid-template-columns: minmax(0, 1fr) 280px;
  }

  .settings-view {
    padding-top: 18px;
  }

  .slot__state {
    font-size: 0;
  }

  .slot__state svg {
    width: 9px;
    height: 9px;
  }
}

@media (max-width: 980px) {
  .settings-layout {
    grid-template-columns: 1fr;
  }

  .settings-side {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .settings-side .panel--about,
  .settings-side .modules-link {
    grid-column: span 1;
  }

  .architecture-grid {
    grid-template-columns: 1fr;
  }

  .layer {
    min-height: 120px;
  }
}

@media (max-width: 760px) {
  .mode-cards,
  .slot-grid,
  .token-preview,
  .settings-side {
    grid-template-columns: 1fr;
  }

  .type-specimen {
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }

  .section-copy {
    display: block;
  }

  .section-copy p {
    margin-top: 4px;
    text-align: left;
  }
}

/* Readability pass: Settings is an operating surface, not a micro-label poster. */
.page-head > div > p {
  font-size: 13px;
  line-height: 1.75;
}

.kicker {
  font-size: 9px;
}

.stat span {
  font-size: 8px;
}

.stat strong {
  font-size: 24px;
}

.stat small {
  font-size: 8px;
}

.panel-head {
  height: 40px;
}

.panel-head__title {
  font-size: 9px;
}

.panel-head__zh {
  font-size: 10px;
}

.panel-head__meta {
  font-size: 8px;
}

.section-copy h2 {
  font-size: 18px;
}

.section-copy p {
  font-size: 12px;
  line-height: 1.65;
}

.mode-card__name,
.mode-card__state {
  font-size: 8px;
}

.slots-head {
  font-size: 8px;
}

.slots-head span:last-child {
  font-size: 10px;
}

.slot__copy strong {
  font-size: 8px;
}

.slot__copy small {
  font-size: 7px;
}

.slot__state {
  font-size: 7px;
}

.specimen-label,
.specimen-scale,
.swatch {
  font-size: 7px;
}

.layer h3 {
  font-size: 10px;
}

.layer-zh {
  font-size: 10px;
}

.layer p {
  font-size: 11px;
}

.runtime dt {
  font-size: 7px;
}

.runtime dd {
  font-size: 9px;
}

.runtime-note {
  font-size: 7px;
}

.shortcut-copy span {
  font-size: 7px;
}

.shortcut-copy small {
  font-size: 9px;
}

.panel--about p {
  font-size: 11px;
}

.modules-link__kicker {
  font-size: 7px;
}

.modules-link__title {
  font-size: 16px;
}
</style>
