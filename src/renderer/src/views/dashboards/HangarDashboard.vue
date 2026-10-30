<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { AlertTriangle, ArrowUpRight, ChevronRight } from '@lucide/vue'
import HangarPlate from '@renderer/components/HangarPlate.vue'
import HangarSchematic from '@renderer/components/HangarSchematic.vue'
import DashboardTodoBriefWidget from './widgets/DashboardTodoBriefWidget.vue'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, findModule, modulePath } from '@renderer/data/modules'
import { telemetryFor } from '@renderer/data/telemetry'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTodoFocus } from '@renderer/features/todo/useTodoFocus'
import { useModuleMetrics } from '@renderer/features/todo/metrics'
import { useTodoStore } from '@renderer/features/todo/store'

const router = useRouter()
const { clock } = useClock()
const { stats: todoStats, state: todoState } = useTodoStore()
const { data: focus } = useTodoFocus()
const { setMode } = useTodoBrowseMode()
const metricFor = useModuleMetrics()

const selectedId = ref('tasks')
const selected = computed(() => findModule(selectedId.value) ?? MODULES[0])
const telemetry = computed(() => telemetryFor(selectedId.value))
const selectedMetric = computed(() => metricFor(selected.value.id))

const selectedLoad = computed(() => {
  if (selected.value.id === 'tasks' && todoState.loaded) return todoStats.value.completion
  return Math.round(telemetry.value.load)
})

const selectedStatus = computed(() => {
  if (selected.value.id === 'tasks') return todoState.loaded ? 'SYNCHRONIZED' : 'SYNCING'
  return telemetry.value.status
})

const selectedOutput = computed(() => {
  if (selected.value.id === 'tasks' && todoState.loaded) {
    return [
      `${todoStats.value.open} OPEN / ${todoStats.value.total} TOTAL`,
      `${focus.value.dueToday} DUE TODAY / ${focus.value.completedToday} DONE`,
      'TASK BUS SYNCHRONIZED'
    ]
  }
  return telemetry.value.output
})

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function moduleState(id: string): string {
  if (id === 'tasks') return todoState.loaded ? `${pad(todoStats.value.open)} OPEN` : 'SYNC'
  return telemetryFor(id).status
}

function selectModule(id: string): void {
  selectedId.value = id
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}

function sortie(): void {
  openModule(selected.value.id)
}

function openKanban(): void {
  setMode('kanban')
  openModule('tasks')
}
</script>

