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

const selected = computed(() => findModule(selectedId.value) ?? MODULES[0])
const telemetry = computed(() => telemetryFor(selectedId.value))
const selectedIndex = computed(() => String(selected.value.index).padStart(2, '0'))
const selectedCode = computed(() => `${selected.value.id.slice(0, 3).toUpperCase()}-${selectedIndex.value}`)

function asciiBar(value: number, size = 8): string {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * size)
  return `${'#'.repeat(filled)}${'-'.repeat(size - filled)}`
}

function selectModule(id: string): void {
  selectedId.value = id
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}
</script>

<template>
  <section class="thermal-dashboard">
    <header class="thermal-top">
      <div class="thermal-top__issue">
        <span class="thermal-kicker">DITTO / THERMAL MANIFEST</span>
        <span class="thermal-top__issue-no">ISSUE 02 / LOCAL ONLY</span>
      </div>

      <div class="thermal-barcode thermal-barcode--top" aria-hidden="true">
        <i v-for="bar in 32" :key="bar" />
      </div>

      <div class="thermal-top__meta">
        <span>{{ clock.isoDate }}</span>
        <span>{{ clock.time }}</span>
        <span class="thermal-top__live"><i /> LIVE</span>
      </div>
    </header>

    <div class="thermal-body">
      <section class="thermal-hero">
        <div class="thermal-hero__meta">
          <span>SELECTED / {{ selectedIndex }}</span>
          <span>STATUS / {{ telemetry.status }}</span>
          <span>CHANNEL / {{ telemetry.channel }}</span>
          <span>PRIORITY / {{ telemetry.priority }}</span>
        </div>

        <div class="thermal-title-wrap">
          <span class="thermal-title-ghost" aria-hidden="true">{{ selectedIndex }}</span>
          <h1>{{ selected.name }}</h1>
          <span class="thermal-title-zh">{{ selected.nameZh }}</span>
        </div>

        <div class="thermal-hero__mid">
          <div class="thermal-stamp">
            <span>LOCAL</span>
            <strong>{{ selectedIndex }}</strong>
            <em>MODULE</em>
          </div>

          <p class="thermal-description">{{ selected.description }}</p>

          <div class="thermal-hatch" aria-hidden="true">
            <span>{{ selectedCode }}</span>
          </div>
        </div>

        <div class="thermal-readout">
          <div>
            <span>LOAD</span>
            <strong>{{ telemetry.load }}<small>%</small></strong>
          </div>
          <div>
            <span>PRIMARY</span>
            <strong>{{ selected.metric }}<small>{{ selected.unit }}</small></strong>
          </div>
          <div>
            <span>OUTPUT</span>
            <strong class="thermal-readout__text">{{ telemetry.output[0] }}</strong>
          </div>
        </div>

        <div class="thermal-hero__actions">
          <button type="button" class="thermal-cta" @click="openModule(selected.id)">
            <span>OPEN MODULE</span>
            <span class="thermal-cta__code">{{ selectedCode }}</span>
            <ArrowUpRight :size="16" :stroke-width="1.4" />
          </button>
          <span class="thermal-hint">CLICK A MANIFEST ENTRY TO CHANGE SELECTION</span>
        </div>

        <div class="thermal-barcode thermal-barcode--hero" aria-hidden="true">
          <i v-for="bar in 32" :key="bar" />
          <span>{{ selectedCode }} / {{ clock.isoDate }} / NO. {{ selectedIndex }}-{{ telemetry.priority }}</span>
        </div>
      </section>

      <aside class="thermal-manifest">
        <div class="thermal-manifest__head">
          <span>MANIFEST / 06 ENTRIES</span>
          <span>SEC. A</span>
        </div>

        <div class="thermal-entries">
          <button
            v-for="module in MODULES"
            :key="module.id"
            type="button"
            class="thermal-entry"
            :class="{ 'is-selected': selectedId === module.id }"
            :aria-pressed="selectedId === module.id"
            @click="selectModule(module.id)"
            @dblclick="openModule(module.id)"
          >
            <span class="thermal-entry__index">[{{ module.index }}]</span>
            <span class="thermal-entry__name">{{ module.name }}</span>
            <span class="thermal-entry__zh">{{ module.nameZh }}</span>
            <span class="thermal-entry__load">[{{ asciiBar(telemetryFor(module.id).load) }}]</span>
            <span class="thermal-entry__arrow">↗</span>
          </button>
        </div>

        <div class="thermal-manifest__foot">
          <div class="thermal-barcode thermal-barcode--foot" aria-hidden="true">
            <i v-for="bar in 32" :key="bar" />
          </div>
          <span>END OF MANIFEST / 06</span>
          <span>DOUBLE-CLICK TO OPEN</span>
        </div>

        <div class="thermal-side-note">
          <span class="thermal-kicker">OPERATOR NOTE</span>
          <p>THE DESK IS A PRINTED SURFACE. KEEP THE NOISE LOW, THE TYPE LARGE, THE HAND MOVING.</p>
          <div class="thermal-side-note__meta">
            <span>NODE / LOCAL</span>
            <span>{{ clock.weekday }} {{ clock.date }}</span>
          </div>
        </div>
      </aside>
    </div>

    <div class="thermal-stub">
      <div class="thermal-stub__copy">
        <span class="thermal-kicker">DESK / MODULE LIBRARY</span>
        <span class="thermal-stub__title">KEEP THE SURFACE LIGHT.</span>
        <span class="thermal-stub__meta">06 MODULES / 03 THEORIES / GEN.02</span>
      </div>
      <div class="thermal-stub__hatch" aria-hidden="true" />
      <div class="thermal-barcode thermal-stub__barcode" aria-hidden="true">
        <i v-for="bar in 32" :key="bar" />
      </div>
      <RouterLink class="thermal-stub__cta" to="/modules">
        <span>OPEN LIBRARY</span>
        <ArrowUpRight :size="14" :stroke-width="1.4" />
      </RouterLink>
    </div>

    <footer class="thermal-foot">
      <span>THERMAL / GEN.02</span>
      <span>PAPER FEED / READY</span>
      <span class="thermal-foot__right">CTRL K / COMMAND <i>●</i></span>
    </footer>
  </section>
