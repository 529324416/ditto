<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowUpRight } from '@lucide/vue'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, findModule, modulePath } from '@renderer/data/modules'
import { telemetryFor } from '@renderer/data/telemetry'

const router = useRouter()
const { clock } = useClock()
const selectedId = ref(MODULES[0].id)

const nodePositions: Record<string, { x: number; y: number }> = {
  tasks: { x: 21, y: 34 },
  reminders: { x: 44, y: 18 },
  notes: { x: 67, y: 31 },
  focus: { x: 75, y: 63 },
  files: { x: 48, y: 76 },
  system: { x: 21, y: 68 }
}

const hub = { x: 48, y: 47 }

const sectors = [
  { label: 'SEC.A / 01', x: 8, y: 11, width: 22, height: 13 },
  { label: 'SEC.B / 02', x: 63, y: 11, width: 24, height: 12 },
  { label: 'SEC.C / 03', x: 8, y: 79, width: 27, height: 11 },
  { label: 'SEC.D / 04', x: 70, y: 79, width: 19, height: 11 }
]

const selected = computed(() => findModule(selectedId.value) ?? MODULES[0])
const telemetry = computed(() => telemetryFor(selectedId.value))
const position = computed(() => nodePositions[selectedId.value] ?? hub)

const links = computed(() =>
  MODULES.map((module) => ({
    id: module.id,
    from: nodePositions[module.id] ?? hub,
    active: module.id === selectedId.value
  }))
)

const tracePoints = computed(() => {
  const values = telemetry.value.signal
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100
      const y = 27 - value * 0.22
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
})

const readouts = computed(() => [
  { label: 'CHANNEL', value: telemetry.value.channel },
  { label: 'LOAD', value: `${telemetry.value.load}%` },
  { label: 'PRIORITY', value: telemetry.value.priority },
  { label: 'STATE', value: telemetry.value.status }
])

function selectModule(id: string): void {
  selectedId.value = id
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}
</script>