<template>
  <section class="hg-dashboard">
    <div class="hg-backdrop" aria-hidden="true">
      <span class="hg-watermark">DITTO</span>
      <div class="hg-mass hg-mass--left" />
      <div class="hg-mass hg-mass--right" />
      <div class="hg-mass hg-mass--base" />
      <div class="hg-flat hg-flat--left" />
      <div class="hg-flat hg-flat--right" />
      <div class="hg-stripes hg-stripes--bl" />
      <div class="hg-stripes hg-stripes--top" />
      <div class="hg-hatch hg-hatch--a" />
      <div class="hg-hatch hg-hatch--b" />
      <span class="hg-guide hg-guide--a" />
      <span class="hg-guide hg-guide--b" />
      <span class="hg-cross hg-cross--a" />
      <span class="hg-cross hg-cross--b" />
    </div>

    <header class="hg-header">
      <div class="hg-brand">
        <span class="hg-brand__mark" aria-hidden="true"><i /><i /><i /></span>
        <span class="hg-brand__word">DITTO</span>
        <span class="hg-brand__slash">/</span>
        <span class="hg-brand__page">MOBILE OPERATIONS</span>
        <span class="hg-brand__unit">HANGAR 01 / FRAME-001</span>
      </div>
      <div class="hg-header__meta">
        <span class="hg-live"><i /> ALL SYSTEMS NOMINAL</span>
        <span class="hg-header__dim">LOCAL / ENCRYPTED</span>
        <span class="hg-header__time">{{ clock.time }}</span>
        <span class="hg-header__date">{{ clock.date }} {{ clock.weekday }}</span>
      </div>
    </header>

    <div class="hg-layout">
      <HangarPlate
        tag="aside"
        class="hg-rail"
        :cuts="[38, 16, 22, 18]"
        :features="[{ side: 'right', type: 'trapezoid', at: 300, width: 110, depth: 7 }]"
        :elevation="2"
      >
        <HangarPlate
          class="hg-rail__cap"
          tone="ink"
          :cuts="[22, 7, 17, 9]"
          :elevation="1"
        >
          <span class="hg-rail__eyebrow">UNIT REGISTRY</span>
          <strong>RX-00</strong>
          <span class="hg-rail__sub">DITTO FRAME / LIGHT</span>
          <span class="hg-rail__mode">MODE / {{ todoState.loaded ? 'ONLINE' : 'BOOT' }}</span>
        </HangarPlate>

        <nav class="hg-menu" aria-label="Module bays">
          <button
            v-for="(module, index) in MODULES"
            :key="module.id"
            type="button"
            class="hg-menu__item"
            :class="{ 'is-active': selectedId === module.id }"
            :style="{ '--i': index }"
            :aria-pressed="selectedId === module.id"
            :title="`${module.name} 鈥?select, double-click to launch`"
            @click="selectModule(module.id)"
            @dblclick="openModule(module.id)"
          >
            <span class="hg-menu__index">{{ module.index }}</span>
            <span class="hg-menu__copy">
              <strong>{{ module.name }}</strong>
              <small>{{ module.nameZh }}</small>
            </span>
            <span class="hg-menu__state">{{ moduleState(module.id) }}</span>
            <i class="hg-menu__node" aria-hidden="true" />
          </button>
        </nav>

        <div class="hg-rail__hatch" aria-hidden="true" />

        <footer class="hg-rail__foot">
          <div class="hg-barcode" aria-hidden="true">
            <i v-for="bar in 22" :key="bar" :style="{ '--w': (bar % 4) + 1 }" />
          </div>
          <span>FRAME-001 / LOCAL</span>
          <span class="hg-rail__serial">SN 00-117 / REV 03</span>
        </footer>
      </HangarPlate>

      <main class="hg-center">
        <HangarPlate
          tag="article"
          class="hg-stage"
          :cuts="[34, 14, 38, 16]"
          :features="[
            { side: 'top', type: 'trapezoid', at: 430, width: 300, depth: 8 },
            { side: 'right', type: 'trapezoid', at: 300, width: 150, depth: 9 },
            { side: 'bottom', type: 'notch', at: 280, width: 220, depth: 8 }
          ]"
          :elevation="2"
        >
          <HangarPlate
            class="hg-specbar"
            tone="ink"
            :cuts="[17, 5, 12, 6]"
            :elevation="2"
          >
            <span class="hg-specbar__tag">SPEC SHEET / {{ selected.index }}</span>
            <span class="hg-specbar__meta">MODULE BAY {{ selected.index }} / READY</span>
            <span class="hg-specbar__code">{{ selected.id.toUpperCase() }} / 01</span>
          </HangarPlate>
          <span class="hg-stage__chip">LIGHT / 01</span>

          <div class="hg-stage__topline" aria-hidden="true">
            <span class="hg-stage__toprule" />
            <span class="hg-stage__topnode hg-stage__topnode--a" />
            <span class="hg-stage__topnode hg-stage__topnode--b" />
            <span class="hg-stage__topticks"><i v-for="tick in 12" :key="tick" /></span>
            <span class="hg-hud-chevrons hg-stage__chevrons">
              <i v-for="chevron in 3" :key="chevron" />
            </span>
            <span class="hg-hud-qr hg-stage__qr">
              <i
                v-for="cell in 25"
                :key="cell"
                :class="{ 'is-on': [0, 1, 2, 5, 7, 10, 12, 14, 18, 20, 22, 24].includes(cell) }"
              />
            </span>
            <span class="hg-hud-segments hg-stage__segments">
              <i v-for="segment in 9" :key="segment" />
            </span>
            <span class="hg-stage__topdots"><i v-for="dot in 24" :key="dot" /></span>
            <span class="hg-barcode-mini hg-barcode-mini--top">
              <i v-for="bar in 26" :key="bar" :style="{ '--w': (bar % 3) + 1 }" />
            </span>
            <span class="hg-stage__toplabel">SURFACE / 04</span>
          </div>

          <div class="hg-stage__canvas">
            <Transition name="hg-swap" mode="out-in">
              <div :key="selected.id" class="hg-stage__content">
                <div class="hg-stage__copy">
                  <div class="hg-stage__eyebrow">
                    <span>BAY {{ selected.index }}</span>
                    <span class="hg-stage__status">{{ selectedStatus }}</span>
                  </div>

                  <h1 class="hg-stage__title">
                    <span class="hg-stage__number">{{ selected.index }}</span>
                    <span class="hg-stage__name">{{ selected.name }}</span>
                    <em>{{ selected.nameZh }}</em>
                  </h1>

                  <p class="hg-stage__desc">{{ selected.description }}</p>

                  <div class="hg-stage__tags">
                    <span v-for="tag in selected.tags" :key="tag">{{ tag }}</span>
                    <span class="hg-stage__metric">
                      {{ selectedMetric.value }} <em>{{ selectedMetric.unit ?? '' }}</em>
                      {{ selectedMetric.label }}
                    </span>
                  </div>

                  <div class="hg-stage__actions">
                    <HangarPlate
                      tag="button"
                      type="button"
                      class="hg-sortie"
                      tone="ink"
                      :cuts="[12, 4, 9, 4]"
                      :elevation="1"
                      @click="sortie"
                    >
                      <span>SORTIE</span>
                      <ArrowUpRight :size="15" :stroke-width="2" />
                    </HangarPlate>
                    <HangarPlate
                      tag="button"
                      type="button"
                      class="hg-ghost"
                      :cuts="[9, 4, 8, 4]"
                      :elevation="1"
                      @click="openModule(selected.id)"
                    >
                      <span>BAY DETAIL</span>
                      <ChevronRight :size="14" :stroke-width="1.8" />
                    </HangarPlate>
                  </div>

                  <div class="hg-stage__meta">
                    <span><i /> ONLINE</span>
                    <span>MODULE {{ selected.index }}</span>
                    <span>{{ selectedMetric.label }}</span>
                  </div>
                </div>

                <div class="hg-stage__art">
                  <HangarPlate
                    class="hg-art"
                    :cuts="[42, 14, 32, 18]"
                    :features="[{ side: 'left', type: 'notch', at: 240, width: 110, depth: 6 }]"
                    :elevation="1"
                  >
                    <span class="hg-art__tag">DETAIL 01</span>
                    <span class="hg-art__serial">RX-00 / FRAME</span>
                    <HangarSchematic />
                  </HangarPlate>
                  <div class="hg-art__label hg-art__label--a">
                    <span>ARMOR</span>
                    <strong>WHITE / TYPE-01</strong>
                  </div>
                  <div class="hg-art__label hg-art__label--b">
                    <span>FRAME</span>
                    <strong>RX-00 / LOCAL</strong>
                  </div>
                </div>
              </div>
            </Transition>

            <span class="hg-connector hg-connector--a" aria-hidden="true" />
            <span class="hg-connector hg-connector--b" aria-hidden="true" />
          </div>

          <div class="hg-stage__decor" aria-hidden="true">
            <span class="hg-stage__ruler" />
            <span class="hg-hatch-block hg-hatch-block--stage" />
            <span class="hg-barcode-mini hg-barcode-mini--stage">
              <i v-for="bar in 30" :key="bar" :style="{ '--w': (bar % 3) + 1 }" />
            </span>
            <span class="hg-hud-segments hg-hud-segments--stage">
              <i v-for="segment in 9" :key="segment" />
            </span>
          </div>

          <HangarPlate
            class="hg-stage__foot"
            tone="ink"
            :cuts="[15, 5, 12, 5]"
            :elevation="2"
          >
            <span class="hg-stage__channel">CH-{{ selected.index }} / {{ telemetry.channel }}</span>
            <div class="hg-meter">
              <span>LOAD</span>
              <div class="hg-meter__track"><i :style="{ width: `${selectedLoad}%` }" /></div>
              <strong>{{ pad(selectedLoad) }}%</strong>
            </div>
            <span class="hg-stage__warning">
              <AlertTriangle :size="11" :stroke-width="1.8" />
              PREVIEW / REFERENCE BUILD
            </span>
          </HangarPlate>
        </HangarPlate>

        <div class="hg-stats">
          <HangarPlate
            class="hg-stat hg-stat--ink"
            tone="ink"
            :cuts="[16, 5, 13, 6]"
            :elevation="2"
          >
            <span>OPEN TASKS</span>
            <strong>{{ pad(todoStats.open) }}</strong>
            <small>ACTIVE OBJECTIVES</small>
          </HangarPlate>
          <HangarPlate
            class="hg-stat"
            :cuts="[5, 15, 6, 12]"
            :elevation="1"
          >
            <span>COMPLETED</span>
            <strong>{{ pad(todoStats.done) }}</strong>
            <small>OF {{ pad(todoStats.total) }} TOTAL</small>
            <span class="hg-stat__decor hg-stat__decor--dots" aria-hidden="true">
              <i v-for="dot in 15" :key="dot" />
            </span>
            <span class="hg-stat__sig hg-hud-chevrons" aria-hidden="true">
              <i v-for="chevron in 3" :key="chevron" />
            </span>
          </HangarPlate>
          <HangarPlate
            class="hg-stat"
            :cuts="[12, 5, 14, 6]"
            :elevation="1"
          >
            <span>COMPLETION</span>
            <strong>{{ todoStats.completion }}<em>%</em></strong>
            <small>MISSION PROGRESS</small>
            <span class="hg-stat__decor hg-stat__decor--hatch" aria-hidden="true" />
            <span class="hg-stat__sig hg-hud-segments" aria-hidden="true">
              <i v-for="segment in 7" :key="segment" />
            </span>
          </HangarPlate>
          <HangarPlate
            class="hg-stat"
            :cuts="[6, 13, 5, 14]"
            :elevation="1"
          >
            <span>NEXT 7 DAYS</span>
            <strong>{{ pad(focus.next7) }}</strong>
            <small>SCHEDULED</small>
            <span class="hg-stat__decor hg-stat__decor--barcode" aria-hidden="true">
              <i v-for="bar in 18" :key="bar" :style="{ '--w': (bar % 3) + 1 }" />
            </span>
            <span class="hg-stat__sig hg-hud-qr" aria-hidden="true">
              <i
                v-for="cell in 25"
                :key="cell"
                :class="{ 'is-on': [0, 1, 2, 5, 7, 10, 12, 14, 18, 20, 22, 24].includes(cell) }"
              />
            </span>
          </HangarPlate>
        </div>
      </main>

      <aside class="hg-side">
        <HangarPlate
          tag="section"
          class="hg-focus"
          :cuts="[30, 12, 24, 14]"
          :features="[{ side: 'right', type: 'notch', at: 220, width: 140, depth: 6 }]"
          :elevation="2"
          role="link"
          tabindex="0"
          aria-label="Open Today Brief in Kanban"
          @click="openKanban"
          @keydown.enter="openKanban"
          @keydown.space.prevent="openKanban"
        >
          <DashboardTodoBriefWidget variant="hangar" />
        </HangarPlate>

        <HangarPlate
          tag="section"
          class="hg-signal"
          tone="ink"
          :cuts="[14, 30, 12, 24]"
          :features="[{ side: 'top', type: 'trapezoid', at: 150, width: 150, depth: 6 }]"
          :elevation="3"
        >
          <div class="hg-signal__topdots" aria-hidden="true">
            <i v-for="dot in 24" :key="dot" />
          </div>
          <div class="hg-signal__decor" aria-hidden="true">
            <span class="hg-hud-segments hg-hud-segments--signal">
              <i v-for="segment in 8" :key="segment" />
            </span>
            <span class="hg-hatch-block hg-hatch-block--signal" />
          </div>
          <header class="hg-signal__head">
            <span>SIGNAL</span>
            <span>{{ selectedMetric.label }}</span>
          </header>
          <div class="hg-signal__main">
            <div class="hg-signal__bars" aria-hidden="true">
              <i
                v-for="(value, index) in telemetry.signal"
                :key="index"
                :style="{ height: `${value}%` }"
              />
            </div>
            <div class="hg-signal__number">
              <span>CH-{{ selected.index }}</span>
              <strong>{{ pad(selectedLoad) }}<em>%</em></strong>
              <small>{{ selectedStatus }}</small>
            </div>
          </div>
          <div class="hg-signal__output">
            <span v-for="line in selectedOutput" :key="line">{{ line }}</span>
          </div>
        </HangarPlate>
      </aside>
    </div>

    <footer class="hg-footer">
      <span>DITTO / MOBILE OPERATIONS SUITE</span>
      <span class="hg-footer__rule" aria-hidden="true"><i v-for="bar in 14" :key="bar" /></span>
      <span>FRAME 001 / {{ clock.isoDate }} / 35.68N 139.76E</span>
    </footer>
  </section>
