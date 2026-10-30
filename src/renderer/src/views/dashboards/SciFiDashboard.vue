<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowUpRight, Fingerprint } from '@lucide/vue'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, findModule, modulePath } from '@renderer/data/modules'
import { telemetryFor } from '@renderer/data/telemetry'
import { useModuleMetrics } from '@renderer/features/todo/metrics'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTodoStore } from '@renderer/features/todo/store'
import DashboardSummaryWidget from './widgets/DashboardSummaryWidget.vue'

const router = useRouter()
const { clock } = useClock()
const { state: todoState, stats: todoStats } = useTodoStore()
const { setMode } = useTodoBrowseMode()
const metricFor = useModuleMetrics()
const selectedId = ref(MODULES[0].id)

const selected = computed(() => findModule(selectedId.value) ?? MODULES[0])
const telemetry = computed(() => telemetryFor(selectedId.value))
const selectedMetric = computed(() => metricFor(selected.value.id))
const selectedLoad = computed(() =>
  selected.value.id === 'tasks' && todoState.loaded ? todoStats.value.completion : telemetry.value.load
)
const selectedOutput = computed(() => {
  if (selected.value.id === 'tasks' && todoState.loaded) {
    return `${todoStats.value.open} OPEN / ${todoStats.value.done} DONE`
  }
  return telemetry.value.output[0]
})
const primaryLabel = computed(() => (selected.value.id === 'tasks' ? 'OPEN' : 'PRIMARY'))

const bootLines = computed(() => [
  `> LOADING ${selected.value.id.toUpperCase()}.MOD`,
  `> AUTH NODE ${String(selected.value.index).padStart(2, '0')}`,
  `> ${telemetry.value.status} / ${telemetry.value.load}%`,
  '> SCRIPT SIGNATURE VERIFIED'
])

const terrainPaths = [
  'M0 188 C 42 148 92 198 148 166 S 254 128 312 174 S 416 146 474 184 S 568 124 632 166 S 716 142 800 178',
  'M0 206 C 56 166 108 218 168 182 S 280 154 344 200 S 430 168 494 206 S 584 148 660 186 S 736 160 800 194',
  'M0 226 C 64 194 124 236 190 208 S 306 180 376 220 S 470 190 540 224 S 632 176 706 210 S 760 194 800 214',
  'M0 250 C 74 220 136 262 214 232 S 330 208 402 246 S 494 220 570 250 S 656 206 724 236 S 776 226 800 242',
  'M0 278 C 82 252 152 288 228 264 S 346 236 420 274 S 516 250 592 276 S 682 242 748 266 S 788 256 800 268'
]

const triangles = [
  { x: 128, y: 198, scale: 0.8 },
  { x: 320, y: 218, scale: 0.65 },
  { x: 488, y: 192, scale: 0.9 },
  { x: 642, y: 230, scale: 0.7 },
  { x: 718, y: 176, scale: 0.55 }
]

const barcodeBars = Array.from({ length: 28 }, (_, index) => index)

function selectModule(id: string): void {
  selectedId.value = id
}

function moduleState(id: string): string {
  if (id === 'tasks') return todoState.loaded ? `${todoStats.value.open} OPEN` : 'SYNC'
  return telemetryFor(id).status
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}
</script>

