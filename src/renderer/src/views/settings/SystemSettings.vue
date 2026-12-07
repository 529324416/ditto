<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, Cpu, Keyboard, Layers, Palette, ShieldCheck } from '@lucide/vue'
import { APP_ID } from '@shared/app'
import { activeTheme, appMeta, isLight, state } from '@renderer/stores/appearance'
import { allCommands, commandBindingLabel } from '@renderer/tools/commands'
import { useWorkspaceStore } from '@renderer/stores/workspace'

const { current } = useWorkspaceStore()

const platformLabel = computed(() => {
  if (appMeta.platform === 'win32') return 'WINDOWS'
  if (appMeta.platform === 'darwin') return 'MACOS'
  if (appMeta.platform === 'linux') return 'LINUX'
  return appMeta.platform.toUpperCase()
})

const storageDataLabel = computed(() =>
  current.value?.mode === 'cloud' ? 'LOCAL CACHE + GIT' : 'LOCAL JSON'
)
const storageNetworkLabel = computed(() =>
  current.value?.mode === 'cloud' ? 'GITHUB / GITEE' : 'NOT REQUIRED'
)

const fontLabel = computed(() => {
  if (state.themeId === 'scifi') return 'DISPLAY / MICHROMA'
  if (state.themeId === 'hangar') return 'DISPLAY / CHAKRA PETCH'
  if (state.themeId === 'retro-futurism') return 'DISPLAY / ANTON + IBM PLEX MONO'
  if (state.themeId === 'techwear') return 'DISPLAY / CHAKRA PETCH + IBM PLEX MONO'
  if (state.themeId === 'studio') return 'DISPLAY / SPACE GROTESK + IBM PLEX MONO'
  if (state.themeId === 'paper') return 'DISPLAY / SPACE GROTESK + IBM PLEX MONO'
  if (state.themeId === 'echo') return 'DISPLAY / ANTON + IBM PLEX MONO'
  return 'DISPLAY / SPACE GROTESK'
})

const shortcuts = computed(() =>
  allCommands.value
    .map((definition) => ({
      keys: commandBindingLabel(definition),
      label: definition.title.toUpperCase(),
      zh: definition.titleZh ?? ''
    }))
    .filter((shortcut) => Boolean(shortcut.keys))
)