<template>
  <section class="blackline-dashboard">
    <header class="bl-top">
      <div class="bl-top__brand">
        <span class="bl-live"><i /> VECTOR FIELD</span>
        <span class="bl-top__rule" />
        <span class="bl-top__meta">BLACKLINE / GEN.02</span>
        <span class="bl-top__meta">NODE {{ String(MODULES.length).padStart(2, '0') }}</span>
      </div>
      <div class="bl-top__right">
        <span class="bl-alert"><i /> EXCEPTION 02</span>
        <span>{{ clock.weekday }} / {{ clock.date }}</span>
        <span class="bl-clock">{{ clock.time }}</span>
      </div>
    </header>

    <div class="bl-body">
      <div class="bl-stage">
        <div class="bl-stage__labels" aria-hidden="true">
          <span class="bl-coord bl-coord--n">N / 00</span>
          <span class="bl-coord bl-coord--e">E / 04</span>
          <span class="bl-coord bl-coord--s">S / 06</span>
          <span class="bl-coord bl-coord--w">W / 02</span>
          <span class="bl-trace">TRACE / {{ telemetry.channel }} / LIVE</span>
          <span class="bl-scale">SCALE 1:48 / UNIT LOCAL</span>
        </div>

        <span class="bl-ghost-index" aria-hidden="true">{{ selected.index }}</span>

        <span
          v-for="sector in sectors"
          :key="sector.label"
          class="bl-sector"
          :style="{
            left: `${sector.x}%`,
            top: `${sector.y}%`,
            width: `${sector.width}%`,
            height: `${sector.height}%`
          }"
          aria-hidden="true"
        >
          {{ sector.label }}
        </span>

        <svg class="bl-wires" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line
            v-for="link in links"
            :key="link.id"
            :x1="link.from.x"
            :y1="link.from.y"
            :x2="hub.x"
            :y2="hub.y"
            :class="{ 'is-active': link.active }"
          />
          <line x1="21" y1="34" x2="21" y2="68" />
          <line x1="44" y1="18" x2="67" y2="31" />
          <line x1="48" y1="76" x2="75" y2="63" />
          <line x1="21" y1="68" x2="48" y2="76" />
          <path d="M 8 84 A 40 40 0 0 1 48 12" />
          <path d="M 76 22 A 34 34 0 0 1 92 66" />
        </svg>

        <span class="bl-hub" :style="{ left: `${hub.x}%`, top: `${hub.y}%` }" aria-hidden="true">
          <i /><i /><span>HUB / 00</span>
        </span>

        <button
          v-for="module in MODULES"
          :key="module.id"
          type="button"
          class="bl-node"
          :class="{ 'is-selected': selectedId === module.id }"
          :style="{
            left: `${nodePositions[module.id].x}%`,
            top: `${nodePositions[module.id].y}%`
          }"
          :aria-pressed="selectedId === module.id"
          :title="`${module.name} — double-click to open`"
          @click="selectModule(module.id)"
          @dblclick="openModule(module.id)"
        >
          <span class="bl-node__cross" aria-hidden="true"><i /><i /></span>
          <span class="bl-node__id">{{ module.index }}</span>
          <span class="bl-node__name">{{ module.name }}</span>
          <span class="bl-node__state">{{ telemetryFor(module.id).status }}</span>
          <span class="bl-node__line" />
        </button>

        <div class="bl-field-note" :style="{ left: `${position.x}%`, top: `calc(${position.y}% + 36px)` }">
          {{ telemetry.output[0] }}
        </div>

        <div class="bl-stage-strip">
          <span class="bl-stage-strip__live"><i /> ACTIVE VECTOR</span>
          <span><em>CHANNEL</em><strong>{{ telemetry.channel }}</strong></span>
          <span><em>PEAK</em><strong>{{ Math.max(...telemetry.signal) }}%</strong></span>
          <span><em>NOISE</em><strong>02%</strong></span>
          <span><em>NODE</em><strong>{{ selected.id.toUpperCase() }}</strong></span>
        </div>

        <div class="bl-readout" aria-hidden="true">
          <span>COORDINATE LOCK</span>
          <strong>{{ String(position.x).padStart(2, '0') }}.{{ String(position.y).padStart(2, '0') }}</strong>
          <span>GAIN / 1.28</span>
        </div>
      </div>

      <aside class="bl-detail">
        <div class="bl-detail__cut" />
        <div class="bl-detail__head">
          <span>NODE / {{ selected.index }} / SELECTED</span>
          <span class="bl-detail__status"><i /> {{ telemetry.status }}</span>
        </div>

        <div class="bl-detail__code">{{ selected.id.toUpperCase() }}-{{ selected.index }}</div>
        <h2>{{ selected.name }}<em>{{ selected.nameZh }}</em></h2>
        <p>{{ selected.description }}</p>

        <div class="bl-spark">
          <div class="bl-spark__head">
            <span>TRACE WINDOW / 12S</span>
            <span>PEAK {{ Math.max(...telemetry.signal) }}%</span>
          </div>
          <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
            <polyline :points="tracePoints" />
          </svg>
        </div>

        <dl class="bl-detail__readouts">
          <div v-for="readout in readouts" :key="readout.label">
            <dt>{{ readout.label }}</dt>
            <dd>{{ readout.value }}</dd>
          </div>
        </dl>

        <div class="bl-detail__note">
          <span>OUTPUT</span>
          <p>{{ telemetry.output.join(' / ') }}</p>
        </div>

        <button type="button" class="bl-enter" @click="openModule(selected.id)">
          <span>ENTER NODE</span>
          <ArrowUpRight :size="14" :stroke-width="1.4" />
        </button>

        <div class="bl-detail__foot">
          <span>LOCAL / NO EXTERNAL CHANNEL</span>
          <span>CTRL K</span>
        </div>
      </aside>
    </div>

    <footer class="bl-manifest">
      <span class="bl-manifest__label">MANIFEST / 06</span>
      <div class="bl-manifest__items">
        <button
          v-for="module in MODULES"
          :key="module.id"
          type="button"
          class="bl-manifest__item"
          :class="{ 'is-selected': selectedId === module.id }"
          @click="selectModule(module.id)"
        >
          <span>{{ module.index }}</span>
          <strong>{{ module.name }}</strong>
          <em>{{ telemetryFor(module.id).load }}%</em>
        </button>
      </div>
      <span class="bl-manifest__hint">CLICK TO SELECT / DOUBLE-CLICK TO ENTER</span>
    </footer>
  </section>