<template>
  <section class="sf-dashboard">
    <div class="sf-field" aria-hidden="true">
      <svg class="sf-network" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M6 20 L18 20 L24 28 L38 28 L46 21 L64 21 L70 16 L91 16" />
        <path d="M8 67 L22 67 L30 59 L48 59 L56 66 L74 66 L82 59 L93 59" />
        <path d="M45 20 L45 38 L53 45 L53 59 L47 66" />
        <path d="M24 28 L24 46 L18 54 L18 67" />
        <path d="M70 16 L70 36 L82 44 L82 59" />
        <path d="M6 86 L24 86 L34 78 L56 78 L64 84 L88 84" />
        <circle cx="24" cy="28" r="0.5" />
        <circle cx="46" cy="21" r="0.6" />
        <circle cx="70" cy="16" r="0.5" />
        <circle cx="53" cy="45" r="0.7" />
        <circle cx="48" cy="59" r="0.5" />
        <circle cx="82" cy="44" r="0.5" />
        <rect x="23.3" y="45.3" width="1.4" height="1.4" />
        <rect x="52.3" y="58.3" width="1.4" height="1.4" />
        <rect x="81.3" y="43.3" width="1.4" height="1.4" />
      </svg>
      <span class="sf-field__cross sf-field__cross--a" />
      <span class="sf-field__cross sf-field__cross--b" />
      <span class="sf-field__cross sf-field__cross--c" />
    </div>

    <header class="sf-top">
      <div class="sf-brand">
        <span class="sf-brand__sigil" aria-hidden="true">///</span>
        <span class="sf-brand__name">DITTO</span>
        <span class="sf-brand__divider">/</span>
        <span class="sf-brand__page">ACCESS POINT</span>
      </div>
      <div class="sf-top__meta">
        <span><i /> NODE 07 / ONLINE</span>
        <span>LOCAL / ENCRYPTED</span>
        <span>{{ clock.isoDate }} / {{ clock.time }}</span>
      </div>
    </header>

    <div class="sf-main">
      <aside class="sf-access">
        <div class="sf-access__head">
          <div>
            <span class="sf-kicker">:: MODULE ACCESS</span>
            <strong class="sf-outline-id">SN-02</strong>
          </div>
          <span class="sf-access__count">07<br /><em>NODES</em></span>
        </div>

        <nav class="sf-menu" aria-label="Module access">
          <button
            v-for="(module, index) in MODULES"
            :key="module.id"
            type="button"
            class="sf-menu__item"
            :class="{ 'is-selected': selectedId === module.id }"
            :style="{ '--i': index }"
            :aria-pressed="selectedId === module.id"
            :title="`${module.name} — double-click to open`"
            @click="selectModule(module.id)"
            @dblclick="openModule(module.id)"
          >
            <span class="sf-menu__index">0{{ index + 1 }}</span>
            <span class="sf-menu__name">{{ module.name }}</span>
            <span class="sf-menu__state">{{ moduleState(module.id) }}</span>
            <span class="sf-menu__arrow" aria-hidden="true">▸</span>
          </button>
        </nav>

        <div class="sf-access__foot">
          <div class="sf-mini-log">
            <span>BOOTING ...</span>
            <span>CRACKING LOCK</span>
            <span class="is-green">STATUS / READY</span>
          </div>
          <div class="sf-barcode" aria-hidden="true">
            <i v-for="bar in barcodeBars" :key="bar" />
          </div>
          <div class="sf-access__coords">
            <span>35.7128° N</span>
            <span>139.7978° E</span>
          </div>
        </div>
      </aside>

      <main class="sf-center">
        <section class="sf-hero">
          <div class="sf-hero__head">
            <span class="sf-green-tag">// ACCESS POINT</span>
            <span class="sf-hero__coords">SEC.04 / GRID 117-B / {{ telemetry.channel }}</span>
          </div>

          <div class="sf-title-wrap">
            <h1 class="sf-title" :data-text="selected.name.toUpperCase()">
              {{ selected.name.toUpperCase() }}
            </h1>
            <span class="sf-title-zh">{{ selected.nameZh }}</span>
          </div>

          <div class="sf-hero__body">
            <div class="sf-hero__copy">
              <span class="sf-kicker">NODE {{ selected.index }} / {{ telemetry.status }} / PRIORITY {{ telemetry.priority }}</span>
              <p>{{ selected.description }}</p>
              <button type="button" class="sf-run" @click="openModule(selected.id)">
                <span>RUN MODULE</span>
                <span class="sf-run__code">{{ selected.id.toUpperCase() }}.MOD</span>
                <ArrowUpRight :size="14" :stroke-width="1.5" />
              </button>
            </div>

            <div class="sf-hero__readouts">
              <div><span>LOAD</span><strong>{{ selectedLoad }}<small>%</small></strong></div>
              <div><span>{{ primaryLabel }}</span><strong>{{ selectedMetric.value }}<small>{{ selectedMetric.unit }}</small></strong></div>
              <div><span>OUTPUT</span><strong class="sf-hero__output">{{ selectedOutput }}</strong></div>
            </div>
          </div>

          <div class="sf-hero__slashes" aria-hidden="true">
            <span /><span /><span /><span /><span />
          </div>
        </section>

        <section class="sf-terrain">
          <div class="sf-terrain__head">
            <span class="sf-kicker">ROVER 01 / TERRAIN SCAN</span>
            <span>TOPOLOGY / {{ telemetry.channel }}</span>
            <span class="sf-green-text">LIVE ●</span>
          </div>

          <div class="sf-terrain__canvas">
            <svg viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true">
              <g class="sf-terrain__grid">
                <path v-for="line in 9" :key="`h-${line}`" :d="`M 0 ${line * 30} H 800`" />
                <path v-for="line in 15" :key="`v-${line}`" :d="`M ${line * 55} 0 V 300`" />
              </g>
              <g class="sf-terrain__mesh">
                <path v-for="(path, index) in terrainPaths" :key="index" :d="path" />
              </g>
              <g class="sf-terrain__markers">
                <path
                  v-for="(triangle, index) in triangles"
                  :key="index"
                  :d="`M ${triangle.x - 6 * triangle.scale} ${triangle.y + 5 * triangle.scale} L ${triangle.x} ${triangle.y - 5 * triangle.scale} L ${triangle.x + 6 * triangle.scale} ${triangle.y + 5 * triangle.scale} Z`"
                />
              </g>
            </svg>
            <span class="sf-terrain__tag sf-terrain__tag--a">SEC-04</span>
            <span class="sf-terrain__tag sf-terrain__tag--b">117-B</span>
            <span class="sf-terrain__tag sf-terrain__tag--c">ROVER / 01</span>
          </div>

          <div class="sf-terrain__foot">
            <span>54% SIGNAL</span>
            <span>90% RANGE</span>
            <span>76% CORE</span>
            <span class="sf-terrain__barcode" aria-hidden="true">
              <i v-for="bar in 18" :key="bar" />
            </span>
          </div>
        </section>
      </main>

      <aside class="sf-side">
        <section class="sf-boot">
          <div class="sf-panel-head">
            <span>BOOT SEQUENCE / 02</span>
            <span class="sf-green-text">RUNNING</span>
          </div>

          <div class="sf-boot__red">CRACKING LOCK</div>

          <div class="sf-boot__fingerprint">
            <span class="sf-boot__frame" />
            <Fingerprint :size="62" :stroke-width="0.9" />
            <span class="sf-boot__corner sf-boot__corner--a" />
            <span class="sf-boot__corner sf-boot__corner--b" />
            <span class="sf-boot__corner sf-boot__corner--c" />
            <span class="sf-boot__corner sf-boot__corner--d" />
          </div>

          <div class="sf-boot__status">
            <span>STATUS</span>
            <strong>{{ telemetry.status }}</strong>
            <span>SCRIPT</span>
            <strong>{{ telemetry.load }}%</strong>
          </div>

          <div class="sf-boot__progress">
            <span :style="{ width: `${telemetry.load}%` }" />
          </div>

          <div class="sf-boot__log">
            <span v-for="line in bootLines" :key="line">{{ line }}</span>
          </div>
        </section>

        <RouterLink
          class="sf-task-focus"
          :to="modulePath('tasks')"
          aria-label="Open Today Brief in Kanban"
          @click="setMode('kanban')"
        >
          <DashboardSummaryWidget id="tasks-brief" variant="scifi" />
        </RouterLink>
      </aside>
    </div>

    <footer class="sf-foot">
      <span><i /> SYS.ACCESS_POINT / LOCAL</span>
      <span>NO EXTERNAL UPLINK</span>
      <span class="sf-foot__right">CTRL K / COMMAND</span>
    </footer>
  </section>