const architecture = [
  {
    index: '01',
    name: 'CARRIER SHELL',
    zh: '载体层',
    body: '窗口、路由、主题体验注册表与 Dashboard 模块槽。',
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

const tokens = computed(() =>
  state.themeId === 'studio'
    ? [
        { label: 'PRIMARY', value: 'var(--st-primary)' },
        { label: 'ACCENT', value: 'var(--st-accent)' },
        { label: 'SECONDARY', value: 'var(--st-secondary)' },
        { label: 'BG', value: 'var(--bg)' },
        { label: 'SURFACE', value: 'var(--surface)' },
        { label: 'TEXT', value: 'var(--text)' }
      ]
    : [
        { label: 'BG', value: 'var(--bg)' },
        { label: 'SURFACE', value: 'var(--surface)' },
        { label: 'LINE', value: 'var(--line-strong)' },
        { label: 'TEXT', value: 'var(--text)' },
        { label: 'ACCENT', value: 'var(--accent)' },
        { label: 'WARM', value: 'var(--warm)' }
      ]
)
</script>

<template>
  <section class="settings-panel">
    <header class="settings-panel__head">
      <div>
        <span class="settings-panel__kicker">
          <Cpu :size="12" :stroke-width="1.6" />
          SYSTEM / 03
        </span>
        <h2>系统与关于<span>SYSTEM &amp; ABOUT</span></h2>
        <p>
          运行时信息、全局快捷键、底层架构与主题 token。开发者信息集中放在这里，避免
          Appearance 变成设计说明书。
        </p>
      </div>
      <span class="settings-panel__meta">V{{ appMeta.version }} / {{ platformLabel }}</span>
    </header>

    <div class="settings-panel__body">
      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Runtime</h3>
            <small>当前应用、Electron 与存储模式。</small>
          </div>
        </header>
        <div class="system-runtime">
          <div><span>APP</span><strong>DITTO V{{ appMeta.version }}</strong></div>
          <div><span>ELECTRON</span><strong>{{ appMeta.electron }}</strong></div>
          <div><span>PLATFORM</span><strong>{{ platformLabel }}</strong></div>
          <div><span>THEME</span><strong>{{ activeTheme.label.toUpperCase() }}.{{ isLight ? 'LIGHT' : 'DARK' }}</strong></div>
          <div><span>DATA</span><strong>{{ storageDataLabel }}</strong></div>
          <div><span>NETWORK</span><strong>{{ storageNetworkLabel }}</strong></div>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Shortcuts</h3>
            <small>全局快捷键与浮层控制。</small>
          </div>
          <Keyboard :size="14" :stroke-width="1.5" />
        </header>
        <div class="system-shortcuts">
          <div v-for="shortcut in shortcuts" :key="`${shortcut.label}-${shortcut.keys}`" class="system-shortcut">
            <kbd>{{ shortcut.keys }}</kbd>
            <span><strong>{{ shortcut.label }}</strong><small>{{ shortcut.zh }}</small></span>
          </div>
        </div>
        <p class="settings-note">在 Commands 页编辑、清除或恢复默认键位；全局命令在 Ditto 未聚焦时也会响应。</p>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Architecture</h3>
            <small>三层底座；主题只负责呈现，功能模块持有数据与行为。</small>
          </div>
          <Layers :size="14" :stroke-width="1.5" />
        </header>
        <div class="system-layers">
          <article v-for="layer in architecture" :key="layer.index" class="settings-card system-layer">
            <div class="system-layer__head">
              <span>{{ layer.index }}</span>
              <span>{{ layer.state }}</span>
            </div>
            <strong>{{ layer.name }}</strong>
            <small>{{ layer.zh }}</small>
            <p>{{ layer.body }}</p>
          </article>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>About</h3>
            <small>应用身份、许可证与安全基线。</small>
          </div>
          <ShieldCheck :size="14" :stroke-width="1.5" />
        </header>
        <div class="system-about">
          <div class="settings-row">
            <span class="settings-row__copy"><strong>Application ID</strong><small>{{ APP_ID }}</small></span>
            <span class="settings-badge">WINDOWS</span>
          </div>
          <div class="settings-row">
            <span class="settings-row__copy"><strong>License</strong><small>MIT · personal build</small></span>
          </div>
          <div class="settings-row">
            <span class="settings-row__copy">
              <strong>Security</strong>
              <small>contextIsolation / sandbox / typed preload IPC / external http(s) only</small>
            </span>
          </div>
          <RouterLink to="/modules" class="system-modules">
            <span><strong>MODULE LIBRARY</strong><small>浏览当前注册的模块与工具入口</small></span>
            <ArrowUpRight :size="14" :stroke-width="1.6" />
          </RouterLink>
        </div>
      </section>

      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Developer</h3>
            <small>主题 token 与字体样张；用于检查六个主题的表面一致性。</small>
          </div>
          <Palette :size="14" :stroke-width="1.5" />
        </header>

        <div class="system-developer">
          <div class="settings-card system-specimen">
            <span class="system-specimen__label">{{ fontLabel }}</span>
            <span class="system-specimen__type">Aa<span>02</span></span>
            <div class="system-specimen__scale">
              <span>DISPLAY 54</span>
              <span>BODY 12</span>
              <span>MONO 08</span>
            </div>
          </div>

          <div class="settings-card system-tokens">
            <span class="system-specimen__label">SEMANTIC TOKENS</span>
            <div class="system-token-grid">
              <span v-for="token in tokens" :key="token.label" class="system-token">
                <i :style="{ background: token.value }" />
                {{ token.label }}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.system-runtime {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
}

.system-runtime > div {
  display: flex;
  gap: 12px;
  align-items: baseline;
  justify-content: space-between;
  min-height: 34px;
  border-bottom: 1px solid var(--line-soft);
}

.system-runtime > div:nth-last-child(-n + 2) {
  border-bottom: 0;
}

.system-runtime span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.system-runtime strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  text-align: right;
}

.system-shortcuts {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--line-soft);
}

.system-shortcut {
  display: flex;
  gap: 14px;
  align-items: center;
  min-height: 42px;
  border-bottom: 1px solid var(--line-soft);
}

.system-shortcut kbd {
  min-width: 132px;
  padding: 3px 7px;
  border: 1px solid var(--line);
  border-radius: var(--radius-chip);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: center;
}

.system-shortcut > span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.system-shortcut strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.03em;
}

.system-shortcut small {
  color: var(--text-faint);
  font-size: 11px;
}

.system-layers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.system-layer {
  gap: 5px;
}

.system-layer__head {
  display: flex;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.system-layer strong {
  font-size: 13px;
  letter-spacing: 0.02em;
}

.system-layer small {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9.5px;
}

.system-layer p {
  margin: 2px 0 0;
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.system-about {
  display: flex;
  flex-direction: column;
}

.system-modules {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  color: var(--text-muted);
  text-decoration: none;
}

.system-modules:hover {
  border-color: var(--accent);
  color: var(--text);
}

.system-modules > span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.system-modules strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.04em;
}

.system-modules small {
  color: var(--text-faint);
  font-size: 11px;
}

.system-developer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 12px;
}

.system-specimen {
  gap: 8px;
  min-height: 160px;
}

.system-specimen__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}

.system-specimen__type {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 56px;
  line-height: 0.95;
}

.system-specimen__type span {
  margin-left: 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 12px;
}

.system-specimen__scale {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.system-tokens {
  gap: 10px;
}

.system-token-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.system-token {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.system-token i {
  width: 18px;
  height: 18px;
  border: 1px solid var(--line);
  border-radius: 2px;
}

@media (max-width: 1180px) {
  .system-runtime {
    grid-template-columns: 1fr;
  }

  .system-runtime > div:nth-last-child(-n + 2) {
    border-bottom: 1px solid var(--line-soft);
  }

  .system-runtime > div:last-child {
    border-bottom: 0;
  }

  .system-layers {
    grid-template-columns: 1fr;
  }

  .system-developer {
    grid-template-columns: 1fr;
  }

  .system-shortcut kbd {
    min-width: 112px;
  }
}
</style>