</template>

<style scoped>
.blackline-dashboard {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 10px 14px 0;
  overflow: hidden;
  color: var(--text);
}

.bl-top {
  display: flex;
  flex: 0 0 30px;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.bl-top__brand,
.bl-top__right {
  display: flex;
  gap: 13px;
  align-items: center;
  min-width: 0;
}

.bl-live {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
  letter-spacing: 0.1em;
}

.bl-live i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
}

.bl-top__rule {
  width: 52px;
  height: 1px;
  background: var(--line);
}

.bl-top__meta {
  color: var(--text-faint);
}

.bl-alert {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--danger);
}

.bl-alert i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}

.bl-clock {
  color: var(--accent);
}

.bl-body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 314px;
  gap: 9px;
  min-height: 0;
  padding: 9px 0;
}

.bl-stage {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  background:
    linear-gradient(90deg, transparent 0 39px, color-mix(in srgb, var(--text) 3%, transparent) 40px),
    linear-gradient(0deg, transparent 0 39px, color-mix(in srgb, var(--text) 3%, transparent) 40px),
    color-mix(in srgb, var(--surface-sunken) 64%, transparent);
  background-size: 40px 40px;
}

.bl-stage::before {
  position: absolute;
  inset: 12px;
  border: 1px solid color-mix(in srgb, var(--line) 46%, transparent);
  content: '';
  pointer-events: none;
}

.bl-stage::after {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 1px;
  background: linear-gradient(90deg, var(--accent), transparent 38%);
  content: '';
  opacity: 0.72;
  pointer-events: none;
}

.bl-stage__labels {
  position: absolute;
  inset: 0;
  z-index: 2;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
  pointer-events: none;
}

.bl-coord {
  position: absolute;
}

.bl-coord--n {
  top: 17px;
  left: 50%;
}

.bl-coord--e {
  top: 50%;
  right: 17px;
}

.bl-coord--s {
  bottom: 17px;
  left: 50%;
}

.bl-coord--w {
  top: 50%;
  left: 17px;
}

.bl-trace {
  top: 17px;
  left: 22px;
  color: var(--accent);
}

.bl-scale {
  right: 22px;
  bottom: 17px;
}

.bl-ghost-index {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 0;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(170px, 23vw, 320px);
  font-weight: 500;
  letter-spacing: -0.06em;
  line-height: 0.7;
  opacity: 0.18;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 42%, transparent);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.bl-sector {
  position: absolute;
  z-index: 1;
  padding: 5px 6px;
  border: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
  color: color-mix(in srgb, var(--text) 25%, transparent);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.08em;
  pointer-events: none;
}

.bl-sector::before,
.bl-sector::after {
  position: absolute;
  width: 5px;
  height: 5px;
  border-color: color-mix(in srgb, var(--accent) 38%, transparent);
  border-style: solid;
  content: '';
}

.bl-sector::before {
  top: -1px;
  left: -1px;
  border-width: 1px 0 0 1px;
}

.bl-sector::after {
  right: -1px;
  bottom: -1px;
  border-width: 0 1px 1px 0;
}

.bl-wires {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.bl-wires line {
  stroke: color-mix(in srgb, var(--text) 14%, transparent);
  stroke-width: 0.7;
  stroke-dasharray: 2 3;
  vector-effect: non-scaling-stroke;
}

.bl-wires line.is-active {
  stroke: var(--selection);
  stroke-width: 1.1;
  stroke-dasharray: none;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--selection) 45%, transparent));
}

.bl-wires path {
  fill: none;
  stroke: color-mix(in srgb, var(--text) 8%, transparent);
  stroke-width: 0.7;
  vector-effect: non-scaling-stroke;
}

