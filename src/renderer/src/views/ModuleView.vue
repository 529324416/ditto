<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { ArrowUpRight, ChevronLeft, LayoutGrid } from '@lucide/vue'
import { findModule } from '@renderer/data/modules'
import { moduleFeaturePage } from '@renderer/features'
import { useAppearance } from '@renderer/stores/appearance'
import { themePage } from '@renderer/themes/experiences'

const props = defineProps<{ id: string }>()
const module = computed(() => findModule(props.id))
const { state } = useAppearance()
const featurePage = computed(() => moduleFeaturePage(props.id, state.themeId))
const moduleShellPage = computed(() => themePage(state.themeId, 'moduleShell'))

const contractRows = computed(() => {
  if (!module.value) return []
  return [
    ['IDENTIFIER', `ditto.module.${module.value.id}`],
    ['ROUTE', `/module/${module.value.id}`],
    ['REGISTRY', 'STATIC / IN-PROCESS'],
    ['STATE', 'REGISTERED'],
    ['THEME', `${state.themeId}.${state.mode}`]
  ]
})

const capabilities = [
  { label: 'UI MOUNT', state: 'READY' },
  { label: 'LOCAL STORAGE', state: 'READY' },
  { label: 'NOTIFICATIONS', state: 'PLANNED' },
  { label: 'FILE ACCESS', state: 'PLANNED' }
]

watchEffect(() => {
  document.title = module.value ? `Ditto — ${module.value.name}` : 'Ditto — Module not found'
})
</script>

<template>
  <component :is="featurePage" v-if="featurePage" :key="`${state.themeId}-${id}`" />
  <component
    :is="moduleShellPage"
    v-else-if="moduleShellPage"
    :id="id"
    :key="state.themeId"
  />
  <section v-else-if="module" class="module-view">
    <div class="module-topbar">
      <RouterLink class="back-link" to="/modules">
        <ChevronLeft :size="13" :stroke-width="1.6" />
        EXTENSION LAYER / MODULE LIBRARY
      </RouterLink>
      <span class="module-id">DITTO / MODULE {{ module.index }}</span>
    </div>

    <header class="module-head">
      <div class="module-identity">
        <span class="module-icon">
          <component :is="module.icon" :size="22" :stroke-width="1.3" />
        </span>
        <div>
          <div class="module-kicker">
            <span>MODULE {{ module.index }}</span>
            <span>/</span>
            <span>{{ module.tags.join(' · ') }}</span>
          </div>
          <h1>{{ module.name }}<span>{{ module.nameZh }}</span></h1>
        </div>
      </div>
      <div class="module-head-meta">
        <span class="registered"><i /> REGISTERED</span>
        <span>V0.1.0</span>
        <span>LOCAL</span>
      </div>
    </header>

    <p class="module-description">{{ module.description }}</p>

    <div class="module-layout">
      <section class="workspace">
        <div class="workspace-head">
          <span>MODULE WORKSPACE</span>
          <span class="workspace-state">PREVIEW / NOT IMPLEMENTED</span>
        </div>

        <div class="workspace-canvas">
          <component
            :is="module.icon"
            class="workspace-watermark"
            :size="210"
            :stroke-width="0.6"
          />
          <div class="ghost ghost--sidebar">
            <span class="ghost-logo" />
            <span class="ghost-line ghost-line--70" />
            <span class="ghost-line ghost-line--40" />
            <span class="ghost-line ghost-line--55" />
            <span class="ghost-line ghost-line--35" />
            <span class="ghost-spacer" />
            <span class="ghost-line ghost-line--50" />
          </div>

          <div class="ghost ghost--main">
            <div class="ghost-toolbar">
              <span class="ghost-chip">DITTO / {{ module.name.toUpperCase() }}</span>
              <span class="ghost-actions"><i /><i /><i /></span>
            </div>
            <div class="ghost-rule" />
            <div class="ghost-heading">
              <span class="ghost-line ghost-line--35" />
              <span class="ghost-line ghost-line--24" />
            </div>

            <div class="mount-panel">
              <span class="crosshair crosshair--tl" />
              <span class="crosshair crosshair--tr" />
              <span class="crosshair crosshair--bl" />
              <span class="crosshair crosshair--br" />
              <div class="mount-copy">
                <component :is="module.icon" :size="23" :stroke-width="1.2" />
                <span class="mount-kicker">MODULE UI MOUNTS HERE</span>
                <p>
                  Carrier shell, theme, routing and capability bridge are live.<br />
                  This module's functional interface is intentionally left empty.
                </p>
                <span class="mount-code">[[{{ module.id }}.workspace]]</span>
              </div>
            </div>

            <div class="ghost-rows">
              <span v-for="row in 3" :key="row" class="ghost-row">
                <i />
                <span class="ghost-line" :style="{ width: `${46 + row * 9}%` }" />
                <span class="ghost-row__state" />
              </span>
            </div>
          </div>
        </div>

        <div class="workspace-foot">
          <span>03 / EXTENSION LAYER</span>
          <span>Mount point ready. Content module pending.</span>
          <span>THEME-AWARE</span>
        </div>
      </section>

      <aside class="module-side">
        <section class="side-block">
          <div class="side-head">
            <span>MODULE CONTRACT</span>
            <span>01</span>
          </div>
          <dl class="contract">
            <div v-for="[label, value] in contractRows" :key="label" class="contract-row">
              <dt>{{ label }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
        </section>

        <section class="side-block">
          <div class="side-head">
            <span>CAPABILITIES</span>
            <span>02</span>
          </div>
          <ul class="capabilities">
            <li v-for="capability in capabilities" :key="capability.label">
              <span class="capability-name">{{ capability.label }}</span>
              <span
                class="capability-state"
                :class="{ 'is-planned': capability.state === 'PLANNED' }"
              >
                <i />
                {{ capability.state }}
              </span>
            </li>
          </ul>
          <p class="side-note">
            Capabilities are mediated by the carrier. Modules never call Electron APIs
            directly.
          </p>
        </section>

        <section class="side-block side-block--actions">
          <RouterLink class="side-action side-action--primary" to="/">
            <LayoutGrid :size="13" :stroke-width="1.5" />
            DASHBOARD
            <ArrowUpRight :size="12" :stroke-width="1.5" />
          </RouterLink>
          <RouterLink class="side-action" to="/modules">
            ALL MODULES
            <ArrowUpRight :size="12" :stroke-width="1.5" />
          </RouterLink>
        </section>
      </aside>
    </div>
  </section>

  <section v-else class="not-found">
    <span class="not-found__code">404 / MODULE</span>
    <h1>This module is not registered.</h1>
    <p>The route exists, but no module definition matches it.</p>
    <RouterLink to="/modules">BACK TO MODULE LIBRARY</RouterLink>
  </section>
</template>

<style scoped>
.module-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
  min-height: 0;
  padding: 18px var(--page-pad) var(--page-pad);
  overflow: auto;
}

