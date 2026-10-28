<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowUpRight } from '@lucide/vue'
import BalanceRing from '@renderer/components/BalanceRing.vue'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, findModule, modulePath } from '@renderer/data/modules'
import { SYSTEM_EVENTS, SYSTEM_LOAD, telemetryFor } from '@renderer/data/telemetry'

const router = useRouter()
const { clock } = useClock()
const selectedId = ref(MODULES[0].id)

const selected = computed(() => findModule(selectedId.value) ?? MODULES[0])
const telemetry = computed(() => telemetryFor(selectedId.value))

const signalPoints = computed(() => {
  const values = telemetry.value.signal
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100
      const y = 92 - value * 0.82
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
})

const ghostSignalPoints = computed(() => {
  const values = telemetry.value.signal
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100
      const y = 92 - (value * 0.58 + 12)
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')
})

const deckStats = computed(() => [
  { label: 'MEMORY', value: '47.8%' },
  { label: 'MODULE BUS', value: '06' },
  { label: 'ALERTS', value: '02' },
  { label: 'NODE', value: 'LOCAL' }
])

const readouts = computed(() => [
  { label: 'PRIMARY', value: `${selected.value.metric}${selected.value.unit ?? ''}` },
  { label: 'CHANNEL', value: telemetry.value.channel },
  { label: 'LOAD', value: `${telemetry.value.load}%` }
])

function selectModule(id: string): void {
  selectedId.value = id
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}
</script>