</template>

<style scoped>
.sf-dashboard {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 8px 14px 0;
  overflow: hidden;
  color: var(--text);
}

.sf-field {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.sf-network {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0.28;
}

.sf-network path {
  fill: none;
  stroke: color-mix(in srgb, var(--text) 24%, transparent);
  stroke-width: 0.55;
  vector-effect: non-scaling-stroke;
}

.sf-network circle {
  fill: var(--text-muted);
  opacity: 0.55;
}

.sf-network rect {
  fill: none;
  stroke: color-mix(in srgb, var(--text) 32%, transparent);
  stroke-width: 0.45;
  vector-effect: non-scaling-stroke;
}

.sf-field__cross {
  position: absolute;
  width: 11px;
  height: 11px;
  opacity: 0.35;
}

.sf-field__cross::before,
.sf-field__cross::after {
  position: absolute;
  top: 50%;
  left: 50%;
  background: var(--text);
  content: '';
  transform: translate(-50%, -50%);
}

.sf-field__cross::before {
  width: 11px;
  height: 1px;
}

.sf-field__cross::after {
  width: 1px;
  height: 11px;
}

.sf-field__cross--a {
  top: 13%;
  left: 38%;
}

.sf-field__cross--b {
  top: 68%;
  left: 76%;
}

.sf-field__cross--c {
  top: 83%;
  left: 32%;
}

.sf-top {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 0 0 38px;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
}

.sf-brand {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.sf-brand__sigil {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: -0.24em;
}

.sf-brand__name {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.sf-brand__divider {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
}

.sf-brand__page {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.sf-top__meta {
  display: flex;
  gap: 17px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.sf-top__meta span:first-child {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
}

.sf-top__meta i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-soft);
  box-shadow: 0 0 7px color-mix(in srgb, var(--text-soft) 40%, transparent);
}

.sf-main {
  position: relative;
  z-index: 1;
  display: grid;
  flex: 1;
  grid-template-columns: 286px minmax(0, 1fr) 286px;
  grid-template-rows: minmax(0, 1fr) 206px;
  gap: 8px;
  min-height: 0;
  padding: 8px 0;
}

.sf-access,
.sf-hero,
.sf-terrain,
.sf-boot,
.sf-matrix {
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 66%, transparent);
}

.sf-access,
.sf-hero,
.sf-terrain {
  clip-path: polygon(
    0 0,
    calc(100% - 12px) 0,
    100% 12px,
    100% 100%,
    12px 100%,
    0 calc(100% - 12px)
  );
}

.sf-access {
  display: flex;
  grid-column: 1 / 2;
  grid-row: 1 / 3;
  flex-direction: column;
  padding: 15px 0 0;
  overflow: hidden;
}

.sf-access__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 0 15px;
}

.sf-kicker {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.sf-outline-id {
  display: block;
  margin-top: 9px;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(30px, 3.1vw, 44px);
  font-weight: 400;
  letter-spacing: 0.02em;
  line-height: 0.8;
  white-space: nowrap;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 80%, transparent);
}

.sf-access__count {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 24px;
  line-height: 0.9;
  text-align: right;
}

.sf-access__count em {
  color: var(--text-faint);
  font-size: 6px;
  font-style: normal;
  letter-spacing: 0.1em;
}

.sf-menu {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  min-height: 0;
  padding: 16px 12px;
}

.sf-menu__item {
  position: relative;
  display: grid;
  grid-template-columns: 31px minmax(0, 1fr) auto 15px;
  gap: 8px;
  align-items: center;
  width: calc(100% - 14px);
  min-height: 48px;
  margin-left: calc(var(--i) * 2px);
  padding: 8px 11px;
  border: 1px solid color-mix(in srgb, var(--text) 18%, transparent);
  background: color-mix(in srgb, var(--surface) 76%, transparent);
  color: var(--text-soft);
  clip-path: polygon(7px 0, 100% 0, calc(100% - 7px) 100%, 0 100%);
  text-align: left;
  transition:
    color 120ms linear,
    background-color 120ms linear,
    border-color 120ms linear,
    transform 160ms var(--ease-out);
}

.sf-menu__item:hover {
  border-color: color-mix(in srgb, var(--text) 40%, transparent);
  color: var(--text);
  transform: translateX(3px);
}

.sf-menu__item.is-selected {
  border-color: var(--text);
  background: var(--text);
  color: var(--warm-ink);
  transform: translateX(7px);
}

.sf-menu__item.is-selected::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 4px;
  background: var(--accent);
  content: '';
}

