<script setup lang="ts">
import { computed } from 'vue'
import {
  ArrowUpRight,
  Check,
  Cpu,
  Keyboard,
  Layers,
  Monitor,
  Palette,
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
import WorkspaceDataPanel from '@renderer/components/WorkspaceDataPanel.vue'
import CloudSyncPanel from '@renderer/components/CloudSyncPanel.vue'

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

const shortcuts = [
  { keys: 'CTRL K', label: 'COMMAND PALETTE', zh: '全局命令' },
  { keys: 'CTRL SHIFT L', label: 'INVERT MODE', zh: '明暗反色' },
  { keys: 'ESC', label: 'CLOSE LAYER', zh: '关闭浮层' }
]

const systemLayers = [
  { index: '01', name: 'CARRIER SHELL', state: 'ONLINE', body: '窗口、路由、主题体验注册表。' },
  { index: '02', name: 'CAPABILITY LAYER', state: 'SEEDED', body: 'preload 安全桥与受限系统能力。' },
  { index: '03', name: 'EXTENSION LAYER', state: '06 MODULES', body: '静态注册的模块外壳与契约。' }
]

function changeMode(mode: ColorMode, event: MouseEvent): void {
  setMode(mode, { x: event.clientX, y: event.clientY })
}

function chooseTheme(themeId: ThemeId, event: MouseEvent): void {
  setTheme(themeId, { x: event.clientX, y: event.clientY })
}
</script>

<template>
  <section class="sf-settings">
    <header class="sf-settings__head">
      <div>
        <div class="sf-settings__kicker">
          <span class="sf-red">// ACCESS POINT</span>
          <span>SETTINGS / PREFERENCES</span>
        </div>
        <h1>SYSTEM <em>SETTINGS</em></h1>
        <p>
          当前开放 Business、Sci-Fi、实验性的 Hangar、亮色单模式的 Retro-Futurism 与暗色玻璃的 Techwear。
          Sci-Fi 的 Dark / Light 是同一套 HUD 的反色版本，暗红信号保持不变；Hangar 与 Retro-Futurism 是
          亮色单模式，Techwear 是暗色单模式；其他主题作为 checkpoint 保留在代码里。
        </p>
      </div>
      <div class="sf-settings__stats">
        <div><span>THEME</span><strong>{{ themeNumber }}<small>/ {{ String(AVAILABLE_THEMES.length).padStart(2, '0') }}</small></strong></div>
        <div><span>MODE</span><strong>{{ isLight ? 'LIGHT' : 'DARK' }}</strong></div>
        <div><span>STORAGE</span><strong>LOCAL</strong></div>
      </div>
    </header>

    <div class="sf-settings__grid">
      <div class="sf-settings__main">
        <section class="sf-panel sf-panel--appearance">
          <div class="sf-panel__head">
            <span><Palette :size="12" :stroke-width="1.4" /> APPEARANCE / 外观</span>
            <span>01 / THEME ENGINE</span>
          </div>

          <div class="sf-panel__body">
            <div class="sf-section-copy">
              <span class="sf-section-copy__code">ACTIVE SET / 05</span>
              <p>当前可用五套体验：默认 Business、参考还原的 Sci-Fi、亮色单模式的 Hangar、米黄图纸底的 Retro-Futurism，以及暗色磨砂玻璃的 Techwear。</p>
            </div>

            <div class="sf-theme-select">
              <button
                v-for="theme in AVAILABLE_THEMES"
                :key="theme.id"
                type="button"
                class="sf-theme-card"
                :class="{ 'is-active': state.themeId === theme.id }"
                :aria-pressed="state.themeId === theme.id"
                @click="chooseTheme(theme.id, $event)"
              >
                <span class="sf-theme-card__preview" :class="`sf-theme-card__preview--${theme.id}`" aria-hidden="true">
                  <span />
                  <span />
                  <i />
                </span>
                <span class="sf-theme-card__copy">
                  <strong>{{ theme.label.toUpperCase() }}</strong>
                  <small>{{ theme.caption }} / GEN.0{{ theme.generation }}</small>
                </span>
                <span class="sf-theme-card__state">
                  <Check v-if="state.themeId === theme.id" :size="11" :stroke-width="1.8" />
                  {{ state.themeId === theme.id ? 'ACTIVE' : 'SELECT' }}
                </span>
              </button>
            </div>

            <div class="sf-mode-head">
              <span class="sf-section-copy__code">COLOR MODE / INVERT</span>
              <p>{{ activeTheme.label }} 支持 Dark 与 Light 反色。切换只翻转明度，不改变暗红信号。</p>
            </div>

            <div class="sf-mode-select">
              <button
                type="button"
                class="sf-mode-card"
                :class="{ 'is-active': isLight }"
                :aria-pressed="isLight"
                @click="changeMode('light', $event)"
              >
                <span class="sf-mode-card__canvas sf-mode-card__canvas--light" aria-hidden="true">
                  <i /><b /><em />
                </span>
                <span class="sf-mode-card__foot">
                  <span>LIGHT / 01</span>
                  <span>{{ isLight ? 'ACTIVE' : 'INVERT' }}</span>
                </span>
              </button>

              <button
                type="button"
                class="sf-mode-card"
                :class="{ 'is-active': !isLight }"
                :aria-pressed="!isLight"
                @click="changeMode('dark', $event)"
              >
                <span class="sf-mode-card__canvas sf-mode-card__canvas--dark" aria-hidden="true">
                  <i /><b /><em />
                </span>
                <span class="sf-mode-card__foot">
                  <span>DARK / 02</span>
                  <span>{{ !isLight ? 'ACTIVE' : 'INVERT' }}</span>
                </span>
              </button>
            </div>

            <div class="sf-setting-note">
              <span>NOTE</span>
              <p>Light 是完整的反色 HUD：纸白背景、黑色线框、同一颗 #ad1723 信号。</p>
            </div>
          </div>
        </section>

        <section class="sf-panel">
          <div class="sf-panel__head">
            <span><Layers :size="12" :stroke-width="1.4" /> ARCHITECTURE / 三层底座</span>
            <span>02 / SEED BUILD</span>
          </div>
          <div class="sf-layers">
            <article v-for="layer in systemLayers" :key="layer.index">
              <div><span>{{ layer.index }}</span><span>{{ layer.state }}</span></div>
              <strong>{{ layer.name }}</strong>
              <p>{{ layer.body }}</p>
            </article>
          </div>
        </section>

        <section class="sf-panel sf-panel--access">
          <div class="sf-panel__head">
            <span><Layers :size="12" :stroke-width="1.4" /> ACCESS MATRIX / 访问配置</span>
            <span>03 / INITIAL SET</span>
          </div>
          <div class="sf-access-summary">
            <div class="sf-access-summary__big">
              <span>ENABLED</span>
              <strong>02<small>/ 02</small></strong>
            </div>
            <div class="sf-access-summary__channels">
              <span><i /> BUSINESS / DEFAULT</span>
              <span><i class="is-current" /> SCI-FI / REFERENCE</span>
            </div>
            <p>
              其他五套检查点保留在代码中，当前构建不暴露入口。
              默认进入 Business，Sci-Fi 是当前参考还原方向。
            </p>
          </div>
        </section>
      </div>

      <aside class="sf-settings__side">
        <WorkspaceDataPanel />
        <CloudSyncPanel />

        <section class="sf-panel">
          <div class="sf-panel__head">
            <span><Monitor :size="12" :stroke-width="1.4" /> RUNTIME</span>
            <span>LIVE</span>
          </div>
          <dl class="sf-runtime">
            <div><dt>APP</dt><dd>DITTO V{{ appMeta.version }}</dd></div>
            <div><dt>ELECTRON</dt><dd>{{ appMeta.electron }}</dd></div>
            <div><dt>PLATFORM</dt><dd>{{ platformLabel }}</dd></div>
            <div><dt>THEME</dt><dd>{{ activeTheme.label.toUpperCase() }}.{{ state.mode.toUpperCase() }}</dd></div>
            <div><dt>DATA</dt><dd>LOCAL JSON</dd></div>
            <div><dt>NETWORK</dt><dd class="is-muted">NOT REQUIRED</dd></div>
          </dl>
          <div class="sf-runtime__note">
            <ShieldCheck :size="11" :stroke-width="1.4" />
            <span>contextIsolation / sandbox / typed IPC</span>
          </div>
        </section>

        <section class="sf-panel">
          <div class="sf-panel__head">
            <span><Keyboard :size="12" :stroke-width="1.4" /> SHORTCUTS</span>
            <span>GLOBAL</span>
          </div>
          <ul class="sf-shortcuts">
            <li v-for="shortcut in shortcuts" :key="shortcut.keys">
              <span class="sf-keys">
                <kbd v-for="key in shortcut.keys.split(' ')" :key="key">{{ key }}</kbd>
              </span>
              <span><strong>{{ shortcut.label }}</strong><small>{{ shortcut.zh }}</small></span>
            </li>
          </ul>
        </section>

        <section class="sf-panel sf-panel--about">
          <div class="sf-about">
            <span class="sf-about__mark" />
            <div><strong>DITTO</strong><span>SEED BUILD / 0.1.0</span></div>
            <Cpu :size="12" :stroke-width="1.4" />
          </div>
          <p>一个给自己用的桌面工具载体。先有壳与秩序，再慢慢长出真正有用的模块。</p>
        </section>

        <RouterLink class="sf-modules-link" to="/modules">
          <span><small>EXTENSION LAYER</small><strong>BROWSE MODULES</strong></span>
          <ArrowUpRight :size="15" :stroke-width="1.4" />
        </RouterLink>
      </aside>
    </div>

    <footer class="sf-settings__foot">
      <span><i /> INITIAL SET / BUSINESS + SCI-FI</span>
      <span>05 CHECKPOINTS / RESERVED</span>
      <span>CTRL K / COMMAND</span>
    </footer>
  </section>
</template>

<style scoped>
.sf-settings {
  display: flex;
  flex-direction: column;
  gap: 13px;
  height: 100%;
  min-height: 0;
  padding: 16px 18px 18px;
  overflow: auto;
  color: var(--text);
}

.sf-settings__head {
  display: flex;
  gap: 30px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 13px;
  border-bottom: 1px solid var(--line);
}

.sf-settings__head > div:first-child {
  max-width: 700px;
}

.sf-settings__kicker {
  display: flex;
  gap: 12px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.sf-red {
  color: var(--accent);
}

.sf-settings h1 {
  margin: 12px 0 8px;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(34px, 4.3vw, 58px);
  font-weight: 400;
  letter-spacing: 0.01em;
  line-height: 0.92;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 92%, transparent);
}

.sf-settings h1 em {
  color: var(--text);
  font-style: normal;
  -webkit-text-stroke: 0;
}

.sf-settings__head p {
  max-width: 590px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.65;
}

.sf-settings__stats {
  display: flex;
  flex: 0 0 auto;
  padding-bottom: 2px;
}

.sf-settings__stats div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 78px;
  padding: 0 14px;
  border-left: 1px solid var(--line);
}