.module-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.back-link {
  display: flex;
  gap: 6px;
  align-items: center;
  transition: color 160ms var(--ease-out);
}

.back-link:hover {
  color: var(--text);
}

.module-id {
  color: var(--text-faint);
}

.module-head {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}

.module-identity {
  display: flex;
  gap: 15px;
  align-items: center;
}

.module-icon {
  display: grid;
  width: 52px;
  height: 52px;
  border: 1px solid var(--line-strong);
  color: var(--accent);
  place-items: center;
}

.module-kicker {
  display: flex;
  gap: 7px;
  align-items: center;
  margin-bottom: 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.module-kicker span:first-child {
  color: var(--accent);
}

.module-kicker span:nth-child(2) {
  color: var(--line-strong);
}

h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(29px, 3.4vw, 44px);
  font-weight: 400;
  letter-spacing: -0.045em;
  line-height: 1;
}

h1 span {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 11px;
  letter-spacing: 0.06em;
}

.module-head-meta {
  display: flex;
  gap: 14px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.registered {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--accent);
}

.registered i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--success);
}

.module-description {
  max-width: 620px;
  margin: -4px 0 2px;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.7;
}

.module-layout {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: var(--gap);
  min-height: 0;
}

.workspace {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.workspace-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 36px;
  padding: 0 13px;
  border-bottom: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.workspace-state {
  color: var(--text-faint);
}

.workspace-canvas {
  position: relative;
  display: grid;
  flex: 1;
  grid-template-columns: 138px minmax(0, 1fr);
  gap: 9px;
  min-height: 390px;
  padding: 12px;
  overflow: hidden;
  background-image:
    linear-gradient(var(--grid-line) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
  background-size: 32px 32px;
}

.workspace-watermark {
  position: absolute;
  right: 4%;
  bottom: -5%;
  color: var(--text);
  opacity: 0.035;
}

.ghost {
  position: relative;
  z-index: 1;
  border: 1px solid var(--line-soft);
  background: color-mix(in srgb, var(--surface) 75%, transparent);
}

.ghost--sidebar {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 12px;
}

.ghost-logo {
  width: 13px;
  height: 13px;
  margin-bottom: 12px;
  border: 1px solid var(--line-strong);
}

.ghost-line {
  display: block;
  height: 2px;
  background: var(--line-strong);
}

.ghost-line--70 {
  width: 70%;
}

.ghost-line--55 {
  width: 55%;
}

.ghost-line--50 {
  width: 50%;
}

.ghost-line--40 {
  width: 40%;
}

.ghost-line--35 {
  width: 35%;
}

.ghost-line--24 {
  width: 24%;
}

.ghost-spacer {
  flex: 1;
}

.ghost--main {
  display: flex;
  flex-direction: column;
  padding: 12px;
}

.ghost-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ghost-chip {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.09em;
}

.ghost-actions {
  display: flex;
  gap: 4px;
}

.ghost-actions i {
  width: 4px;
  height: 4px;
  border: 1px solid var(--line-strong);
}

.ghost-rule {
  height: 1px;
  margin: 11px 0 16px;
  background: var(--line-soft);
}

.ghost-heading {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-bottom: 15px;
}

.ghost-heading .ghost-line {
  height: 5px;
}

.mount-panel {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 210px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--bg) 42%, transparent);
}