.sf-menu__index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
}

.sf-menu__item.is-selected .sf-menu__index,
.sf-menu__item.is-selected .sf-menu__state {
  color: color-mix(in srgb, var(--warm-ink) 52%, transparent);
}

.sf-menu__name {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.02em;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-menu__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.02em;
}

.sf-menu__arrow {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 13px;
  text-align: right;
}

.sf-menu__item.is-selected .sf-menu__arrow {
  color: var(--accent);
}

.sf-access__foot {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 10px;
  padding: 12px 15px 14px;
  border-top: 1px solid var(--line);
}

.sf-mini-log {
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.sf-mini-log .is-green {
  color: var(--text-soft);
}

.sf-barcode {
  display: flex;
  gap: 2px;
  align-items: stretch;
  height: 12px;
  color: var(--text-muted);
}

.sf-barcode i {
  display: block;
  width: 1px;
  height: 100%;
  background: currentColor;
}

.sf-access__coords {
  display: flex;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.sf-center {
  display: grid;
  grid-column: 2 / 3;
  grid-row: 1 / 3;
  grid-template-rows: minmax(0, 1fr) 206px;
  gap: 8px;
  min-width: 0;
  min-height: 0;
}

.sf-hero {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 18px 20px 0;
  overflow: hidden;
}

.sf-hero::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 1px;
  background: linear-gradient(90deg, var(--text-soft), transparent 58%);
  content: '';
}

.sf-hero__head {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
}

.sf-green-tag {
  padding: 5px 9px;
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.sf-hero__coords {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.sf-title-wrap {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  min-height: 0;
}

.sf-title {
  position: relative;
  z-index: 1;
  margin: 0;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(52px, 6.1vw, 91px);
  font-weight: 400;
  letter-spacing: 0.015em;
  line-height: 0.92;
  white-space: nowrap;
  -webkit-text-stroke: 1.2px color-mix(in srgb, var(--text) 88%, transparent);
}

.sf-title::before,
.sf-title::after {
  position: absolute;
  top: 0;
  left: 0;
  content: attr(data-text);
  opacity: 0.08;
  pointer-events: none;
}

.sf-title::before {
  color: var(--text-soft);
  transform: translate(3px, 0);
}

.sf-title::after {
  color: var(--danger);
  opacity: 0.12;
  transform: translate(-3px, 1px);
  clip-path: inset(44% 0 42% 0);
}

.sf-title-zh {
  position: absolute;
  right: 0;
  bottom: 18px;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.sf-hero__body {
  display: flex;
  flex: 0 0 auto;
  gap: 20px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 0 0 19px;
}

.sf-hero__copy {
  max-width: 390px;
}

.sf-hero__copy > .sf-kicker {
  color: var(--text-soft);
}

.sf-hero__copy p {
  margin: 8px 0 13px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.65;
}

.sf-run {
  display: inline-flex;
  gap: 12px;
  align-items: center;
  min-width: 242px;
  padding: 10px 12px;
  border: 1px solid var(--text);
  background: var(--text);
  color: var(--warm-ink);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  transition:
    background-color 130ms linear,
    color 130ms linear;
}

.sf-run:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.sf-run__code {
  margin-left: auto;
  color: var(--warm-muted);
}

.sf-hero__readouts {
  display: flex;
  flex: 0 0 auto;
  gap: 0;
  align-items: stretch;
}

.sf-hero__readouts div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 84px;
  padding: 0 14px;
  border-left: 1px solid var(--line);
}

.sf-hero__readouts div:first-child {
  border-left: 0;
}

.sf-hero__readouts div:last-child {
  min-width: 138px;
}

.sf-hero__readouts span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.sf-hero__readouts strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 19px;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1;
}

.sf-hero__readouts small {
  margin-left: 2px;
  color: var(--text-muted);
  font-size: 7px;
}

.sf-hero__output {
  overflow: hidden;
  font-size: 8px !important;
  letter-spacing: 0.01em !important;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-hero__slashes {
  display: flex;
  gap: 3px;
  align-items: center;
  position: absolute;
  top: 83px;
  right: 20px;
  opacity: 0.6;
}

.sf-hero__slashes span {
  display: block;
  width: 15px;
  height: 1px;
  background: var(--text-faint);
  transform: rotate(-45deg);
}

.sf-terrain {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sf-terrain__head {
  display: flex;
  flex: 0 0 27px;
  gap: 14px;
  align-items: center;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.sf-green-text {
  color: var(--text-soft);
}

.sf-terrain__head span:nth-child(2) {
  margin-left: auto;
}

.sf-terrain__canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 50% 65%, color-mix(in srgb, var(--text) 5%, transparent), transparent 58%),
    repeating-linear-gradient(
      0deg,
      transparent 0 27px,
      color-mix(in srgb, var(--text) 3%, transparent) 28px
    );
}

.sf-terrain__canvas svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.sf-terrain__grid path {
  fill: none;
  stroke: color-mix(in srgb, var(--text) 7%, transparent);
  stroke-width: 0.5;
  vector-effect: non-scaling-stroke;
}

.sf-terrain__mesh path {
  fill: none;
  stroke: color-mix(in srgb, var(--text) 28%, transparent);
  stroke-width: 0.9;
  vector-effect: non-scaling-stroke;
}

.sf-terrain__mesh path:nth-child(2n) {
  stroke: color-mix(in srgb, var(--text) 18%, transparent);
}

.sf-terrain__markers path {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.sf-terrain__tag {
  position: absolute;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.sf-terrain__tag--a {
  top: 24px;
  left: 30px;
  color: var(--text-muted);
}

.sf-terrain__tag--b {
  top: 24px;
  right: 30px;
}

.sf-terrain__tag--c {
  bottom: 17px;
  left: 30px;
}

.sf-terrain__foot {
  display: flex;
  flex: 0 0 25px;
  gap: 17px;
  align-items: center;
  padding: 0 12px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.sf-terrain__barcode {
  display: flex;
  gap: 2px;
  height: 9px;
  margin-left: auto;
}

.sf-terrain__barcode i {
  width: 1px;
  height: 100%;
  background: var(--text-muted);
}

.sf-side {
  display: flex;
  grid-column: 3 / 4;
  grid-row: 1 / 3;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
}

.sf-boot {
  display: flex;
  flex: 1.15;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 0 12px 12px;
  border-color: color-mix(in srgb, var(--text) 20%, transparent);
}

.sf-boot,
.sf-matrix {
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 11px), calc(100% - 11px) 100%, 0 100%);
}

.sf-task-focus {
  display: flex;
  flex: 0.85;
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 66%, transparent);
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 11px), calc(100% - 11px) 100%, 0 100%);
  transition:
    border-color 130ms linear,
    background-color 130ms linear;
}

.sf-task-focus:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--surface) 74%, transparent);
}

