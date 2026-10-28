<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { ArrowUpRight, ChevronLeft, LayoutGrid } from '@lucide/vue'
import { findModule } from '@renderer/data/modules'
import { useAppearance } from '@renderer/stores/appearance'

const props = defineProps<{ id: string }>()
const module = computed(() => findModule(props.id))
const { state } = useAppearance()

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
  <section v-if="module" class="sf-shell">
    <div class="sf-shell__top">
      <RouterLink class="sf-back" to="/modules">
        <ChevronLeft :size="13" :stroke-width="1.5" />
        EXTENSION LAYER / MODULE LIBRARY
      </RouterLink>
      <span>DITTO / MODULE {{ module.index }} / ACCESS GRANTED</span>
      <span class="sf-shell__coord">GRID 117-B / {{ state.mode.toUpperCase() }}</span>
    </div>

    <header class="sf-shell__head">
      <div class="sf-shell__identity">
        <span class="sf-shell__icon">
          <component :is="module.icon" :size="22" :stroke-width="1.2" />
        </span>
        <div>
          <div class="sf-shell__kicker">
            <span>MODULE {{ module.index }}</span>
            <span>/</span>
            <span>{{ module.tags.join(' · ') }}</span>
          </div>
          <h1>{{ module.name }}<em>{{ module.nameZh }}</em></h1>
        </div>
      </div>
      <div class="sf-shell__meta">
        <span class="sf-shell__state"><i /> REGISTERED</span>
        <span>V0.1.0</span>
        <span>LOCAL</span>
      </div>
    </header>

    <p class="sf-shell__desc">{{ module.description }}</p>

    <div class="sf-shell__grid">
      <section class="sf-workspace">
        <div class="sf-panel-head">
          <span>MODULE WORKSPACE</span>
          <span>MOUNT POINT / EMPTY</span>
        </div>

        <div class="sf-workspace__canvas">
          <component
            :is="module.icon"
            class="sf-workspace__watermark"
            :size="230"
            :stroke-width="0.55"
          />
          <span class="sf-corner sf-corner--tl" />
          <span class="sf-corner sf-corner--tr" />
          <span class="sf-corner sf-corner--bl" />
          <span class="sf-corner sf-corner--br" />

          <div class="sf-ghost">
            <span class="sf-ghost__bar" />
            <span class="sf-ghost__line sf-ghost__line--a" />
            <span class="sf-ghost__line sf-ghost__line--b" />
            <span class="sf-ghost__line sf-ghost__line--c" />
          </div>

          <div class="sf-mount">
            <span class="sf-mount__tag">// MOUNT POINT</span>
            <component :is="module.icon" :size="25" :stroke-width="1.1" />
            <strong>MODULE UI MOUNTS HERE</strong>
            <p>
              Carrier shell, theme, routing and capability bridge are live.<br />
              This module's functional interface is intentionally left empty.
            </p>
            <span class="sf-mount__code">[[{{ module.id }}.workspace]]</span>
          </div>

          <div class="sf-scanlines" aria-hidden="true">
            <span v-for="line in 9" :key="line" />
          </div>
        </div>

        <div class="sf-workspace__foot">
          <span>03 / EXTENSION LAYER</span>
          <span>Mount point ready. Content module pending.</span>
          <span>THEME-AWARE</span>
        </div>
      </section>

      <aside class="sf-side">
        <section class="sf-side__block">
          <div class="sf-panel-head">
            <span>MODULE CONTRACT</span>
            <span>01</span>
          </div>
          <dl class="sf-contract">
            <div v-for="[label, value] in contractRows" :key="label">
              <dt>{{ label }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
        </section>

        <section class="sf-side__block">
          <div class="sf-panel-head">
            <span>CAPABILITIES</span>
            <span>02</span>
          </div>
          <ul class="sf-capabilities">
            <li v-for="capability in capabilities" :key="capability.label">
              <span>{{ capability.label }}</span>
              <span :class="{ 'is-planned': capability.state === 'PLANNED' }">
                <i /> {{ capability.state }}
              </span>
            </li>
          </ul>
          <p class="sf-side__note">
            Capabilities are mediated by the carrier. Modules never call Electron APIs directly.
          </p>
        </section>

        <section class="sf-side__actions">
          <RouterLink class="sf-action sf-action--primary" to="/">
            <LayoutGrid :size="13" :stroke-width="1.4" />
            DASHBOARD
            <ArrowUpRight :size="12" :stroke-width="1.4" />
          </RouterLink>
          <RouterLink class="sf-action" to="/modules">
            ALL MODULES
            <ArrowUpRight :size="12" :stroke-width="1.4" />
          </RouterLink>
        </section>
      </aside>
    </div>
  </section>

  <section v-else class="sf-missing">
    <span class="sf-missing__code">404 / MODULE</span>
    <h1>UNREGISTERED NODE</h1>
    <p>The route exists, but no module definition matches it.</p>
    <RouterLink to="/modules">BACK TO MODULE LIBRARY</RouterLink>
  </section>
</template>

<style scoped>
.sf-shell {
  display: flex;
  flex-direction: column;
  gap: 11px;
  height: 100%;
  min-height: 0;
  padding: 14px 18px 18px;
  overflow: auto;
  color: var(--text);
}

.sf-shell__top {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.sf-back {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
  transition: color 140ms linear;
}

.sf-back:hover {
  color: var(--text);
}

.sf-shell__coord {
  color: var(--text-faint);
}

.sf-shell__head {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.sf-shell__identity {
  display: flex;
  gap: 13px;
  align-items: center;
  min-width: 0;
}

.sf-shell__icon {
  display: grid;
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  place-items: center;
  clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px));
}

.sf-shell__kicker {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 5px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.07em;
}

.sf-shell__kicker span:first-child {
  color: var(--accent);
}

.sf-shell h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(29px, 3.4vw, 46px);
  font-weight: 400;
  letter-spacing: 0.01em;
  line-height: 0.95;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 92%, transparent);
}