</template>

<style scoped>
.thermal-dashboard {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 10px 16px 0;
  overflow: hidden;
  color: var(--text);
}

.thermal-kicker {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.11em;
}

.thermal-top {
  display: flex;
  flex: 0 0 32px;
  gap: 16px;
  align-items: center;
  border-bottom: 1px solid var(--line);
  font-family: var(--font-mono);
  color: var(--text-faint);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.thermal-top__issue {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
}

.thermal-top__issue-no {
  color: var(--text-muted);
}

.thermal-top__meta {
  display: flex;
  flex: 0 0 auto;
  gap: 14px;
  align-items: center;
}

.thermal-top__live {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
}

.thermal-top__live i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
}

.thermal-barcode {
  display: flex;
  gap: 2px;
  align-items: stretch;
  height: 18px;
  color: var(--text-soft);
}

.thermal-barcode i {
  display: block;
  width: 1px;
  height: 100%;
  background: currentColor;
}

.thermal-barcode--top {
  flex: 1;
  justify-content: flex-end;
  max-width: 360px;
  margin-left: auto;
  opacity: 0.52;
}

.thermal-body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 404px;
  min-height: 0;
}

.thermal-hero {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 28px 34px 0 0;
  overflow: hidden;
}

.thermal-hero__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.thermal-title-wrap {
  position: relative;
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: flex-start;
  padding: 20px 0 12px;
}

.thermal-title-ghost {
  position: absolute;
  top: 4px;
  left: -8px;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(160px, 19vw, 280px);
  line-height: 0.7;
  opacity: 0.1;
  -webkit-text-stroke: 1px var(--text);
  pointer-events: none;
}