.sf-settings__stats div:first-child {
  border-left: 0;
}

.sf-settings__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.sf-settings__stats strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 400;
  line-height: 1;
}

.sf-settings__stats small {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.sf-settings__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 312px;
  gap: 8px;
  align-items: start;
}

.sf-settings__main,
.sf-settings__side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.sf-panel {
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 78%, transparent);
}

.sf-panel--appearance,
.sf-panel--access,
.sf-layers,
.sf-panel--about {
  clip-path: polygon(
    0 0,
    calc(100% - 10px) 0,
    100% 10px,
    100% 100%,
    10px 100%,
    0 calc(100% - 10px)
  );
}

.sf-panel__head {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  min-height: 30px;
  padding: 0 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-panel__head > span:first-child {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--text-soft);
}

.sf-panel__body {
  padding: 12px;
}

.sf-section-copy {
  display: flex;
  gap: 16px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 9px;
}

.sf-section-copy__code {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.07em;
}

.sf-section-copy p {
  max-width: 440px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.55;
  text-align: right;
}

.sf-theme-select {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
  margin-bottom: 14px;
}

.sf-theme-card {
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr) auto;
  gap: 9px;
  align-items: center;
  min-height: 58px;
  padding: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  clip-path: polygon(5px 0, 100% 0, calc(100% - 5px) 100%, 0 100%);
  transition:
    border-color 130ms linear,
    background-color 130ms linear;
}