.sf-shell h1 em {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 10px;
  font-style: normal;
  -webkit-text-stroke: 0;
}

.sf-shell__meta {
  display: flex;
  gap: 13px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-shell__state {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
}

.sf-shell__state i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--text-soft);
}

.sf-shell__desc {
  max-width: 640px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.65;
}

.sf-shell__grid {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 8px;
  min-height: 0;
}

.sf-workspace,
.sf-side__block,
.sf-side__actions {
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 78%, transparent);
}

.sf-workspace {
  display: flex;
  flex-direction: column;
  min-width: 0;
  clip-path: polygon(
    0 0,
    calc(100% - 12px) 0,
    100% 12px,
    100% 100%,
    12px 100%,
    0 calc(100% - 12px)
  );
}

.sf-panel-head {
  display: flex;
  flex: 0 0 31px;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 0 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-panel-head span:first-child {
  color: var(--text-soft);
}

.sf-workspace__canvas {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 330px;
  margin: 10px;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  background:
    linear-gradient(var(--grid-line) 1px, transparent 1px),
    linear-gradient(90deg, var(--grid-line) 1px, transparent 1px),
    color-mix(in srgb, var(--bg) 34%, transparent);
  background-size: 28px 28px;
}

.sf-workspace__watermark {
  position: absolute;
  right: 4%;
  bottom: -7%;
  color: var(--text);
  opacity: 0.035;
}

.sf-corner {
  position: absolute;
  width: 9px;
  height: 9px;
  border-color: var(--text-faint);
  border-style: solid;
  opacity: 0.55;
}

.sf-corner--tl {
  top: 8px;
  left: 8px;
  border-width: 1px 0 0 1px;
}

.sf-corner--tr {
  top: 8px;
  right: 8px;
  border-width: 1px 1px 0 0;
}

.sf-corner--bl {
  bottom: 8px;
  left: 8px;
  border-width: 0 0 1px 1px;
}

.sf-corner--br {
  right: 8px;
  bottom: 8px;
  border-width: 0 1px 1px 0;
}

.sf-ghost {
  position: absolute;
  top: 18%;
  left: 10%;
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 30%;
  opacity: 0.5;
}

.sf-ghost__bar {
  width: 30px;
  height: 2px;
  background: var(--text);
}

.sf-ghost__line {
  height: 1px;
  background: var(--line-strong);
}

.sf-ghost__line--a {
  width: 62%;
}

.sf-ghost__line--b {
  width: 46%;
}

.sf-ghost__line--c {
  width: 54%;
}

.sf-mount {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 340px;
  padding: 16px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--bg) 68%, transparent);
  text-align: center;
}

.sf-mount__tag {
  margin-bottom: 12px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-mount > svg {
  margin-bottom: 10px;
  color: var(--text-soft);
}

.sf-mount strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.03em;
}

.sf-mount p {
  margin: 9px 0 12px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.6;
}

.sf-mount__code {
  padding: 3px 6px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.sf-scanlines {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  opacity: 0.16;
  pointer-events: none;
}

.sf-scanlines span {
  height: 1px;
  background: var(--text);
}

.sf-workspace__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  align-items: center;
  justify-content: space-between;
  min-height: 29px;
  padding: 6px 11px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.sf-workspace__foot span:nth-child(2) {
  color: var(--text-muted);
}

.sf-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.sf-side__block {
  flex: 0 0 auto;
}

.sf-contract {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 4px 11px;
}

.sf-contract div {
  display: flex;
  gap: 9px;
  align-items: baseline;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
}

.sf-contract div:last-child {
  border-bottom: 0;
}

.sf-contract dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-contract dd {
  overflow: hidden;
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 6px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-capabilities {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 4px 11px 6px;
  list-style: none;
}

.sf-capabilities li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.sf-capabilities li:last-child {
  border-bottom: 0;
}

.sf-capabilities li > span:last-child {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-soft);
  font-size: 6px;
}

.sf-capabilities li > span:last-child.is-planned {
  color: var(--text-faint);
}

.sf-capabilities i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
}

.sf-side__note {
  margin: 0;
  padding: 0 11px 10px;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.55;
}

.sf-side__actions {
  display: flex;
  flex-direction: column;
  padding: 6px;
}

.sf-action {
  display: flex;
  gap: 7px;
  align-items: center;
  height: 31px;
  padding: 0 7px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.07em;
  transition:
    background-color 120ms linear,
    color 120ms linear;
}

.sf-action svg:last-child {
  margin-left: auto;
}

.sf-action:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.sf-action--primary {
  margin-bottom: 3px;
  border: 1px solid var(--line);
  color: var(--text-soft);
}

.sf-missing {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 40px;
  text-align: center;
}

.sf-missing__code {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.sf-missing h1 {
  margin: 14px 0 6px;
  color: transparent;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 400;
  -webkit-text-stroke: 1px var(--text);
}

.sf-missing p {
  margin: 0 0 20px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
}

.sf-missing a {
  padding: 8px 11px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.sf-missing a:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

@media (max-width: 1120px) {
  .sf-shell__grid {
    grid-template-columns: minmax(0, 1fr) 260px;
  }
}

@media (max-width: 900px) {
  .sf-shell__grid {
    grid-template-columns: 1fr;
  }

  .sf-shell__meta {
    display: none;
  }

  .sf-workspace__canvas {
    min-height: 300px;
  }
}
</style>