</template>

<style scoped>
.hg-dashboard {
  --hg-field: color-mix(in srgb, var(--hg-ink) 5.5%, var(--hg-paper));
  --hg-hair: rgb(var(--hg-ink-rgb) / 8%);
  --hg-hair-strong: rgb(var(--hg-ink-rgb) / 14%);
  --hg-muted: color-mix(in srgb, var(--hg-ink) 56%, var(--hg-paper));
  --hg-faint: color-mix(in srgb, var(--hg-ink) 38%, var(--hg-paper));
  --hg-shadow-1:
    0 1px 2px rgb(var(--hg-shadow-rgb) / 5%),
    0 8px 16px rgb(var(--hg-shadow-rgb) / 6%);
  --hg-shadow-2:
    0 2px 4px rgb(var(--hg-shadow-rgb) / 5%),
    0 18px 36px rgb(var(--hg-shadow-rgb) / 8%),
    0 34px 70px rgb(var(--hg-shadow-rgb) / 4%);
  --hg-shadow-3:
    0 3px 6px rgb(var(--hg-shadow-rgb) / 7%),
    0 28px 56px rgb(var(--hg-shadow-rgb) / 11%),
    0 54px 110px rgb(var(--hg-shadow-rgb) / 5%);
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 0;
  height: 100%;
  min-height: 0;
  padding: 14px 20px 9px;
  overflow: hidden;
  background:
    linear-gradient(90deg, transparent 0 49.88%, rgb(var(--hg-ink-rgb) / 5%) 50%, transparent 50.12%)
      0 0 / 64px 64px,
    linear-gradient(rgb(var(--hg-ink-rgb) / 5%) 1px, transparent 1px) 0 0 / 64px 64px,
    var(--hg-field);
  color: var(--hg-ink);
}

/* Background layer --------------------------------------------------------- */

.hg-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.hg-mass,
.hg-flat,
.hg-stripes {
  position: absolute;
  pointer-events: none;
}

.hg-mass {
  border-radius: 6px;
  background: var(--hg-gray-85);
}

.hg-mass--left {
  top: 92px;
  bottom: 26px;
  left: -18px;
  width: 302px;
}

.hg-mass--right {
  top: 86px;
  right: -20px;
  bottom: 24px;
  width: 372px;
}

.hg-mass--base {
  right: 0;
  bottom: 0;
  left: 0;
  height: 82px;
  border-radius: 0;
}

.hg-flat {
  border: 1px solid var(--hg-hair-strong);
  border-radius: 6px;
  box-shadow: none;
}

.hg-flat--left {
  top: 94px;
  left: 8px;
  width: 190px;
  height: 66px;
  background: var(--hg-paper);
}

.hg-flat--right {
  top: 92px;
  right: 18px;
  width: 242px;
  height: 48px;
  background: var(--hg-gray-85);
}

.hg-stripes {
  border-radius: 6px;
}

.hg-stripes--bl {
  top: 296px;
  bottom: auto;
  left: -8px;
  width: 36px;
  height: 218px;
  border-radius: 0 6px 6px 0;
  background-color: var(--hg-gray-85);
  background-image: repeating-linear-gradient(
    45deg,
    transparent 0 11px,
    var(--hg-ink) 11px 22px
  );
}

.hg-stripes--top {
  top: 76px;
  right: 272px;
  width: 140px;
  height: 34px;
  background-color: var(--hg-gray-85);
  background-image: repeating-linear-gradient(
    45deg,
    transparent 0 10px,
    var(--hg-ink) 10px 21px
  );
}

.hg-watermark {
  position: absolute;
  right: 4%;
  bottom: 1.5%;
  color: rgb(var(--hg-ink-rgb) / 3.5%);
  font-family: var(--font-display);
  font-size: clamp(150px, 20vw, 300px);
  font-weight: 700;
  letter-spacing: -0.08em;
  line-height: 0.68;
  user-select: none;
}