.sf-theme-card:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.sf-theme-card.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}

.sf-theme-card__preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: center;
  width: 58px;
  height: 38px;
  padding: 6px;
  border: 1px solid var(--line-strong);
}

.sf-theme-card__preview span {
  display: block;
  width: 70%;
  height: 2px;
  background: currentColor;
}

.sf-theme-card__preview span:nth-child(2) {
  width: 42%;
}

.sf-theme-card__preview i {
  display: block;
  width: 100%;
  height: 7px;
  margin-top: 3px;
  background: var(--accent);
}

.sf-theme-card__preview--business {
  background: #0d0f0e;
  color: #e9e4d8;
}

.sf-theme-card__preview--business i {
  background: #e2b08d;
}

.sf-theme-card__preview--scifi {
  background: #050505;
  color: #f2f2ef;
}

.sf-theme-card__preview--scifi i {
  background: #ad1723;
}

.sf-theme-card__preview--hangar {
  background:
    linear-gradient(90deg, transparent 0 49%, rgb(26 26 33 / 14%) 50%, transparent 51%),
    #ffffff;
  color: #1a1a21;
}

.sf-theme-card__preview--hangar i {
  background: #1a1a21;
}

.sf-theme-card__preview--retro-futurism {
  background:
    linear-gradient(rgb(17 17 17 / 9%) 1px, transparent 1px) 0 0 / 8px 8px,
    #e7dfcc;
  color: #111111;
}