.thermal-title-wrap h1 {
  position: relative;
  z-index: 1;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(74px, 9.2vw, 142px);
  font-weight: 400;
  letter-spacing: 0.015em;
  line-height: 0.78;
  text-shadow: 0 0 28px rgb(255 255 255 / 7%);
  text-transform: uppercase;
}

.thermal-title-zh {
  position: relative;
  z-index: 1;
  padding-top: 8px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.thermal-hero__mid {
  display: flex;
  flex: 0 0 auto;
  gap: 18px;
  align-items: flex-start;
  padding-top: 5px;
}

.thermal-stamp {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  width: 74px;
  padding: 7px 8px 8px;
  background: var(--text);
  color: var(--warm-ink);
  font-family: var(--font-mono);
  line-height: 1;
}

.thermal-stamp span,
.thermal-stamp em {
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.08em;
}

.thermal-stamp strong {
  padding: 5px 0 3px;
  font-family: var(--font-display);
  font-size: 31px;
  font-weight: 400;
  letter-spacing: -0.02em;
}

.thermal-description {
  max-width: 420px;
  margin: 2px 0 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 11px;
  line-height: 1.65;
}

.thermal-hatch {
  position: relative;
  display: flex;
  flex: 0 0 114px;
  align-items: flex-end;
  align-self: stretch;
  min-height: 86px;
  padding: 7px;
  overflow: hidden;
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--text) 60%, transparent) 0 1px,
    transparent 1px 8px
  );
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.thermal-hatch span {
  padding: 3px 5px;
  background: var(--bg);
}

.thermal-readout {
  display: flex;
  flex: 0 0 auto;
  gap: 0;
  margin-top: 21px;
  padding: 9px 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

.thermal-readout div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 96px;
  padding: 0 20px;
  border-left: 1px solid var(--line-soft);
}

.thermal-readout div:first-child {
  padding-left: 0;
  border-left: 0;
}

.thermal-readout div:nth-child(3) {
  flex: 1;
  min-width: 0;
}

.thermal-readout span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.thermal-readout strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1;
}

.thermal-readout small {
  margin-left: 3px;
  color: var(--text-muted);
  font-size: 7px;
  letter-spacing: 0;
}

.thermal-readout__text {
  overflow: hidden;
  font-size: 9px !important;
  letter-spacing: 0.02em !important;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thermal-hero__actions {
  display: flex;
  flex: 0 0 auto;
  gap: 16px;
  align-items: center;
  padding-top: 15px;
}

.thermal-cta {
  display: flex;
  gap: 13px;
  align-items: center;
  min-width: 220px;
  padding: 11px 12px;
  border: 1px solid var(--text);
  background: var(--text);
  color: var(--warm-ink);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  transition:
    background-color 140ms linear,
    color 140ms linear;
}

.thermal-cta:hover {
  background: transparent;
  color: var(--text);
}

.thermal-cta__code {
  margin-left: auto;
  color: var(--warm-muted);
}

.thermal-cta:hover .thermal-cta__code {
  color: var(--text-muted);
}

.thermal-hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.035em;
}

.thermal-barcode--hero {
  flex: 0 0 auto;
  height: 13px;
  margin-top: auto;
  padding-top: 10px;
  opacity: 0.36;
}