.sf-task-focus :deep(.dashboard-brief) {
  flex: 1;
  gap: 7px;
  min-height: 0;
  padding: 10px 12px;
}

.sf-task-focus :deep(.dashboard-brief__headline) {
  font-size: clamp(15px, 1.2vw, 19px);
}

.sf-task-focus :deep(.task-focus-widget) {
  flex: 1;
  gap: 7px;
  min-height: 0;
  padding: 10px 12px;
}

.sf-task-focus :deep(.task-focus-widget__item) {
  padding: 5px 0;
}

.sf-task-focus :deep(.task-focus-widget__metrics) {
  gap: 4px;
}

.sf-task-focus :deep(.task-focus-widget__metrics div) {
  padding: 4px 6px;
}

.sf-panel-head {
  display: flex;
  flex: 0 0 28px;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-boot__red {
  display: flex;
  flex: 0 0 25px;
  align-items: center;
  margin: 11px 0;
  padding: 0 8px;
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.sf-boot__fingerprint {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 100px;
  color: var(--text);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--text) 18%, transparent);
  background:
    repeating-linear-gradient(
      0deg,
      transparent 0 6px,
      color-mix(in srgb, var(--text) 4%, transparent) 7px
    ),
    repeating-linear-gradient(
      90deg,
      transparent 0 6px,
      color-mix(in srgb, var(--text) 3%, transparent) 7px
    );
}