<template>
  <section class="industrial-deck">
    <aside class="hud-rail">
      <div class="rail-head">
        <span class="rail-kicker">DITTO / OPERATIONS</span>
        <strong class="rail-title">DECK_01</strong>
        <span class="rail-sub">CONTROL SURFACE / LOCAL</span>
      </div>

      <div class="rail-rule">
        <span>MODULE BUS</span>
        <span>06 CH</span>
      </div>

      <nav class="rail-nav" aria-label="Modules">
        <button
          v-for="module in MODULES"
          :key="module.id"
          type="button"
          class="rail-module"
          :class="{ 'is-selected': selectedId === module.id }"
          :aria-pressed="selectedId === module.id"
          @click="selectModule(module.id)"
        >
          <span class="rail-index">{{ module.index }}</span>
          <span class="rail-copy">
            <span class="rail-name">{{ module.name }}</span>
            <span class="rail-state">{{ telemetryFor(module.id).status }}</span>
          </span>
          <span class="rail-meter">
            <i :style="{ width: `${telemetryFor(module.id).load}%` }" />
          </span>
        </button>
      </nav>

      <div class="rail-bottom">
        <span class="rail-kicker">CHANNEL HEALTH</span>
        <div class="rail-signal">
          <i v-for="dot in 12" :key="dot" :style="{ height: `${4 + ((dot * 7) % 14)}px` }" />
        </div>
        <dl class="rail-meta">
          <div><dt>LOCAL</dt><dd>{{ clock.time }}</dd></div>
          <div><dt>STATE</dt><dd>LINKED</dd></div>
          <div><dt>BUILD</dt><dd>V0.1.0</dd></div>
        </dl>
      </div>
    </aside>

    <div class="deck">
      <header class="deck-top">
        <div class="deck-heading">
          <span class="deck-kicker">OPERATIONS DECK / {{ clock.isoDate }}</span>
          <h1>CONTROL <span>DECK</span></h1>
        </div>

        <div class="deck-readout">
          <div v-for="stat in deckStats" :key="stat.label" class="deck-stat">
            <span>{{ stat.label }}</span>
            <strong>{{ stat.value }}</strong>
          </div>
          <div class="deck-stat deck-stat--clock">
            <span>{{ clock.weekday }} / UTC+8</span>
            <strong>{{ clock.time }}</strong>
          </div>
        </div>
      </header>

      <div class="deck-main">
        <section class="hud-panel hero-panel">
          <div class="panel-head">
            <span>TARGET / MODULE {{ selected.index }}</span>
            <span class="panel-head__state">{{ telemetry.status }}</span>
          </div>

          <div class="hero-body">
            <div class="hero-copy">
              <span class="hero-priority">{{ telemetry.priority }} / {{ telemetry.channel }} / PRIORITY CHANNEL</span>
              <h2>{{ selected.name }}<em>{{ selected.nameZh }}</em></h2>
              <p>{{ selected.description }}</p>

              <div class="hero-readouts">
                <div v-for="readout in readouts" :key="readout.label" class="hero-readout">
                  <span>{{ readout.label }}</span>
                  <strong>{{ readout.value }}</strong>
                </div>
              </div>

              <button
                type="button"
                class="engage-button"
                @click="openModule(selected.id)"
              >
                <span>ENGAGE MODULE</span>
                <ArrowUpRight :size="14" :stroke-width="1.5" />
              </button>
            </div>

            <div class="hero-visual" aria-hidden="true">
              <BalanceRing :value="telemetry.load" :size="174">
                <span class="hero-load">{{ telemetry.load }}<small>%</small></span>
                <span class="hero-load-label">BUS LOAD</span>
              </BalanceRing>
              <div class="hero-visual__grid">
                <span>AXIS / 04</span>
                <span>GAIN / 1.28</span>
                <span>PHASE / LOCKED</span>
              </div>
            </div>
          </div>

          <div class="hero-strip">
            <span>OUTPUT VECTOR</span>
            <span>{{ telemetry.output.join(' · ') }}</span>
            <span class="hero-strip__live"><i /> LIVE</span>
          </div>
        </section>

        <section class="hud-panel wave-panel">
          <div class="panel-head">
            <span>SIGNAL / ANALYSIS</span>
            <span class="panel-head__state">LIVE</span>
          </div>

          <div class="wave-chart">
            <span class="wave-grid wave-grid--h" />
            <span class="wave-grid wave-grid--v" />
            <svg class="wave-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline :points="ghostSignalPoints" class="wave-line wave-line--ghost" />
              <polyline :points="signalPoints" class="wave-line" />
            </svg>
            <span class="wave-scan" />
            <div class="wave-axis">
              <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
            </div>
          </div>

          <div class="wave-metrics">
            <div>
              <span>SIGNAL PEAK</span>
              <strong>{{ Math.max(...telemetry.signal) }}<small>%</small></strong>
            </div>
            <div>
              <span>NOISE FLOOR</span>
              <strong>02<small>%</small></strong>
            </div>
            <div>
              <span>CHANNEL</span>
              <strong>{{ telemetry.channel }}</strong>
            </div>
          </div>

          <div class="wave-meter">
            <span v-for="bar in 18" :key="bar" :class="{ 'is-hot': bar <= 12 }" />
          </div>
        </section>

        <section class="hud-panel table-panel">
          <div class="panel-head">
            <span>MODULE BUS / SELECT TARGET</span>
            <span class="panel-head__state">06 REGISTERED</span>
          </div>

          <div class="module-table">
            <div class="module-table__head">
              <span>ID</span>
              <span>MODULE</span>
              <span>STATE</span>
              <span>LOAD</span>
              <span>ACTION</span>
            </div>

            <div class="module-table__body">
              <button
                v-for="module in MODULES"
                :key="module.id"
                type="button"
                class="module-row"
                :class="{ 'is-selected': selectedId === module.id }"
                :title="`Double-click to open ${module.name}`"
                @click="selectModule(module.id)"
                @dblclick="openModule(module.id)"
              >
                <span class="module-row__id">{{ module.index }}</span>
                <span class="module-row__name">
                  <strong>{{ module.name }}</strong>
                  <small>{{ module.nameZh }}</small>
                </span>
                <span class="module-row__state">{{ telemetryFor(module.id).status }}</span>
                <span class="module-row__load">
                  <i :style="{ width: `${telemetryFor(module.id).load}%` }" />
                  <em>{{ telemetryFor(module.id).load }}%</em>
                </span>
                <span class="module-row__action">
                  <ArrowUpRight :size="12" :stroke-width="1.5" />
                </span>
              </button>
            </div>

            <div class="module-table__foot">
              <span>SELECTED / {{ selected.name.toUpperCase() }}</span>
              <span>DOUBLE-CLICK ROW TO ENGAGE</span>
            </div>
          </div>
        </section>

        <section class="hud-panel log-panel">
          <div class="panel-head">
            <span>EVENT LOG / STREAM</span>
            <span class="panel-head__live"><i /> REC</span>
          </div>

          <ol class="event-log">
            <li v-for="event in SYSTEM_EVENTS" :key="`${event.time}-${event.code}`" :class="`is-${event.tone}`">
              <time>{{ event.time }}</time>
              <span class="event-code">{{ event.code }}</span>
              <span class="event-text">{{ event.text }}</span>
            </li>
          </ol>

          <div class="log-prompt">
            <span>&gt;</span>
            <span class="log-cursor">AWAITING OPERATOR INPUT</span>
            <i />
          </div>
        </section>
      </div>

      <footer class="deck-foot">
        <span>SYS.BUS <i class="is-ok" /> NOMINAL</span>
        <span>MEMORY {{ SYSTEM_LOAD }}%</span>
        <span>CHANNELS 06 / 06</span>
        <span>NO EXTERNAL LINK</span>
        <span>CTRL K / COMMAND</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.industrial-deck {
  display: grid;
  grid-template-columns: 212px minmax(0, 1fr);
  gap: 8px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 10px 12px;
  overflow: hidden;
}