.bl-hub {
  position: absolute;
  z-index: 2;
  width: 46px;
  height: 46px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.bl-hub::before,
.bl-hub::after {
  position: absolute;
  inset: 0;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
  border-radius: 50%;
  content: '';
}

.bl-hub::after {
  inset: 8px;
  border-style: dashed;
}

.bl-hub i {
  position: absolute;
  top: 50%;
  left: 50%;
  background: color-mix(in srgb, var(--accent) 38%, transparent);
  transform: translate(-50%, -50%);
}

.bl-hub i:first-child {
  width: 1px;
  height: 62px;
}

.bl-hub i:nth-child(2) {
  width: 62px;
  height: 1px;
}

.bl-hub span {
  position: absolute;
  top: 62px;
  left: 50%;
  white-space: nowrap;
  transform: translateX(-50%);
}

.bl-node {
  position: absolute;
  z-index: 4;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 84px;
  padding: 4px 5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  text-align: left;
  transform: translate(-50%, -50%);
  transition: color 140ms var(--ease-out);
}

.bl-node:hover,
.bl-node.is-selected {
  color: var(--text);
}

.bl-node.is-selected {
  color: var(--selection);
}

.bl-node__cross {
  position: relative;
  display: block;
  width: 13px;
  height: 13px;
  margin-bottom: 3px;
}

.bl-node__cross::before,
.bl-node__cross::after {
  position: absolute;
  top: 50%;
  left: 50%;
  background: currentColor;
  content: '';
  transform: translate(-50%, -50%);
}

.bl-node__cross::before {
  width: 13px;
  height: 1px;
}

.bl-node__cross::after {
  width: 1px;
  height: 13px;
}

.bl-node__cross i {
  position: absolute;
  inset: 4px;
  border: 1px solid currentColor;
  border-radius: 50%;
  opacity: 0.6;
}

.bl-node.is-selected .bl-node__cross i {
  background: color-mix(in srgb, var(--selection) 22%, transparent);
  box-shadow: 0 0 15px color-mix(in srgb, var(--selection) 34%, transparent);
  opacity: 1;
}

.bl-node__id {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.bl-node__name {
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.01em;
  line-height: 1;
  white-space: nowrap;
}

.bl-node__state {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.07em;
}

.bl-node.is-selected .bl-node__id,
.bl-node.is-selected .bl-node__state {
  color: var(--selection);
}

.bl-node__line {
  display: block;
  width: 30px;
  height: 1px;
  margin-top: 3px;
  background: currentColor;
  opacity: 0.45;
}

.bl-stage-strip {
  position: absolute;
  bottom: 22px;
  left: 22px;
  z-index: 3;
  display: flex;
  gap: 17px;
  align-items: center;
  padding: 8px 11px;
  border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent);
  background: color-mix(in srgb, var(--accent) 4%, transparent);
  backdrop-filter: blur(8px);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.bl-stage-strip__live {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--accent);
  letter-spacing: 0.07em;
}

.bl-stage-strip__live i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 7px var(--accent);
}

.bl-stage-strip > span:not(.bl-stage-strip__live) {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bl-stage-strip em {
  color: var(--text-faint);
  font-size: 5px;
  font-style: normal;
}

.bl-stage-strip strong {
  color: var(--text-soft);
  font-size: 7px;
  font-weight: 400;
}

.bl-field-note {
  position: absolute;
  z-index: 3;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
  transform: translateX(-50%);
  white-space: nowrap;
  pointer-events: none;
}

.bl-readout {
  position: absolute;
  right: 22px;
  bottom: 22px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
  padding: 7px 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent);
  background: color-mix(in srgb, var(--accent) 5%, transparent);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.bl-readout strong {
  color: var(--text-soft);
  font-size: 10px;
  font-weight: 400;
}

.bl-detail {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 16px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--text) 15%, transparent);
  background:
    linear-gradient(150deg, color-mix(in srgb, var(--accent) 5%, transparent), transparent 48%),
    color-mix(in srgb, var(--surface) 54%, transparent);
  clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%);
  backdrop-filter: blur(10px);
}

.bl-detail::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 1px;
  background: linear-gradient(90deg, var(--selection), transparent);
  content: '';
  opacity: 0.9;
}

.bl-detail__cut {
  position: absolute;
  top: 0;
  right: 0;
  width: 14px;
  height: 14px;
  border-left: 1px solid color-mix(in srgb, var(--selection) 55%, transparent);
  transform: rotate(-45deg) translate(-4px, -6px);
}