.thermal-barcode--hero span {
  align-self: center;
  margin-left: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.thermal-manifest {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 28px 0 0 22px;
  border-left: 1px solid var(--line);
}

.thermal-manifest__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.thermal-entries {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
}

.thermal-entry {
  position: relative;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto 94px 17px;
  gap: 6px;
  align-items: center;
  min-height: 50px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  text-align: left;
  transition:
    background-color 120ms linear,
    color 120ms linear;
}

.thermal-entry:hover {
  color: var(--text);
}

.thermal-entry.is-selected {
  padding-right: 8px;
  padding-left: 8px;
  background: var(--text);
  color: var(--warm-ink);
}

.thermal-entry__index {
  color: var(--text-faint);
  font-size: 8px;
}

.thermal-entry.is-selected .thermal-entry__index,
.thermal-entry.is-selected .thermal-entry__zh,
.thermal-entry.is-selected .thermal-entry__load {
  color: var(--warm-muted);
}

.thermal-entry__name {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 21px;
  font-weight: 400;
  letter-spacing: 0.02em;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thermal-entry__zh {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  white-space: nowrap;
}

.thermal-entry__load {
  color: var(--text-faint);
  font-size: 7px;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.thermal-entry__arrow {
  color: var(--text-faint);
  font-size: 11px;
  text-align: right;
}

.thermal-entry.is-selected .thermal-entry__arrow {
  color: var(--warm-ink);
}

.thermal-manifest__foot {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.thermal-barcode--foot {
  flex: 0 0 58px;
  height: 13px;
  opacity: 0.4;
}

.thermal-manifest__foot span:nth-child(2) {
  margin-left: auto;
}

.thermal-side-note {
  flex: 1;
  padding-top: 23px;
}

.thermal-side-note p {
  max-width: 290px;
  margin: 8px 0 15px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.7;
  letter-spacing: 0.02em;
}

.thermal-side-note__meta {
  display: flex;
  gap: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.thermal-side-note__meta span:last-child {
  color: var(--text-muted);
}

.thermal-foot {
  display: flex;
  flex: 0 0 28px;
  gap: 18px;
  align-items: center;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.thermal-stub {
  display: flex;
  flex: 0 0 60px;
  gap: 16px;
  align-items: stretch;
  border-top: 1px solid var(--line);
}

.thermal-stub__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  min-width: 0;
}

.thermal-stub__title {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 400;
  letter-spacing: 0.01em;
  line-height: 1;
}

.thermal-stub__meta {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.thermal-stub__hatch {
  flex: 0 0 130px;
  margin: 8px 0;
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--text) 60%, transparent) 0 1px,
    transparent 1px 8px
  );
}

.thermal-stub__barcode {
  flex: 0 0 94px;
  align-self: center;
  height: 14px;
  opacity: 0.46;
}

.thermal-stub__cta {
  display: flex;
  flex: 0 0 238px;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px;
  background: var(--text);
  color: var(--warm-ink);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  transition:
    background-color 140ms linear,
    color 140ms linear;
}

.thermal-stub__cta:hover {
  background: transparent;
  color: var(--text);
}

.thermal-foot__right {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-left: auto;
}

.thermal-foot__right i {
  color: var(--text-muted);
  font-size: 7px;
  font-style: normal;
}

@media (max-width: 1180px) {
  .thermal-dashboard {
    padding-right: 12px;
    padding-left: 12px;
  }

  .thermal-body {
    grid-template-columns: minmax(0, 1fr) 344px;
  }

  .thermal-hero {
    padding-right: 22px;
  }

  .thermal-title-wrap h1 {
    font-size: 82px;
  }

  .thermal-hero__mid {
    gap: 12px;
  }

  .thermal-hatch {
    flex-basis: 86px;
  }

  .thermal-entry {
    grid-template-columns: 30px minmax(0, 1fr) auto 75px 14px;
    min-height: 46px;
  }

  .thermal-entry__name {
    font-size: 18px;
  }

  .thermal-hint {
    display: none;
  }

  .thermal-stub__hatch,
  .thermal-stub__barcode {
    display: none;
  }

  .thermal-stub__cta {
    flex-basis: 200px;
  }
}

@media (max-width: 980px) {
  .thermal-dashboard {
    overflow: auto;
  }

  .thermal-body {
    grid-template-columns: 1fr;
  }

  .thermal-manifest {
    min-height: 430px;
    padding-left: 0;
    border-top: 1px solid var(--line);
    border-left: 0;
  }

  .thermal-hero {
    min-height: 470px;
  }

  .thermal-top__issue-no,
  .thermal-top__meta span:nth-child(1) {
    display: none;
  }
}
</style>