.hud-rail,
.hud-panel,
.deck {
  position: relative;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
}

.hud-rail,
.hud-panel {
  clip-path: polygon(
    9px 0,
    100% 0,
    100% calc(100% - 9px),
    calc(100% - 9px) 100%,
    0 100%,
    0 9px
  );
}

.hud-rail::before,
.hud-panel::before {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 3;
  width: 30px;
  height: 1px;
  background: var(--accent);
  content: '';
  pointer-events: none;
}

.hud-rail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.rail-head {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 16px 14px 13px;
  border-bottom: 1px solid var(--line);
}

.rail-kicker {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.13em;
}

.rail-title {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1;
}

.rail-sub {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.rail-rule {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.rail-nav {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  padding: 0 7px;
  overflow: auto;
}

.rail-module {
  position: relative;
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) 44px;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 47px;
  padding: 7px 8px;
  border: 1px solid transparent;
  border-left: 2px solid transparent;
  color: var(--text-muted);
  text-align: left;
  transition:
    color 160ms var(--ease-out),
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}

.rail-module:hover {
  background: var(--surface-hover);
  color: var(--text-soft);
}

.rail-module.is-selected {
  border-color: var(--line);
  border-left-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text);
}

.rail-index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
}

.rail-module.is-selected .rail-index {
  color: var(--accent);
}

.rail-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.rail-name {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.1;
  text-overflow: ellipsis;
}

.rail-state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.rail-module.is-selected .rail-state {
  color: var(--accent);
}

.rail-meter {
  display: block;
  height: 3px;
  overflow: hidden;
  background: var(--line-soft);
}

.rail-meter i {
  display: block;
  height: 100%;
  background: var(--line-strong);
}

.rail-module.is-selected .rail-meter i {
  background: var(--accent);
}

.rail-bottom {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 14px;
  border-top: 1px solid var(--line);
}

.rail-signal {
  display: flex;
  gap: 3px;
  align-items: flex-end;
  height: 20px;
}

.rail-signal i {
  flex: 1;
  background: var(--accent);
  opacity: 0.35;
}

.rail-signal i:nth-child(3n) {
  opacity: 0.8;
}

.rail-meta {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
}

.rail-meta div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 0;
  border-bottom: 1px solid var(--line-soft);
}

.rail-meta div:last-child {
  border-bottom: 0;
}

.rail-meta dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.rail-meta dd {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
}

.deck {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) 26px;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  background: transparent;
}

.deck-top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  min-height: 70px;
  padding: 4px 2px 10px;
  border-bottom: 1px solid var(--line);
}

.deck-kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.deck-heading h1 {
  margin: 5px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(30px, 3.2vw, 43px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 0.9;
}

.deck-heading h1 span {
  color: var(--text-muted);
}

.deck-readout {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-end;
}

.deck-stat {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 82px;
  padding: 0 13px;
  border-left: 1px solid var(--line);
}

.deck-stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.deck-stat strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1;
}

.deck-stat--clock strong {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
}

.deck-main {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: minmax(0, 1.06fr) minmax(0, 0.94fr);
  gap: 8px;
  min-height: 0;
}

.hud-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.hero-panel {
  grid-column: 1 / 9;
  grid-row: 1 / 2;
}

.wave-panel {
  grid-column: 9 / 13;
  grid-row: 1 / 2;
}

.table-panel {
  grid-column: 1 / 9;
  grid-row: 2 / 3;
}

.log-panel {
  grid-column: 9 / 13;
  grid-row: 2 / 3;
}

.panel-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  height: 33px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.panel-head__state {
  color: var(--accent);
  font-size: 7px;
}

.panel-head__live {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--accent);
  font-size: 7px;
}

.panel-head__live i,
.log-cursor + i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
  animation: hud-blink 1.5s steps(1, end) infinite;
}

.hero-body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 190px;
  gap: 12px;
  min-height: 0;
  padding: 16px 16px 13px;
}