.bl-detail__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.07em;
}

.bl-detail__status {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--selection);
}

.bl-detail__status i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
}

.bl-detail__code {
  padding-top: 38px;
  color: var(--selection);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.13em;
}

.bl-detail h2 {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 8px 0 8px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(32px, 3vw, 43px);
  font-weight: 500;
  letter-spacing: -0.025em;
  line-height: 0.9;
}

.bl-detail h2 em {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.05em;
}

.bl-detail p {
  margin: 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.65;
}

.bl-spark {
  margin-top: 17px;
  padding: 9px 0 7px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.bl-spark__head {
  display: flex;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.bl-spark__head span:last-child {
  color: var(--text-muted);
}

.bl-spark svg {
  display: block;
  width: 100%;
  height: 40px;
  margin-top: 7px;
  overflow: visible;
}

.bl-spark polyline {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent) 40%, transparent));
}

.bl-detail__readouts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  margin: 14px 0 0;
}

.bl-detail__readouts div {
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
}

.bl-detail__readouts div:nth-child(odd) {
  padding-right: 10px;
}

.bl-detail__readouts div:nth-child(even) {
  padding-left: 10px;
  border-left: 1px solid var(--line-soft);
}

.bl-detail__readouts dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.bl-detail__readouts dd {
  margin: 3px 0 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.02em;
}

.bl-detail__note {
  margin-top: 14px;
}

.bl-detail__note span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.bl-detail__note p {
  margin-top: 4px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  line-height: 1.6;
}

.bl-enter {
  display: flex;
  gap: 9px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin-top: auto;
  padding: 10px 11px;
  border: 1px solid var(--selection);
  color: var(--selection);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
  text-align: left;
  transition:
    background-color 150ms var(--ease-out),
    color 150ms var(--ease-out);
}

.bl-enter:hover {
  background: var(--selection);
  color: var(--warm-ink);
}

.bl-detail__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.bl-manifest {
  display: flex;
  flex: 0 0 46px;
  gap: 14px;
  align-items: center;
  border-top: 1px solid var(--line);
  min-width: 0;
}

.bl-manifest__label {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.bl-manifest__items {
  display: flex;
  flex: 1;
  gap: 0;
  min-width: 0;
  overflow-x: auto;
}

.bl-manifest__item {
  display: flex;
  flex: 0 0 auto;
  gap: 7px;
  align-items: baseline;
  min-width: 105px;
  padding: 7px 10px;
  border-left: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  text-align: left;
  transition:
    color 130ms var(--ease-out),
    background-color 130ms var(--ease-out);
}

.bl-manifest__item:hover {
  background: color-mix(in srgb, var(--accent) 5%, transparent);
  color: var(--text-soft);
}

.bl-manifest__item.is-selected {
  color: var(--selection);
  box-shadow: inset 0 -1px 0 var(--selection);
}

.bl-manifest__item span {
  font-size: 6px;
}

.bl-manifest__item strong {
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 500;
}

.bl-manifest__item em {
  margin-left: auto;
  font-size: 5px;
  font-style: normal;
  opacity: 0.7;
}

.bl-manifest__hint {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.03em;
}

@media (max-width: 1180px) {
  .bl-body {
    grid-template-columns: minmax(0, 1fr) 276px;
  }

  .bl-node {
    min-width: 72px;
  }

  .bl-node__name {
    font-size: 14px;
  }

  .bl-stage-strip {
    gap: 11px;
    padding: 7px 8px;
  }

  .bl-detail {
    padding: 13px;
    overflow: auto;
  }

  .bl-detail__code {
    padding-top: 28px;
  }

  .bl-manifest__hint {
    display: none;
  }

  .bl-manifest__item {
    min-width: 90px;
    padding: 7px;
  }
}

@media (max-width: 980px) {
  .blackline-dashboard {
    overflow: auto;
  }

  .bl-body {
    grid-template-columns: 1fr;
    grid-template-rows: 420px auto;
  }

  .bl-detail {
    min-height: 340px;
  }

  .bl-manifest {
    overflow-x: auto;
  }
}
</style>