.hg-hatch {
  position: absolute;
  background: repeating-linear-gradient(
    45deg,
    transparent 0 9px,
    rgb(var(--hg-ink-rgb) / 7%) 9px 10px
  );
}

.hg-hatch--a {
  bottom: 8%;
  left: 16%;
  width: 210px;
  height: 88px;
  transform: rotate(-7deg);
  clip-path: polygon(0 0, 100% 12%, 92% 100%, 6% 88%);
  opacity: 0.55;
}

.hg-hatch--b {
  top: 15%;
  right: 6%;
  width: 145px;
  height: 64px;
  transform: rotate(9deg);
  clip-path: polygon(4% 0, 100% 8%, 96% 100%, 0 90%);
  opacity: 0.34;
}

.hg-guide {
  position: absolute;
  height: 1px;
  background: rgb(var(--hg-ink-rgb) / 16%);
}

.hg-guide::before,
.hg-guide::after {
  position: absolute;
  top: -3px;
  width: 7px;
  height: 7px;
  border: 1px solid rgb(var(--hg-ink-rgb) / 30%);
  border-radius: 50%;
  background: var(--hg-field);
  content: '';
}

.hg-guide::before {
  left: -3px;
}

.hg-guide::after {
  right: -3px;
}

.hg-guide--a {
  top: 72px;
  left: 38%;
  width: 160px;
}

.hg-guide--b {
  right: 22%;
  bottom: 82px;
  width: 120px;
}

.hg-cross {
  position: absolute;
  width: 26px;
  height: 26px;
  opacity: 0.35;
}

.hg-cross::before,
.hg-cross::after {
  position: absolute;
  background: var(--hg-ink);
  content: '';
}

.hg-cross::before {
  top: 12px;
  left: 0;
  width: 100%;
  height: 1px;
}

.hg-cross::after {
  top: 0;
  left: 12px;
  width: 1px;
  height: 100%;
}

.hg-cross--a {
  top: 38px;
  right: 36px;
}

.hg-cross--b {
  bottom: 48px;
  left: 30px;
  width: 18px;
  height: 18px;
}

.hg-cross--b::before {
  top: 8px;
}

.hg-cross--b::after {
  left: 8px;
}

/* Header ------------------------------------------------------------------ */

.hg-header {
  position: relative;
  z-index: 3;
  display: flex;
  gap: 20px;
  align-items: flex-end;
  justify-content: space-between;
  min-height: 38px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--hg-hair);
}

.hg-brand {
  display: flex;
  gap: 9px;
  align-items: baseline;
  min-width: 0;
}

.hg-brand__mark {
  display: flex;
  gap: 2px;
  align-items: flex-end;
  margin-right: 2px;
}

.hg-brand__mark i {
  display: block;
  width: 4px;
  background: var(--hg-ink);
}

.hg-brand__mark i:nth-child(1) {
  height: 7px;
  opacity: 0.35;
}

.hg-brand__mark i:nth-child(2) {
  height: 12px;
  opacity: 0.62;
}

.hg-brand__mark i:nth-child(3) {
  height: 17px;
}

.hg-brand__word {
  font-family: var(--font-display);
  font-size: 23px;
  font-weight: 700;
  letter-spacing: 0.14em;
  line-height: 0.8;
}

.hg-brand__slash {
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 12px;
}

.hg-brand__page {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.18em;
}

.hg-brand__unit {
  padding-left: 12px;
  border-left: 1px solid var(--hg-hair);
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.hg-header__meta {
  display: flex;
  flex: 0 0 auto;
  gap: 14px;
  align-items: center;
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.hg-live {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 4px 8px;
  border: 1px solid var(--hg-hair);
  border-radius: 999px;
  background: rgb(var(--hg-plate-rgb) / 55%);
}

.hg-live i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--hg-ink);
  box-shadow: 0 0 0 2px rgb(var(--hg-ink-rgb) / 10%);
}

.hg-header__dim {
  color: var(--hg-faint);
}

.hg-header__time {
  color: var(--hg-ink);
  font-size: 13px;
  font-weight: 500;
}

.hg-header__date {
  color: var(--hg-muted);
}

/* Layout and surfaces ------------------------------------------------------ */

.hg-layout {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 212px minmax(0, 1fr) 302px;
  gap: 18px;
  min-height: 0;
  padding-top: 18px;
}

.hg-center {
  display: grid;
  grid-template-rows: minmax(0, 1fr) 78px;
  gap: 14px;
  min-width: 0;
  min-height: 0;
}

/* Module bay rail ---------------------------------------------------------- */

.hg-rail {
  display: flex;
  flex-direction: column;
  margin-top: 8px;
  padding: 0 14px;
}

.hg-rail__cap {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 14px 0 0;
  padding: 16px 15px 14px;
  color: var(--hg-paper);
}

.hg-rail__eyebrow,
.hg-rail__mode {
  font-family: var(--font-mono);
  letter-spacing: 0.13em;
}

.hg-rail__eyebrow {
  color: rgb(var(--hg-plate-rgb) / 48%);
  font-size: 7px;
}

.hg-rail__cap strong {
  color: var(--hg-paper);
  font-family: var(--font-display);
  font-size: 36px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1;
}

.hg-rail__sub {
  color: rgb(var(--hg-plate-rgb) / 84%);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.hg-rail__mode {
  margin-top: 4px;
  color: rgb(var(--hg-plate-rgb) / 52%);
  font-size: 7px;
}

.hg-menu {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-height: 0;
  padding: 16px 0 0;
  overflow: hidden;
}

.hg-menu__item {
  display: grid;
  grid-template-columns: 23px minmax(0, 1fr) auto 8px;
  gap: 8px;
  align-items: center;
  min-height: 44px;
  padding: 6px 9px;
  border-radius: 6px;
  color: var(--hg-muted);
  text-align: left;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out),
    box-shadow 160ms var(--ease-out);
}

.hg-menu__item:hover {
  background: var(--hg-soft);
  color: var(--hg-ink);
}

.hg-menu__item.is-active {
  background: var(--hg-ink);
  color: var(--hg-paper);
  box-shadow: var(--hg-shadow-1);
}

