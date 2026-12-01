<script setup lang="ts">
import { computed } from 'vue'
import { AVAILABLE_THEMES } from '@shared/theme'
import { isLight, state } from '@renderer/stores/appearance'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { themePage } from '@renderer/themes/experiences'
import SettingsNav from './settings/SettingsNav.vue'
import SettingsSectionOutlet from './settings/SettingsSectionOutlet.vue'

const { current } = useWorkspaceStore()

const settingsPage = computed(() => themePage(state.themeId, 'settings'))
const themeNumber = computed(() => {
  const index = AVAILABLE_THEMES.findIndex((theme) => theme.id === state.themeId)
  return String(index + 1).padStart(2, '0')
})
const storageLabel = computed(() => (current.value?.mode === 'cloud' ? 'CLOUD' : 'LOCAL'))
</script>

<template>
  <component :is="settingsPage" v-if="settingsPage" :key="state.themeId" />
  <section v-else class="settings-view settings-shell">
    <div class="settings-shell__inner">
      <header class="settings-shell__head">
        <div class="settings-shell__copy">
          <div class="settings-shell__kicker">
            <span class="settings-shell__index">03</span>
            <span>SETTINGS</span>
            <span class="settings-shell__sep">/</span>
            <span class="settings-shell__muted">CONFIGURATION</span>
          </div>
          <h1>设置<span>SETTINGS</span></h1>
          <p>
            主题、命令与快捷键、数据、配置导出与系统设置集中在这里。左侧选择配置域；数据操作作用于当前 Workspace。
            当前开放 Business、Sci-Fi、Hangar、Retro-Futurism、Techwear、Studio 与 Echo 七套体验。
          </p>
        </div>
        <div class="settings-shell__stats">
          <div>
            <span>THEME</span>
            <strong>{{ themeNumber }}<small>/ {{ String(AVAILABLE_THEMES.length).padStart(2, '0') }}</small></strong>
          </div>
          <div>
            <span>MODE</span>
            <strong>{{ isLight ? 'LIGHT' : 'DARK' }}</strong>
          </div>
          <div>
            <span>STORAGE</span>
            <strong>{{ storageLabel }}</strong>
          </div>
        </div>
      </header>

      <div class="settings-center">
        <SettingsNav />
        <main class="settings-content">
          <SettingsSectionOutlet />
        </main>
      </div>
    </div>
  </section>
</template>

<style scoped>
.settings-view {
  width: 100%;
  height: 100%;
  padding: 24px var(--page-pad) 40px;
  overflow-y: auto;
}

.settings-shell__inner {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: min(1320px, 100%);
  margin: 0 auto;
}

.settings-shell__head {
  display: flex;
  gap: 28px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 2px;
}

.settings-shell__copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.settings-shell__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.settings-shell__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.settings-shell__sep {
  color: var(--line-strong);
}

.settings-shell__muted {
  color: var(--text-faint);
}

.settings-shell__copy h1 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(30px, 3.2vw, 42px);
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1;
}

.settings-shell__copy h1 span {
  margin-left: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.08em;
  vertical-align: middle;
}

.settings-shell__copy p {
  max-width: 72ch;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.6;
}

.settings-shell__stats {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
}

.settings-shell__stats > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.settings-shell__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}

.settings-shell__stats strong {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 400;
  line-height: 1;
}

.settings-shell__stats strong small {
  color: var(--text-faint);
  font-size: 10px;
}

@media (max-width: 1180px) {
  .settings-view {
    padding: 20px var(--page-pad) 32px;
  }

  .settings-shell__head {
    gap: 20px;
  }

  .settings-shell__copy h1 {
    font-size: 32px;
  }

  .settings-shell__stats {
    gap: 16px;
  }

  .settings-shell__stats strong {
    font-size: 17px;
  }
}

@media (max-width: 980px) {
  .settings-shell__head {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