.sf-boot__fingerprint > svg {
  opacity: 0.8;
  filter: drop-shadow(0 0 12px color-mix(in srgb, var(--text) 14%, transparent));
}

.sf-boot__frame {
  position: absolute;
  width: 93px;
  height: 93px;
  border: 1px solid color-mix(in srgb, var(--text) 18%, transparent);
  transform: rotate(45deg);
}

.sf-boot__corner {
  position: absolute;
  width: 9px;
  height: 9px;
  border-color: var(--text-muted);
  border-style: solid;
}

.sf-boot__corner--a {
  top: 7px;
  left: 7px;
  border-width: 1px 0 0 1px;
}

.sf-boot__corner--b {
  top: 7px;
  right: 7px;
  border-width: 1px 1px 0 0;
}

.sf-boot__corner--c {
  bottom: 7px;
  left: 7px;
  border-width: 0 0 1px 1px;
}

.sf-boot__corner--d {
  right: 7px;
  bottom: 7px;
  border-width: 0 1px 1px 0;
}

.sf-boot__status {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  padding: 11px 0 7px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.sf-boot__status strong {
  color: var(--text-soft);
  font-weight: 400;
  text-align: right;
}

.sf-boot__progress {
  flex: 0 0 3px;
  background: var(--line);
}

.sf-boot__progress span {
  display: block;
  height: 100%;
  background: var(--text-soft);
  transition: width 400ms var(--ease-out);
}

.sf-boot__log {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 3px;
  padding-top: 9px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  line-height: 1.4;
}

.sf-boot__log span:last-child {
  color: var(--text-soft);
}

.sf-matrix {
  display: flex;
  flex: 0.85;
  flex-direction: column;
  min-height: 0;
  padding: 0 12px 10px;
}

.sf-matrix__grid {
  display: grid;
  flex: 1;
  grid-template-columns: 1fr 1fr;
  gap: 9px 12px;
  align-content: center;
  padding-top: 8px;
}

.sf-stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.sf-stat__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.sf-stat strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1;
}