.hero-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.hero-priority {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.hero-copy h2 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 8px 0 7px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(33px, 3.2vw, 44px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 0.95;
}

.hero-copy h2 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.hero-copy p {
  max-width: 470px;
  margin: 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.6;
}

.hero-readouts {
  display: flex;
  gap: 0;
  margin-top: auto;
  padding-top: 14px;
}

.hero-readout {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 96px;
  padding: 0 13px;
  border-left: 1px solid var(--line);
}

.hero-readout:first-child {
  padding-left: 0;
  border-left: 0;
}

.hero-readout span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.07em;
}

.hero-readout strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
}

.engage-button {
  display: inline-flex;
  gap: 10px;
  align-items: center;
  align-self: flex-start;
  margin-top: 15px;
  padding: 8px 11px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--warm-ink);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.09em;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

.engage-button:hover {
  background: transparent;
  color: var(--accent);
}

.hero-visual {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  border-left: 1px solid var(--line-soft);
  background:
    repeating-radial-gradient(
      circle at 50% 50%,
      transparent 0 27px,
      color-mix(in srgb, var(--accent) 10%, transparent) 28px 29px
    );
}

.hero-visual::before,
.hero-visual::after {
  position: absolute;
  width: 8px;
  height: 8px;
  border-color: var(--line-strong);
  border-style: solid;
  content: '';
}

.hero-visual::before {
  top: 7px;
  right: 7px;
  border-width: 1px 1px 0 0;
}

.hero-visual::after {
  bottom: 7px;
  left: 7px;
  border-width: 0 0 1px 1px;
}

.hero-load {
  font-family: var(--font-display);
  font-size: 35px;
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1;
}

.hero-load small {
  margin-left: 2px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
}

.hero-load-label {
  padding-top: 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.1em;
}

.hero-visual__grid {
  display: flex;
  gap: 11px;
  padding-top: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.03em;
}

.hero-strip {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
  min-height: 28px;
  padding: 0 16px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.hero-strip span:nth-child(2) {
  overflow: hidden;
  flex: 1;
  color: var(--text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-strip__live {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--accent);
}

.hero-strip__live i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
}

.wave-chart {
  position: relative;
  flex: 1;
  min-height: 92px;
  margin: 8px 12px 0;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  background: var(--surface-sunken);
}

.wave-grid {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.wave-grid--h {
  background: repeating-linear-gradient(
    0deg,
    transparent 0 19px,
    color-mix(in srgb, var(--line) 55%, transparent) 20px
  );
}

.wave-grid--v {
  background: repeating-linear-gradient(
    90deg,
    transparent 0 29px,
    color-mix(in srgb, var(--line) 40%, transparent) 30px
  );
}

.wave-lines {
  position: absolute;
  inset: 10px 8px 16px;
  width: calc(100% - 16px);
  height: calc(100% - 26px);
  overflow: visible;
}

.wave-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.4;
  vector-effect: non-scaling-stroke;
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent) 35%, transparent));
}

.wave-line--ghost {
  stroke: color-mix(in srgb, var(--accent) 26%, transparent);
  stroke-width: 0.8;
  filter: none;
}

.wave-scan {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 28%;
  width: 1px;
  background: color-mix(in srgb, var(--accent) 38%, transparent);
  box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 28%, transparent);
  animation: wave-sweep 5.6s linear infinite;
}

.wave-axis {
  position: absolute;
  right: 8px;
  bottom: 4px;
  left: 8px;
  display: flex;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
}

.wave-metrics {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  margin: 9px 12px 0;
  border: 1px solid var(--line-soft);
}

.wave-metrics div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 7px 8px;
  border-left: 1px solid var(--line-soft);
}

.wave-metrics div:first-child {
  border-left: 0;
}

.wave-metrics span {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wave-metrics strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
}

.wave-metrics small {
  margin-left: 2px;
  color: var(--text-faint);
  font-size: 6px;
}

.wave-meter {
  display: flex;
  flex: 0 0 13px;
  gap: 2px;
  align-items: stretch;
  margin: 9px 12px 11px;
}

.wave-meter span {
  flex: 1;
  background: var(--line-soft);
}

.wave-meter span.is-hot {
  background: var(--accent);
  opacity: 0.8;
}

.module-table {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.module-table__head,
.module-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1.8fr) minmax(70px, 0.8fr) minmax(100px, 1fr) 26px;
  gap: 8px;
  align-items: center;
}

.module-table__head {
  flex: 0 0 auto;
  height: 24px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.08em;
}