.hg-menu__index {
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.hg-menu__item.is-active .hg-menu__index {
  color: rgb(var(--hg-plate-rgb) / 52%);
}

.hg-menu__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.hg-menu__copy strong {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.03em;
  line-height: 1.15;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hg-menu__copy small {
  overflow: hidden;
  color: var(--hg-faint);
  font-size: 8px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hg-menu__item.is-active .hg-menu__copy small {
  color: rgb(var(--hg-plate-rgb) / 45%);
}

.hg-menu__state {
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.hg-menu__item.is-active .hg-menu__state {
  color: rgb(var(--hg-plate-rgb) / 62%);
}

.hg-menu__node {
  width: 6px;
  height: 6px;
  border: 1px solid var(--hg-hair-strong);
  border-radius: 50%;
  background: transparent;
}

.hg-menu__item.is-active .hg-menu__node {
  border-color: var(--hg-paper);
  background: var(--hg-paper);
}

.hg-rail__hatch {
  height: 80px;
  margin: 4px 4px 8px;
  border-radius: 4px;
  background-color: var(--hg-band);
  background-image: repeating-linear-gradient(
    45deg,
    transparent 0 11px,
    var(--hg-band-stripe) 11px 22px
  );
  opacity: 1;
}

.hg-hud-chevrons {
  display: flex;
  gap: 4px;
  align-items: center;
}

.hg-hud-chevrons i {
  width: 6px;
  height: 6px;
  border-top: 1px solid var(--hg-ink);
  border-right: 1px solid var(--hg-ink);
  opacity: 0.42;
  transform: rotate(45deg);
}

.hg-hud-segments {
  display: flex;
  gap: 3px;
  align-items: flex-end;
  height: 12px;
}

.hg-hud-segments i {
  width: 1px;
  height: 6px;
  background: var(--hg-ink);
  opacity: 0.45;
}

.hg-hud-segments i:nth-child(2n) {
  height: 10px;
  opacity: 0.6;
}

.hg-hud-qr {
  display: grid;
  grid-template-columns: repeat(5, 3px);
  gap: 1px;
  opacity: 0.5;
}

.hg-hud-qr i {
  width: 3px;
  height: 3px;
  background: transparent;
}

.hg-hud-qr i.is-on {
  background: var(--hg-ink);
}

.hg-rail__foot {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 2px 16px;
  border-top: 1px solid var(--hg-hair);
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.1em;
}

.hg-barcode {
  display: flex;
  gap: 2px;
  align-items: flex-end;
  height: 18px;
  margin-bottom: 3px;
}

.hg-barcode i {
  width: var(--w);
  height: 100%;
  background: var(--hg-ink);
  opacity: 0.7;
}

.hg-rail__serial {
  color: var(--hg-muted);
}

/* Spec stage --------------------------------------------------------------- */

.hg-stage {
  display: flex;
  flex-direction: column;
}

.hg-specbar {
  position: absolute;
  top: -15px;
  left: 28px;
  z-index: 5;
  display: flex;
  gap: 18px;
  align-items: center;
  min-height: 37px;
  padding: 0 16px;
  color: var(--hg-paper);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.hg-specbar__tag {
  color: var(--hg-paper);
}

.hg-specbar__meta {
  color: rgb(var(--hg-plate-rgb) / 52%);
}

.hg-specbar__code {
  padding: 2px 5px;
  border: 1px solid rgb(var(--hg-plate-rgb) / 22%);
  border-radius: 999px;
  color: rgb(var(--hg-plate-rgb) / 76%);
}

.hg-stage__chip {
  position: absolute;
  top: -9px;
  right: 26px;
  z-index: 5;
  padding: 5px 10px;
  border: 1px solid var(--hg-hair);
  border-radius: 999px;
  background: var(--hg-paper);
  box-shadow: var(--hg-shadow-1);
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.hg-stage__topline {
  position: absolute;
  top: 42px;
  right: 30px;
  left: 30px;
  z-index: 1;
  height: 50px;
  pointer-events: none;
}

.hg-stage__toprule {
  position: absolute;
  top: 24px;
  right: 176px;
  left: 0;
  height: 1px;
  background: rgb(var(--hg-ink-rgb) / 26%);
}

.hg-stage__topnode {
  position: absolute;
  top: 20px;
  width: 7px;
  height: 7px;
  border: 1px solid rgb(var(--hg-ink-rgb) / 30%);
  border-radius: 50%;
  background: var(--hg-paper);
}

.hg-stage__topnode--a {
  left: 0;
}

.hg-stage__topnode--b {
  right: 176px;
}

.hg-stage__topticks {
  position: absolute;
  top: 16px;
  left: 220px;
  display: flex;
  gap: 7px;
  align-items: flex-start;
  height: 18px;
}

.hg-stage__topticks i {
  width: 1px;
  height: 8px;
  background: rgb(var(--hg-ink-rgb) / 30%);
  opacity: 0.85;
}

.hg-stage__topticks i:nth-child(3n) {
  height: 13px;
  opacity: 0.96;
}

.hg-stage__topdots {
  position: absolute;
  top: 0;
  right: 112px;
  display: grid;
  grid-template-columns: repeat(6, 2px);
  gap: 7px;
  opacity: 0.4;
}

.hg-stage__topdots i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: var(--hg-ink);
}

.hg-stage__toplabel {
  position: absolute;
  top: 34px;
  left: 0;
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.14em;
}

.hg-stage__chevrons {
  position: absolute;
  top: 2px;
  left: 30px;
}

.hg-stage__qr {
  position: absolute;
  top: 0;
  left: 320px;
}

.hg-stage__segments {
  position: absolute;
  top: 12px;
  left: 360px;
}

.hg-barcode-mini--top {
  position: absolute;
  top: 9px;
  right: 0;
}

.hg-stage__canvas {
  position: relative;
  z-index: 1;
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 0.92fr);
  gap: 4px;
  min-height: 0;
  padding: 45px 30px 58px;
}

.hg-stage__content {
  display: contents;
}

.hg-stage__copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.hg-stage__eyebrow {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 10px;
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.14em;
}

.hg-stage__eyebrow span:first-child {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.hg-stage__eyebrow span:first-child::before {
  width: 5px;
  height: 5px;
  background: var(--hg-ink);
  content: '';
}

.hg-stage__status {
  padding-left: 10px;
  border-left: 1px solid var(--hg-hair);
  color: var(--hg-faint);
}

.hg-stage__title {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  align-items: baseline;
  margin: 0;
  font-family: var(--font-display);
  line-height: 0.8;
}

.hg-stage__number {
  color: transparent;
  font-size: clamp(76px, 8.6vw, 122px);
  font-weight: 700;
  letter-spacing: -0.09em;
  -webkit-text-stroke: 1px rgb(var(--hg-ink-rgb) / 30%);
}

.hg-stage__name {
  color: var(--hg-ink);
  font-size: clamp(44px, 5.3vw, 76px);
  font-weight: 700;
  letter-spacing: -0.04em;
  text-transform: uppercase;
}

.hg-stage__title em {
  flex-basis: 100%;
  color: var(--hg-muted);
  font-family: var(--font-body);
  font-size: 10px;
  font-style: normal;
  letter-spacing: 0.16em;
}

.hg-stage__desc {
  max-width: 370px;
  margin: 16px 0 0;
  color: var(--hg-muted);
  font-size: 11px;
  line-height: 1.72;
}

.hg-stage__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-top: 16px;
}

.hg-stage__tags > span {
  padding: 4px 9px;
  border: 1px solid var(--hg-hair);
  border-radius: 999px;
  background: rgb(var(--hg-plate-rgb) / 60%);
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  line-height: 1;
}

.hg-stage__metric {
  border-color: transparent !important;
  background: var(--hg-ink) !important;
  color: var(--hg-paper) !important;
}

.hg-stage__metric em {
  font-style: normal;
  opacity: 0.55;
}

.hg-stage__actions {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 22px;
}

.hg-sortie,
.hg-ghost {
  display: flex;
  gap: 9px;
  align-items: center;
  justify-content: center;
  height: 40px;
  padding: 0 16px;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  transition:
    transform 150ms var(--ease-out),
    color 150ms var(--ease-out);
}

.hg-sortie {
  min-width: 146px;
  justify-content: space-between;
  padding: 0 14px 0 16px;
  color: var(--hg-paper);
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.13em;
}

.hg-sortie:hover {
  --hp-fill: var(--hg-ink);
  transform: translateY(-1px);
}

.hg-sortie:active {
  transform: translateY(1px);
}

.hg-ghost {
  color: var(--hg-muted);
}

.hg-ghost:hover {
  --hp-fill: var(--hg-soft);
  color: var(--hg-ink);
}

.hg-stage__meta {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-top: 18px;
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.1em;
}

.hg-stage__meta span {
  display: flex;
  gap: 5px;
  align-items: center;
}

.hg-stage__meta span + span {
  padding-left: 12px;
  border-left: 1px solid var(--hg-hair);
}

.hg-stage__meta i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--hg-ink);
}

.hg-stage__art {
  position: relative;
  min-width: 0;
  min-height: 0;
}

.hg-art {
  --hp-fill: color-mix(in srgb, var(--hg-ink) 3%, var(--hg-paper));
  position: absolute;
  inset: 6px 4px;
  display: grid;
  place-items: center;
}

.hg-art::before {
  position: absolute;
  inset: 0;
  background-image: radial-gradient(rgb(var(--hg-ink-rgb) / 16%) 1px, transparent 1px);
  background-size: 12px 12px;
  mask-image: radial-gradient(circle at 62% 42%, #000 0 24%, transparent 72%);
  opacity: 0.18;
  pointer-events: none;
  content: '';
}

.hg-art :deep(.hangar-schematic) {
  position: relative;
  z-index: 1;
  width: 96%;
  height: 96%;
}

.hg-art__tag {
  position: absolute;
  top: 18px;
  left: 20px;
  z-index: 2;
  padding: 4px 8px;
  border-radius: 999px;
  background: var(--hg-ink);
  color: var(--hg-paper);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.1em;
}

.hg-art__serial {
  position: absolute;
  top: 22px;
  right: 13px;
  z-index: 2;
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.24em;
  writing-mode: vertical-rl;
}

.hg-art__label {
  position: absolute;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-left: 9px;
  border-left: 1px solid var(--hg-hair-strong);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.1em;
  line-height: 1.3;
  pointer-events: none;
}

.hg-art__label span {
  color: var(--hg-faint);
}

.hg-art__label strong {
  font-weight: 400;
}

.hg-art__label--a {
  top: 22%;
  right: -2px;
}

.hg-art__label--b {
  bottom: 18%;
  left: -6px;
}

.hg-connector {
  position: absolute;
  z-index: 2;
  height: 1px;
  background: var(--hg-hair-strong);
  pointer-events: none;
}

.hg-connector::after {
  position: absolute;
  top: -3px;
  right: -2px;
  width: 7px;
  height: 7px;
  border: 1px solid var(--hg-hair-strong);
  border-radius: 50%;
  background: var(--hg-paper);
  content: '';
}

.hg-connector--a {
  top: 28px;
  right: 32%;
  width: 74px;
}

.hg-connector--b {
  bottom: 42px;
  left: 40%;
  width: 58px;
}

.hg-stage__decor {
  position: absolute;
  bottom: 72px;
  left: 30px;
  z-index: 0;
  display: flex;
  gap: 16px;
  align-items: flex-end;
  pointer-events: none;
}

.hg-stage__ruler {
  position: absolute;
  bottom: 0;
  left: -12px;
  width: 6px;
  height: 120px;
  border-left: 1px solid rgb(var(--hg-ink-rgb) / 24%);
  background: repeating-linear-gradient(
    to bottom,
    transparent 0 9px,
    rgb(var(--hg-ink-rgb) / 16%) 9px 10px
  );
  opacity: 0.9;
}

.hg-hatch-block {
  display: block;
  background: repeating-linear-gradient(
    45deg,
    transparent 0 8px,
    rgb(var(--hg-ink-rgb) / 9%) 8px 9px
  );
}

.hg-hatch-block--stage {
  width: 128px;
  height: 34px;
  opacity: 1;
}

.hg-hatch-block--focus {
  width: 132px;
  height: 44px;
  opacity: 0.95;
}

.hg-hatch-block--signal {
  width: 104px;
  height: 58px;
  background: repeating-linear-gradient(
    45deg,
    transparent 0 8px,
    rgb(var(--hg-plate-rgb) / 10%) 8px 9px
  );
  opacity: 0.9;
}

.hg-barcode-mini {
  display: flex;
  gap: 1px;
  align-items: flex-end;
  height: 15px;
}

.hg-barcode-mini i {
  width: var(--w);
  height: 100%;
  background: var(--hg-ink);
  opacity: 0.32;
}

.hg-barcode-mini--stage {
  width: 102px;
}

.hg-barcode-mini--stage i {
  opacity: 0.5;
}

.hg-barcode-mini--focus {
  width: 86px;
}

.hg-barcode-mini--focus i {
  opacity: 0.42;
}

.hg-barcode-mini--top {
  width: 96px;
}

.hg-barcode-mini--top i {
  opacity: 0.46;
}

.hg-stage__foot {
  position: absolute;
  right: 24px;
  bottom: 14px;
  left: 24px;
  z-index: 4;
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  min-height: 42px;
  padding: 0 17px;
  color: rgb(var(--hg-plate-rgb) / 58%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.hg-meter {
  display: flex;
  flex: 1;
  gap: 9px;
  align-items: center;
  max-width: 240px;
}

.hg-meter__track {
  position: relative;
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: rgb(var(--hg-plate-rgb) / 18%);
  overflow: hidden;
}

.hg-meter__track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--hg-paper);
  transition: width 420ms var(--ease-out);
}

.hg-meter strong {
  min-width: 27px;
  color: var(--hg-paper);
  font-weight: 400;
  text-align: right;
}

.hg-stage__warning {
  display: flex;
  gap: 5px;
  align-items: center;
  color: rgb(var(--hg-plate-rgb) / 58%);
  white-space: nowrap;
}

/* Stats chips -------------------------------------------------------------- */

.hg-stats {
  position: relative;
  z-index: 5;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  min-height: 0;
  padding: 0 24px;
}

.hg-stat {
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: 78px;
  padding: 9px 14px 8px;
}

.hg-stat--ink {
  color: var(--hg-paper);
}

.hg-stat__decor {
  position: absolute;
  right: 12px;
  bottom: 9px;
  z-index: 0;
  display: flex;
  align-items: flex-end;
  pointer-events: none;
}

.hg-stat__decor--dots {
  display: grid;
  grid-template-columns: repeat(5, 2px);
  gap: 6px;
  opacity: 0.48;
}

.hg-stat__decor--dots i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: var(--hg-ink);
}

.hg-stat__decor--hatch {
  width: 52px;
  height: 18px;
  background: repeating-linear-gradient(
    45deg,
    transparent 0 7px,
    rgb(var(--hg-ink-rgb) / 10%) 7px 8px
  );
  opacity: 0.95;
}

.hg-stat__sig {
  position: absolute;
  top: 9px;
  right: 12px;
  z-index: 0;
}

.hg-stat__decor--barcode {
  display: flex;
  gap: 1px;
  height: 12px;
}

.hg-stat__decor--barcode i {
  width: var(--w);
  height: 100%;
  background: var(--hg-ink);
  opacity: 0.42;
}

.hg-stat > span:not(.hg-stat__decor):not(.hg-stat__sig),
.hg-stat > strong,
.hg-stat > small {
  position: relative;
  z-index: 1;
}

.hg-stat > span:not(.hg-stat__decor):not(.hg-stat__sig) {
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.1em;
}

.hg-stat--ink > span {
  color: rgb(var(--hg-plate-rgb) / 52%);
}

.hg-stat > strong {
  margin-top: 2px;
  color: var(--hg-ink);
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1;
}

.hg-stat--ink > strong {
  color: var(--hg-paper);
}

.hg-stat > strong em {
  margin-left: 2px;
  font-size: 13px;
  font-style: normal;
}

.hg-stat > small {
  margin-top: 2px;
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.hg-stat--ink > small {
  color: rgb(var(--hg-plate-rgb) / 42%);
}

/* Side panels -------------------------------------------------------------- */

.hg-side {
  display: grid;
  grid-template-rows: minmax(0, 1fr) 178px;
  gap: 16px;
  min-width: 0;
  min-height: 0;
  padding-top: 8px;
}

.hg-focus {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 14px;
  cursor: pointer;
}

.hg-focus:focus-visible {
  outline: 2px solid var(--hg-accent);
  outline-offset: 2px;
}

.hg-focus :deep(.dashboard-brief) {
  padding: 0;
}

.hg-focus__decor {
  position: absolute;
  right: 16px;
  bottom: 58px;
  z-index: 0;
  display: flex;
  gap: 12px;
  align-items: flex-end;
  pointer-events: none;
}

.hg-focus__topdots {
  position: absolute;
  top: 44px;
  right: 16px;
  z-index: 0;
  display: grid;
  grid-template-columns: repeat(6, 2px);
  gap: 7px;
  opacity: 0.4;
  pointer-events: none;
}

.hg-focus__chevrons {
  opacity: 0.5;
}

.hg-focus__topdots i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: var(--hg-ink);
}

.hg-focus .hg-panelbar,
.hg-focus .hg-focus__grid,
.hg-focus .hg-focus__list,
.hg-focus .hg-focus__empty,
.hg-focus .hg-focus__cta {
  position: relative;
  z-index: 1;
}

.hg-panelbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  min-height: 34px;
  padding: 0 12px;
  color: var(--hg-paper);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.11em;
}

.hg-panelbar__meta {
  color: rgb(var(--hg-plate-rgb) / 52%);
}

.hg-focus__grid {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  margin-top: 12px;
  border-radius: 6px;
  background: var(--hg-hair);
  overflow: hidden;
}

.hg-focus__grid div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 11px;
  background: var(--hg-paper);
}