.sf-stat small {
  margin-left: 2px;
  color: var(--text-faint);
  font-size: 6px;
}

.sf-stat__bar {
  display: flex;
  gap: 2px;
  align-items: flex-end;
  height: 28px;
  padding-top: 2px;
}

.sf-stat__bar i {
  flex: 1;
  height: 100%;
  background-image: radial-gradient(
    color-mix(in srgb, var(--text) 28%, transparent) 0.7px,
    transparent 0.8px
  );
  background-size: 3px 3px;
  opacity: 0.3;
}

.sf-stat__bar i.is-on {
  background-image: radial-gradient(
    color-mix(in srgb, var(--text) 80%, transparent) 0.7px,
    transparent 0.8px
  );
  opacity: 0.9;
}

.sf-matrix__foot {
  display: flex;
  flex: 0 0 22px;
  gap: 10px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.sf-barcode--small {
  height: 8px;
  margin-left: auto;
}

.sf-barcode--small i {
  background: var(--text-faint);
}

.sf-foot {
  display: flex;
  position: relative;
  z-index: 1;
  flex: 0 0 26px;
  gap: 17px;
  align-items: center;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.sf-foot span:first-child {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
}

.sf-foot i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-soft);
  box-shadow: 0 0 6px color-mix(in srgb, var(--text-soft) 34%, transparent);
}

.sf-foot__right {
  margin-left: auto;
}

@media (max-width: 1180px) {
  .sf-main {
    grid-template-columns: 252px minmax(0, 1fr) 252px;
    grid-template-rows: minmax(0, 1fr) 190px;
  }

  .sf-center {
    grid-template-rows: minmax(0, 1fr) 190px;
  }

  .sf-title {
    font-size: 58px;
  }

  .sf-menu__item {
    min-height: 44px;
  }

  .sf-menu__name {
    font-size: 10px;
  }

  .sf-hero__readouts div {
    min-width: 64px;
    padding: 0 9px;
  }

  .sf-hero__readouts div:last-child {
    min-width: 100px;
  }

  .sf-hero__copy {
    max-width: 300px;
  }
}

@media (max-width: 980px) {
  .sf-dashboard {
    overflow: auto;
  }

  .sf-main {
    grid-template-columns: 220px minmax(0, 1fr);
    grid-template-rows: auto auto;
  }

  .sf-side {
    display: none;
  }

  .sf-access {
    grid-row: 1 / 3;
  }

  .sf-center {
    grid-column: 2 / 3;
    grid-row: 1 / 3;
    min-height: 620px;
  }

  .sf-hero {
    min-height: 390px;
  }

  .sf-terrain {
    min-height: 200px;
  }
}
</style>