.module-table__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.module-row {
  width: 100%;
  height: 33px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  text-align: left;
  transition:
    background-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.module-row:hover {
  background: var(--surface-hover);
  color: var(--text-soft);
}

.module-row.is-selected {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  box-shadow: inset 2px 0 0 var(--accent);
  color: var(--text);
}

.module-row__id {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
}

.module-row.is-selected .module-row__id,
.module-row.is-selected .module-row__action {
  color: var(--accent);
}

.module-row__name {
  display: flex;
  gap: 7px;
  align-items: baseline;
  min-width: 0;
}

.module-row__name strong {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-row__name small {
  overflow: hidden;
  color: var(--text-faint);
  font-size: 8px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-row__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.module-row.is-selected .module-row__state {
  color: var(--accent);
}

.module-row__load {
  position: relative;
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
}

.module-row__load::before {
  flex: 1;
  height: 3px;
  background: var(--line-soft);
  content: '';
}

.module-row__load i {
  position: absolute;
  top: 50%;
  left: 0;
  height: 3px;
  background: var(--line-strong);
  transform: translateY(-50%);
}

.module-row.is-selected .module-row__load i {
  background: var(--accent);
}

.module-row__load em {
  flex: 0 0 30px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  font-style: normal;
  text-align: right;
}

.module-row__action {
  display: flex;
  justify-content: flex-end;
  color: var(--text-faint);
}

.module-table__foot {
  display: flex;
  flex: 0 0 25px;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.event-log {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0;
  min-height: 0;
  margin: 0;
  padding: 3px 0;
  overflow: auto;
  list-style: none;
}

.event-log li {
  display: grid;
  grid-template-columns: 30px 43px minmax(0, 1fr);
  gap: 7px;
  align-items: baseline;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
}

.event-log li:last-child {
  border-bottom: 0;
}

.event-log time,
.event-code {
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.event-log time {
  color: var(--text-faint);
}

.event-code {
  color: var(--text-faint);
}

.event-log li.is-ok .event-code {
  color: var(--success);
}

.event-log li.is-warn .event-code {
  color: var(--accent);
}

.event-text {
  font-family: var(--font-mono);
  font-size: 7px;
  line-height: 1.45;
  letter-spacing: 0.02em;
}

.log-prompt {
  display: flex;
  flex: 0 0 28px;
  gap: 6px;
  align-items: center;
  padding: 0 12px;
  border-top: 1px solid var(--line);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.log-cursor {
  color: var(--text-faint);
}

.log-cursor + i {
  width: 5px;
  height: 8px;
  border-radius: 0;
  background: var(--accent);
  opacity: 0.6;
}

.deck-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 26px;
  padding: 0 2px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.deck-foot span {
  display: flex;
  gap: 5px;
  align-items: center;
  white-space: nowrap;
}

.deck-foot i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--accent);
}

.deck-foot i.is-ok {
  background: var(--success);
}

@keyframes hud-blink {
  0%,
  52% {
    opacity: 1;
  }

  53%,
  100% {
    opacity: 0.2;
  }
}

@keyframes wave-sweep {
  from {
    transform: translateX(0);
  }

  to {
    transform: translateX(330px);
  }
}

@media (max-width: 1180px) {
  .industrial-deck {
    grid-template-columns: 174px minmax(0, 1fr);
    padding: 8px 10px;
  }

  .rail-head {
    padding: 13px 11px 11px;
  }

  .rail-title {
    font-size: 24px;
  }

  .rail-nav {
    padding: 0 5px;
  }

  .rail-module {
    grid-template-columns: 18px minmax(0, 1fr) 34px;
    min-height: 43px;
    padding: 6px;
  }

  .rail-name {
    font-size: 12px;
  }

  .rail-bottom {
    padding: 10px 11px;
  }

  .deck-stat {
    min-width: 68px;
    padding: 0 9px;
  }

  .hero-body {
    grid-template-columns: minmax(0, 1fr) 160px;
    padding: 13px;
  }

  .hero-visual__grid {
    display: none;
  }

  .deck-stat--clock {
    display: none;
  }

  .module-table__head,
  .module-row {
    grid-template-columns: 30px minmax(0, 1.8fr) minmax(55px, 0.8fr) minmax(78px, 1fr) 22px;
  }
}

@media (max-width: 980px) {
  .industrial-deck {
    grid-template-columns: 1fr;
    overflow: auto;
  }

  .hud-rail {
    display: none;
  }

  .deck-main {
    grid-template-rows: repeat(2, minmax(230px, auto));
  }

  .hero-panel,
  .wave-panel,
  .table-panel,
  .log-panel {
    grid-column: 1 / 13;
    grid-row: auto;
  }

  .wave-panel {
    min-height: 240px;
  }

  .log-panel {
    min-height: 220px;
  }
}
</style>