.hg-focus__grid span {
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.hg-focus__grid strong {
  color: var(--hg-ink);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
}

.hg-focus__grid .is-overdue strong {
  color: var(--hg-ink);
}

.hg-focus__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  margin-top: 6px;
  overflow: hidden;
}

.hg-focus__item {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  padding: 9px 1px;
  border-bottom: 1px solid var(--hg-hair);
}

.hg-focus__item:last-child {
  border-bottom: 0;
}

.hg-focus__index {
  flex: 0 0 auto;
  padding-top: 1px;
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 7px;
}

.hg-focus__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.hg-focus__copy strong {
  overflow: hidden;
  color: var(--hg-ink);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hg-focus__copy span {
  overflow: hidden;
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hg-focus__prio {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid var(--hg-hair);
  border-radius: 999px;
  color: var(--hg-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.hg-focus__prio.is-high {
  border-color: transparent;
  background: var(--hg-ink);
  color: var(--hg-paper);
}

.hg-focus__prio.is-low {
  color: var(--hg-faint);
}

.hg-focus__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding: 12px 2px;
  color: var(--hg-faint);
}

.hg-focus__empty span {
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.hg-focus__empty p {
  margin: 0;
  font-size: 9px;
  line-height: 1.5;
}

.hg-focus__cta {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
  height: 37px;
  margin-top: 10px;
  padding: 0 13px;
  color: var(--hg-paper);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
  transition:
    color 150ms var(--ease-out),
    transform 150ms var(--ease-out);
}

.hg-focus__cta:hover {
  --hp-fill: var(--hg-ink);
  transform: translateY(-1px);
}

.hg-signal {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 14px;
  color: var(--hg-paper);
}

.hg-signal__decor {
  position: absolute;
  right: 14px;
  bottom: 12px;
  z-index: 0;
  display: flex;
  gap: 12px;
  align-items: flex-end;
  pointer-events: none;
}

.hg-signal__topdots {
  position: absolute;
  top: 44px;
  left: 16px;
  z-index: 0;
  display: grid;
  grid-template-columns: repeat(6, 2px);
  gap: 7px;
  opacity: 0.32;
  pointer-events: none;
}

.hg-signal__topdots i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: var(--hg-paper);
}

.hg-hud-segments--signal i {
  background: var(--hg-paper);
  opacity: 0.5;
}

.hg-hud-segments--signal i:nth-child(2n) {
  opacity: 0.68;
}

.hg-signal .hg-signal__head,
.hg-signal .hg-signal__main,
.hg-signal .hg-signal__output {
  position: relative;
  z-index: 1;
}

.hg-signal__head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid rgb(var(--hg-plate-rgb) / 16%);
  color: rgb(var(--hg-plate-rgb) / 52%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.11em;
}

.hg-signal__main {
  display: flex;
  flex: 1;
  gap: 12px;
  min-height: 0;
  padding-top: 11px;
}

.hg-signal__bars {
  display: flex;
  flex: 1;
  gap: 3px;
  align-items: flex-end;
  min-height: 0;
}

.hg-signal__bars i {
  flex: 1;
  min-width: 2px;
  border-radius: 1px 1px 0 0;
  background: rgb(var(--hg-plate-rgb) / 22%);
}

.hg-signal__bars i:nth-child(3n) {
  background: rgb(var(--hg-plate-rgb) / 76%);
}

.hg-signal__number {
  display: flex;
  flex: 0 0 78px;
  flex-direction: column;
  gap: 2px;
  justify-content: center;
  padding-left: 10px;
  border-left: 1px solid rgb(var(--hg-plate-rgb) / 16%);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.08em;
}

.hg-signal__number span,
.hg-signal__number small {
  color: rgb(var(--hg-plate-rgb) / 46%);
}

.hg-signal__number strong {
  color: var(--hg-paper);
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
}

.hg-signal__number strong em {
  font-size: 11px;
  font-style: normal;
}

.hg-signal__output {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 1px;
  padding-top: 7px;
  color: rgb(var(--hg-plate-rgb) / 34%);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

/* Footer ------------------------------------------------------------------- */

.hg-footer {
  position: relative;
  z-index: 2;
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
  min-height: 18px;
  padding-top: 5px;
  border-top: 1px solid var(--hg-hair);
  color: var(--hg-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.1em;
}

.hg-footer__rule {
  display: flex;
  flex: 0 1 240px;
  gap: 2px;
  height: 3px;
  overflow: hidden;
  opacity: 0.55;
}

.hg-footer__rule i {
  flex: 1;
  background: var(--hg-ink);
}

.hg-footer__rule i:nth-child(2n) {
  background: transparent;
}

.hg-swap-enter-active,
.hg-swap-leave-active {
  transition:
    opacity 160ms var(--ease-out),
    transform 220ms var(--ease-snap);
}

.hg-swap-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.hg-swap-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 1320px) {
  .hg-layout {
    grid-template-columns: 190px minmax(0, 1fr) 278px;
    gap: 15px;
  }

  .hg-brand__unit,
  .hg-header__dim {
    display: none;
  }

  .hg-stage__canvas {
    padding-right: 24px;
    padding-left: 24px;
  }

  .hg-stage__number {
    font-size: clamp(64px, 7.7vw, 96px);
  }

  .hg-stage__name {
    font-size: clamp(38px, 4.7vw, 58px);
  }

  .hg-stage__desc {
    max-width: 310px;
    font-size: 10px;
  }

  .hg-art__label {
    display: none;
  }
}

@media (max-width: 1180px) {
  .hg-dashboard {
    padding-right: 14px;
    padding-left: 14px;
  }

  .hg-layout {
    grid-template-columns: 174px minmax(0, 1fr) 260px;
    gap: 13px;
    padding-top: 16px;
  }

  .hg-rail {
    padding: 0 11px;
  }

  .hg-rail__cap {
    padding: 13px 12px 12px;
  }

  .hg-rail__cap strong {
    font-size: 30px;
  }

  .hg-menu__copy small,
  .hg-menu__state,
  .hg-specbar__meta {
    display: none;
  }

  .hg-menu__item {
    grid-template-columns: 21px minmax(0, 1fr) 7px;
  }

  .hg-stage__canvas {
    grid-template-columns: minmax(0, 1fr) minmax(190px, 0.82fr);
    padding: 42px 20px 55px;
    gap: 0;
  }

  .hg-stage__actions {
    margin-top: 16px;
  }

  .hg-stage__meta {
    margin-top: 13px;
  }

  .hg-specbar {
    left: 20px;
    gap: 12px;
  }

  .hg-stage__foot {
    right: 18px;
    left: 18px;
    gap: 10px;
  }

  .hg-stage__warning {
    display: none;
  }

  .hg-stats {
    gap: 10px;
    padding: 0 18px;
  }

  .hg-stat {
    padding-right: 11px;
    padding-left: 11px;
  }

  .hg-side {
    grid-template-rows: minmax(0, 1fr) 164px;
    gap: 13px;
  }

  .hg-focus {
    padding: 11px;
  }

  .hg-signal {
    padding: 12px;
  }
}

@media (max-height: 760px) {
  .hg-center {
    grid-template-rows: minmax(0, 1fr) 70px;
    gap: 12px;
  }

  .hg-side {
    grid-template-rows: minmax(0, 1fr) 152px;
    gap: 12px;
  }

  .hg-stat {
    height: 70px;
  }

  .hg-stage__canvas {
    padding-top: 38px;
    padding-bottom: 52px;
  }

  .hg-stage__desc {
    display: -webkit-box;
    margin-top: 11px;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .hg-stage__tags {
    margin-top: 11px;
  }

  .hg-stage__actions {
    margin-top: 14px;
  }

  .hg-stage__meta {
    margin-top: 11px;
  }

  .hg-stage__title em {
    display: none;
  }

  .hg-focus__item {
    padding: 6px 1px;
  }

  .hg-focus__grid div {
    padding: 7px 10px;
  }

  .hg-focus__cta {
    height: 33px;
    margin-top: 7px;
  }

  .hg-stage__foot {
    min-height: 38px;
    bottom: -16px;
  }
}

/* Entry sequence ----------------------------------------------------------- */

.hg-backdrop {
  animation: hg-fade-in 900ms var(--ease-out) both;
}

.hg-header {
  animation: hg-drop-in 620ms var(--ease-snap) 60ms both;
}

.hg-rail {
  animation: hg-slide-left 780ms var(--ease-snap) 90ms both;
}

.hg-stage {
  animation: hg-stage-in 820ms var(--ease-snap) 150ms both;
}

.hg-specbar {
  animation: hg-drop-in 560ms var(--ease-snap) 320ms both;
}

.hg-stage__canvas {
  animation: hg-fade-up 620ms var(--ease-out) 380ms both;
}

.hg-stage__foot {
  animation: hg-fade-up 520ms var(--ease-snap) 480ms both;
}

.hg-stat {
  animation: hg-stat-in 560ms var(--ease-snap) both;
}

.hg-stat:nth-child(1) {
  animation-delay: 430ms;
}

.hg-stat:nth-child(2) {
  animation-delay: 490ms;
}

.hg-stat:nth-child(3) {
  animation-delay: 550ms;
}

.hg-stat:nth-child(4) {
  animation-delay: 610ms;
}

.hg-focus {
  animation: hg-slide-right 760ms var(--ease-snap) 260ms both;
}

.hg-signal {
  animation: hg-slide-right 760ms var(--ease-snap) 380ms both;
}

.hg-footer {
  animation: hg-fade-in 600ms var(--ease-out) 520ms both;
}

.hg-menu__item {
  animation: hg-row-in 520ms var(--ease-snap) both;
  animation-delay: calc(230ms + var(--i) * 40ms);
}

@keyframes hg-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes hg-drop-in {
  from {
    opacity: 0;
    transform: translateY(-12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes hg-slide-left {
  from {
    opacity: 0;
    transform: translateX(-26px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes hg-stage-in {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.987);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes hg-fade-up {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes hg-stat-in {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes hg-slide-right {
  from {
    opacity: 0;
    transform: translateX(26px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes hg-row-in {
  from {
    opacity: 0;
    transform: translateX(-10px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hg-backdrop,
  .hg-header,
  .hg-rail,
  .hg-stage,
  .hg-specbar,
  .hg-stage__canvas,
  .hg-stage__foot,
  .hg-stat,
  .hg-focus,
  .hg-signal,
  .hg-footer,
  .hg-menu__item {
    animation: none !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hg-swap-enter-active,
  .hg-swap-leave-active {
    transition: none;
  }
}
</style>