.crosshair {
  position: absolute;
  width: 7px;
  height: 7px;
  border-color: var(--line-strong);
  border-style: solid;
}

.crosshair--tl {
  top: -1px;
  left: -1px;
  border-width: 1px 0 0 1px;
}

.crosshair--tr {
  top: -1px;
  right: -1px;
  border-width: 1px 1px 0 0;
}

.crosshair--bl {
  bottom: -1px;
  left: -1px;
  border-width: 0 0 1px 1px;
}

.crosshair--br {
  right: -1px;
  bottom: -1px;
  border-width: 0 1px 1px 0;
}

.mount-copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 350px;
  padding: 20px;
  color: var(--text-faint);
  text-align: center;
}

.mount-copy > svg {
  margin-bottom: 12px;
  color: var(--accent);
}

.mount-kicker {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.16em;
}

.mount-copy p {
  margin: 10px 0 14px;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.7;
}

.mount-code {
  padding: 3px 6px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.ghost-rows {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin-top: 16px;
  border-top: 1px solid var(--line-soft);
}

.ghost-row {
  display: flex;
  gap: 9px;
  align-items: center;
  height: 28px;
  border-bottom: 1px solid var(--line-soft);
}

.ghost-row i {
  width: 6px;
  height: 6px;
  border: 1px solid var(--line-strong);
}

.ghost-row .ghost-line {
  height: 2px;
  background: var(--line);
}

.ghost-row__state {
  width: 20px;
  height: 3px;
  margin-left: auto;
  background: var(--line);
}

.workspace-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding: 7px 13px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.workspace-foot span:nth-child(2) {
  color: var(--text-muted);
}

.module-side {
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  min-width: 0;
}

.side-block {
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 33px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.side-head span:last-child {
  color: var(--text-faint);
}

.contract {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 5px 12px;
}

.contract-row {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}

.contract-row:last-child {
  border-bottom: 0;
}

.contract dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.contract dd {
  overflow: hidden;
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.capabilities {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 5px 12px 7px;
  list-style: none;
}

.capabilities li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}

.capabilities li:last-child {
  border-bottom: 0;
}

.capability-name {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.capability-state {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.capability-state i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
}

.capability-state.is-planned {
  color: var(--text-faint);
}

.side-note {
  margin: 0;
  padding: 0 12px 12px;
  color: var(--text-faint);
  font-size: 9px;
  line-height: 1.6;
}

.side-block--actions {
  display: flex;
  flex-direction: column;
  padding: 7px;
}

.side-action {
  display: flex;
  gap: 8px;
  align-items: center;
  height: 33px;
  padding: 0 8px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

.side-action svg:last-child {
  margin-left: auto;
}

.side-action:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.side-action--primary {
  margin-bottom: 3px;
  border: 1px solid var(--line);
  color: var(--text-soft);
}

.not-found {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 40px;
  text-align: center;
}

.not-found__code {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
}

.not-found h1 {
  margin: 15px 0 7px;
  font-size: 30px;
}

.not-found p {
  margin: 0 0 22px;
  color: var(--text-muted);
  font-size: 12px;
}

.not-found a {
  padding: 8px 12px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.not-found a:hover {
  background: var(--accent);
  color: var(--on-accent);
}

@media (max-width: 1080px) {
  .module-layout {
    grid-template-columns: minmax(0, 1fr) 260px;
  }

  .workspace-canvas {
    grid-template-columns: 104px minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .module-layout {
    grid-template-columns: 1fr;
  }

  .module-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }

  .module-head-meta {
    padding-left: 67px;
  }
}
</style>
