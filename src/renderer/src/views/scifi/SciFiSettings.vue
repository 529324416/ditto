<script setup lang="ts">
import { computed } from 'vue'
import { AVAILABLE_THEMES } from '@shared/theme'
import { activeTheme, appMeta, isLight, state } from '@renderer/stores/appearance'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import SettingsNav from '@renderer/views/settings/SettingsNav.vue'
import SettingsSectionOutlet from '@renderer/views/settings/SettingsSectionOutlet.vue'

const { current } = useWorkspaceStore()

const themeNumber = computed(() => {
  const index = AVAILABLE_THEMES.findIndex((theme) => theme.id === state.themeId)
  return String(index + 1).padStart(2, '0')
})
const storageLabel = computed(() => (current.value?.mode === 'cloud' ? 'CLOUD' : 'LOCAL'))
</script>

<template>
  <section class="sf-settings">
    <header class="sf-settings__head">
      <div class="sf-settings__copy">
        <div class="sf-settings__kicker">
          <span class="sf-red">// ACCESS POINT</span>
          <span>SETTINGS / CONFIGURATION</span>
        </div>
        <h1>SYSTEM <em>SETTINGS</em></h1>
        <p>
          主题、数据、配置导出与系统设置集中在这里。左侧选择配置域；数据操作作用于当前 Workspace。
          当前开放 Business、Sci-Fi、Hangar、Retro-Futurism、Techwear 与 Studio 六套体验。
        </p>
      </div>
      <div class="sf-settings__stats">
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

    <div class="settings-center sf-settings__center">
      <SettingsNav />
      <main class="settings-content">
        <SettingsSectionOutlet />
      </main>
    </div>

    <footer class="sf-settings__foot">
      <span><i /> {{ activeTheme.label.toUpperCase() }} / {{ isLight ? 'LIGHT' : 'DARK' }}</span>
      <span>DITTO V{{ appMeta.version }} / ELECTRON {{ appMeta.electron }}</span>
      <span>CTRL K / COMMAND</span>
    </footer>
  </section>
</template>

<style scoped>
.sf-settings {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 32px;
  overflow-y: auto;
  color: var(--text);
}

.sf-settings__head {
  display: flex;
  gap: 28px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.sf-settings__copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sf-settings__kicker {
  display: flex;
  gap: 12px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
}

.sf-red {
  color: var(--accent);
}

.sf-settings h1 {
  margin: 12px 0 8px;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(32px, 4vw, 52px);
  font-weight: 400;
  letter-spacing: 0.01em;
  line-height: 0.94;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 92%, transparent);
}

.sf-settings h1 em {
  color: var(--text);
  font-style: normal;
  -webkit-text-stroke: 0;
}

.sf-settings__head p {
  max-width: 72ch;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.6;
}

.sf-settings__stats {
  display: flex;
  flex: 0 0 auto;
  padding-bottom: 3px;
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
  font-size: 9.5px;
  letter-spacing: 0.08em;
}

.sf-settings__stats strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 400;
  line-height: 1;
}

.sf-settings__stats small {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
}

.sf-settings__center {
  padding-bottom: 4px;
}

.sf-settings__foot {
  display: flex;
  gap: 18px;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.05em;
}

.sf-settings__foot > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-settings__foot span:first-child {
  display: flex;
  gap: 7px;
  align-items: center;
}

.sf-settings__foot i {
  width: 5px;
  height: 5px;
  background: var(--accent);
}

@media (max-width: 1180px) {
  .sf-settings {
    padding: 18px var(--page-pad) 28px;
  }

  .sf-settings__head {
    gap: 20px;
  }

  .sf-settings h1 {
    font-size: 32px;
  }

  .sf-settings__stats strong {
    font-size: 17px;
  }

  .sf-settings__foot {
    font-size: 9px;
  }
}

@media (max-width: 980px) {
  .sf-settings__head {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