.sf-theme-card__preview--retro-futurism i {
  background: #d9341b;
}

.sf-theme-card__preview--techwear {
  background:
    radial-gradient(circle at 74% 20%, rgb(216 255 63 / 22%), transparent 52%),
    linear-gradient(148deg, #1a211c, #070a09 66%);
  color: #eff6ee;
}

.sf-theme-card__preview--techwear i {
  background: #d8ff3f;
}

.sf-theme-card__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.sf-theme-card__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-theme-card__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-theme-card__state {
  display: flex;
  gap: 4px;
  align-items: center;
  align-self: start;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.sf-theme-card.is-active .sf-theme-card__state {
  color: var(--accent);
}

.sf-mode-head {
  display: flex;
  gap: 16px;
  align-items: baseline;
  justify-content: space-between;
  padding-top: 2px;
  margin-bottom: 8px;
  border-top: 1px solid var(--line-soft);
}

.sf-mode-head p {
  max-width: 460px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.5;
  text-align: right;
}

.sf-mode-select {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 7px;
}

.sf-mode-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 5px;
  border: 1px solid var(--line);
  background: var(--surface);
  text-align: left;
  transition: border-color 130ms linear;
}

.sf-mode-card.is-active {
  border-color: var(--accent);
}

.sf-mode-card__canvas {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: 72px;
  padding: 12px;
  overflow: hidden;
}

.sf-mode-card__canvas--light {
  background: #f4f3ef;
  color: #0b0b0b;
}

.sf-mode-card__canvas--dark {
  background: #050505;
  color: #f2f2ef;
}

.sf-mode-card__canvas::before {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background-image: radial-gradient(currentColor 0.55px, transparent 0.8px);
  background-size: 4px 4px;
  content: '';
  opacity: 0.15;
}

.sf-mode-card__canvas i {
  position: relative;
  display: block;
  width: 44%;
  height: 2px;
  background: currentColor;
}

.sf-mode-card__canvas b {
  position: relative;
  display: block;
  width: 70%;
  height: 6px;
  margin-top: 8px;
  border: 1px solid currentColor;
}

.sf-mode-card__canvas em {
  position: relative;
  display: block;
  width: 30%;
  height: 8px;
  margin-top: 6px;
  background: #ad1723;
}

.sf-mode-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 3px 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.sf-mode-card.is-active .sf-mode-card__foot span:last-child {
  color: var(--accent);
}

.sf-setting-note {
  display: flex;
  gap: 9px;
  align-items: baseline;
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
}

.sf-setting-note > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.sf-setting-note p {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.5;
}

.sf-layers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  padding: 10px 12px;
}

.sf-layers article {
  padding: 0 11px;
  border-left: 1px solid var(--line-soft);
}

.sf-layers article:first-child {
  padding-left: 0;
  border-left: 0;
}

.sf-layers article > div {
  display: flex;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.sf-layers article > div span:first-child {
  color: var(--accent);
}

.sf-layers strong {
  display: block;
  margin-top: 9px;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 8px;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.sf-layers p {
  margin: 5px 0 0;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.5;
}

.sf-access-summary {
  display: flex;
  gap: 16px;
  align-items: center;
  padding: 11px 12px;
}

.sf-access-summary__big {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 3px;
  padding-right: 16px;
  border-right: 1px solid var(--line);
}

.sf-access-summary__big span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.07em;
}

.sf-access-summary__big strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 25px;
  font-weight: 400;
  line-height: 1;
}

.sf-access-summary__big small {
  margin-left: 3px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.sf-access-summary__channels {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 5px;
}

.sf-access-summary__channels span {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.sf-access-summary__channels i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--text-soft);
}

.sf-access-summary__channels i.is-current {
  background: var(--accent);
}

.sf-access-summary p {
  flex: 1;
  max-width: 390px;
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.5;
}

.sf-runtime {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 4px 11px;
}

.sf-runtime div {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
}

.sf-runtime div:last-child {
  border-bottom: 0;
}

.sf-runtime dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.sf-runtime dd {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 6px;
  text-align: right;
}

.sf-runtime dd.is-muted {
  color: var(--text-faint);
}

.sf-runtime__note {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 8px 11px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.sf-shortcuts {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 4px 11px 6px;
  list-style: none;
}

.sf-shortcuts li {
  display: flex;
  gap: 9px;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
}

.sf-shortcuts li:last-child {
  border-bottom: 0;
}

.sf-keys {
  display: flex;
  gap: 3px;
  flex: 0 0 auto;
}

.sf-keys kbd {
  padding: 2px 4px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 5px;
}

.sf-shortcuts li > span:last-child {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sf-shortcuts strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 5px;
  font-weight: 400;
  letter-spacing: 0.04em;
}

.sf-shortcuts small {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 7px;
}

.sf-panel--about {
  padding: 11px;
}

.sf-about {
  display: flex;
  gap: 9px;
  align-items: center;
}

.sf-about__mark {
  width: 21px;
  height: 21px;
  border: 1px solid var(--text);
  background: repeating-linear-gradient(
    135deg,
    var(--text) 0 1px,
    transparent 1px 6px
  );
}

.sf-about > div {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.sf-about strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.06em;
}

.sf-about span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
}

.sf-panel--about p {
  margin: 8px 0 0;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.55;
}

.sf-modules-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 11px;
  border: 1px solid var(--line);
  background: var(--surface);
  transition:
    border-color 130ms linear,
    background-color 130ms linear;
}

.sf-modules-link:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.sf-modules-link > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sf-modules-link small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.sf-modules-link strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.03em;
}

.sf-settings__foot {
  display: flex;
  flex: 0 0 auto;
  gap: 16px;
  align-items: center;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.sf-settings__foot span:first-child {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
}

.sf-settings__foot i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-soft);
}

.sf-settings__foot span:last-child {
  margin-left: auto;
}

@media (max-width: 1120px) {
  .sf-settings__stats {
    display: none;
  }

  .sf-settings__grid {
    grid-template-columns: minmax(0, 1fr) 270px;
  }

  .sf-layers {
    grid-template-columns: 1fr;
  }

  .sf-layers article {
    padding: 7px 0;
    border-top: 1px solid var(--line-soft);
    border-left: 0;
  }

  .sf-layers article:first-child {
    border-top: 0;
  }
}

@media (max-width: 900px) {
  .sf-settings__grid {
    grid-template-columns: 1fr;
  }

  .sf-theme-select,
  .sf-mode-select {
    grid-template-columns: 1fr;
  }
}

/* Readability pass: raise functional labels and copy out of microtype. */
.sf-settings__head p {
  font-size: 11px;
  line-height: 1.7;
}

.sf-settings__kicker {
  font-size: 8px;
}

.sf-settings__stats span {
  font-size: 7px;
}

.sf-settings__stats strong {
  font-size: 22px;
}

.sf-settings__stats small {
  font-size: 7px;
}

.sf-panel__head {
  min-height: 34px;
  font-size: 7px;
}

.sf-section-copy__code {
  font-size: 7px;
}

.sf-section-copy p {
  font-size: 10px;
  line-height: 1.6;
}

.sf-theme-card__copy strong {
  font-size: 10px;
}

.sf-theme-card__copy small {
  font-size: 6px;
}

.sf-theme-card__state {
  font-size: 6px;
}

.sf-mode-head p {
  font-size: 10px;
  line-height: 1.55;
}

.sf-mode-card__foot {
  font-size: 6px;
}

.sf-setting-note > span {
  font-size: 6px;
}

.sf-setting-note p {
  font-size: 9px;
}

.sf-layers article > div {
  font-size: 6px;
}

.sf-layers strong {
  font-size: 9px;
}

.sf-layers p {
  font-size: 9px;
}

.sf-access-summary p {
  font-size: 9px;
}

.sf-runtime dt {
  font-size: 6px;
}

.sf-runtime dd {
  font-size: 8px;
}

.sf-runtime__note {
  font-size: 7px;
}

.sf-shortcuts strong {
  font-size: 6px;
}

.sf-shortcuts small {
  font-size: 8px;
}

.sf-panel--about p {
  font-size: 9px;
}

.sf-modules-link small {
  font-size: 6px;
}

.sf-modules-link strong {
  font-size: 10px;
}

.sf-settings__foot {
  font-size: 7px;
}
</style>
