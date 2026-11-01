<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, ArrowUpRight, Plus } from '@lucide/vue'
import DashboardTodoBriefWidget from './widgets/DashboardTodoBriefWidget.vue'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useModuleMetrics } from '@renderer/features/todo/metrics'
import { useTodoStore } from '@renderer/features/todo/store'

const router = useRouter()
const { clock } = useClock()
const { stats: todoStats, projectStats, projects, state: todoState } = useTodoStore()
const { setMode } = useTodoBrowseMode()
const metricFor = useModuleMetrics()

const services = MODULES.slice(0, 6)
const activeProjects = computed(() => projects.value.filter((project) => !project.archivedAt))
const projectCards = computed(() =>
  [...activeProjects.value]
    .sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''))
    .slice(0, 3)
    .map((project) => ({
      id: project.id,
      title: project.title,
      stats: projectStats.value.get(project.id)
    }))
)


function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function serviceStatus(id: string): string {
  if (id === 'tasks') return todoState.loaded ? `${pad(todoStats.value.open)} OPEN` : 'SYNC'
  const value = metricFor(id)
  return value.unit ? `${value.value}${value.unit}` : value.value
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}

function openKanban(): void {
  setMode('kanban')
  openModule('tasks')
}

function startProject(): void {
  setMode('edit')
  openModule('tasks')
}
</script>

<template>
  <section class="rtf-dashboard">
    <div class="rtf-field" aria-hidden="true">
      <span class="rtf-field__grid" />
      <span class="rtf-field__rule rtf-field__rule--a" />
      <span class="rtf-field__rule rtf-field__rule--b" />
      <span class="rtf-cross rtf-cross--a">+</span>
      <span class="rtf-cross rtf-cross--b">+</span>
      <span class="rtf-cross rtf-cross--c">+</span>
      <span class="rtf-ruler" />
    </div>

    <header class="rtf-top">
      <div class="rtf-brand">
        <span class="rtf-brand__mark" aria-hidden="true"><i /><i /><i /><i /></span>
        <span class="rtf-brand__word">DITTO</span>
        <span class="rtf-brand__slash">/</span>
        <span class="rtf-brand__page">SYSTEM ARCHITECTURE</span>
        <span class="rtf-brand__unit">BUILD 04 / RETRO-FUTURISM</span>
      </div>
      <div class="rtf-top__meta">
        <span class="rtf-live"><i /> LOCAL ONLINE</span>
        <span>LAT 11.12721°N</span>
        <span>LONG 78.6569°E</span>
        <span>{{ clock.date }} / {{ clock.time }}</span>
      </div>
    </header>

    <div class="rtf-hero">
      <div class="rtf-hero__copy">
        <div class="rtf-hero__meta">
          <span class="rtf-eyebrow">[ SYSTEM 04 / PERSONAL OPERATING SYSTEM ]</span>
          <span class="rtf-readiness">
            <i>READINESS</i>
            <strong>{{ todoStats.completion }}<em>%</em></strong>
          </span>
        </div>
        <h1>
          BUILD THE<br />
          NEXT<br />
          <span>SYSTEM.</span>
        </h1>
        <p>把任务、项目和工作流当成一套可运行、可迭代的系统。</p>
      </div>

      <figure class="rtf-blueprint" aria-hidden="true">
        <span class="rtf-blueprint__tag">[ SYSTEM MAP / 04 ]</span>
        <span class="rtf-blueprint__coord">X 11.127 / Y 78.656</span>
        <svg viewBox="0 0 520 300" preserveAspectRatio="none">
          <defs>
            <pattern id="rtf-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" stroke-width="1" />
            </pattern>
          </defs>
          <g class="rtf-blueprint__ink">
            <rect x="1" y="1" width="518" height="298" fill="none" />
            <line x1="0" y1="150" x2="520" y2="150" />
            <line x1="260" y1="0" x2="260" y2="300" />
            <circle cx="260" cy="150" r="112" fill="none" />
            <circle cx="260" cy="150" r="78" fill="none" stroke-dasharray="3 7" />
            <circle cx="260" cy="150" r="36" fill="none" />
            <line x1="260" y1="18" x2="260" y2="282" stroke-dasharray="2 8" />
            <line x1="128" y1="150" x2="392" y2="150" stroke-dasharray="2 8" />
            <rect x="386" y="36" width="88" height="88" fill="url(#rtf-hatch)" opacity="0.35" />
            <path d="M 40 260 L 40 232 L 68 232" fill="none" />
            <path d="M 480 40 L 480 68 L 452 68" fill="none" />
            <path d="M 40 40 h 44 M 40 40 v 44" fill="none" />
            <path d="M 480 260 h -44 M 480 260 v -44" fill="none" />
          </g>
          <g class="rtf-blueprint__red">
            <circle cx="260" cy="150" r="6" />
            <circle cx="260" cy="150" r="20" fill="none" />
            <line x1="260" y1="150" x2="358" y2="82" />
            <circle cx="358" cy="82" r="4" />
            <path d="M 52 74 L 52 42 L 84 42" fill="none" />
            <path d="M 468 226 L 468 258 L 436 258" fill="none" />
          </g>
        </svg>
        <div class="rtf-blueprint__legend">
          <span><i /> NODE 04</span>
          <span><i /> PATH 1.42</span>
          <span><i /> SIGNAL OK</span>
        </div>
        <span class="rtf-blueprint__data">
          <em>11.12721°N</em>
          <em>78.6569°E</em>
        </span>
      </figure>
    </div>

    <div class="rtf-marquee" aria-hidden="true">
      <span v-for="copy in 8" :key="copy">INTELLIGENCE<span>/</span></span>
    </div>

    <div class="rtf-main">
      <section class="rtf-services" aria-label="System services">
        <header class="rtf-section-head">
          <span class="rtf-section-head__index">[ 01 ]</span>
          <span class="rtf-section-head__title">SYSTEM SERVICES</span>
          <span class="rtf-section-head__meta">{{ pad(services.length) }} MODULES / ONLINE</span>
        </header>

        <button
          v-for="(service, index) in services"
          :key="service.id"
          type="button"
          class="rtf-service"
          @click="openModule(service.id)"
        >
          <span class="rtf-service__index">{{ pad(index + 1) }}<i>/</i></span>
          <span class="rtf-service__name">{{ service.name }}<small>{{ service.nameZh }}</small></span>
          <span class="rtf-service__desc">{{ service.description }}</span>
          <span class="rtf-service__svc">SVC.{{ pad(index + 1) }}</span>
          <span class="rtf-service__status">{{ serviceStatus(service.id) }}</span>
          <span class="rtf-service__plus"><Plus :size="13" :stroke-width="1.8" /></span>
        </button>
      </section>

      <section
        class="rtf-brief"
        role="link"
        tabindex="0"
        aria-label="Open Today Brief in Kanban"
        @click="openKanban"
        @keydown.enter="openKanban"
        @keydown.space.prevent="openKanban"
      >
        <span class="rtf-brief__tag">[ 02 ] TODAY BRIEF</span>
        <DashboardTodoBriefWidget variant="retro-futurism" />
      </section>
    </div>

    <div class="rtf-statement">
      <div class="rtf-statement__copy">
        WE DON'T<br />
        ADD <span>AI.</span><br />
        WE REBUILD<br />
        THE WORKFLOW.
      </div>
      <svg class="rtf-statement__map" viewBox="0 0 220 110" aria-hidden="true">
        <g class="rtf-statement__map-ink">
          <circle cx="110" cy="55" r="42" fill="none" />
          <circle cx="110" cy="55" r="28" fill="none" stroke-dasharray="2 6" />
          <circle cx="110" cy="55" r="14" fill="none" />
          <line x1="30" y1="55" x2="190" y2="55" />
          <line x1="110" y1="6" x2="110" y2="104" />
          <path d="M 56 55 A 54 54 0 0 1 164 55" fill="none" stroke-dasharray="4 4" />
        </g>
        <g class="rtf-statement__map-red">
          <circle cx="150" cy="31" r="4" />
          <circle cx="110" cy="55" r="2.5" />
        </g>
      </svg>
      <div class="rtf-statement__data">
        <span>[ SYSTEM NOTE ]</span>
        <p>
          DITTO 是一套本地优先的个人系统：任务、项目、周期规则、依赖图与 AI
          简报共享同一份数据。没有演示数字，也没有后台云端。
        </p>
        <div class="rtf-statement__coords">
          <em>OPEN {{ pad(todoStats.open) }}</em>
          <em>DONE {{ pad(todoStats.done) }}</em>
          <em>DUE {{ pad(todoStats.dueToday) }}</em>
        </div>
      </div>
    </div>

    <section class="rtf-projects" aria-label="Project index">
      <header class="rtf-section-head">
        <span class="rtf-section-head__index">[ 03 ]</span>
        <span class="rtf-section-head__title">PROJECT INDEX</span>
        <span class="rtf-section-head__meta">{{ pad(activeProjects.length) }} ACTIVE / {{ pad(projectCards.length) }} SHOWN</span>
      </header>
      <div class="rtf-projects__grid">
        <button
          v-for="(project, index) in projectCards"
          :key="project.id"
          type="button"
          class="rtf-project"
          @click="startProject"
        >
          <span class="rtf-project__no">PROJECT / {{ pad(index + 1) }}</span>
          <strong>{{ project.title }}</strong>
          <span class="rtf-project__meta">
            <span>OPEN {{ pad(project.stats?.open ?? 0) }}</span>
            <span>DONE {{ pad(project.stats?.done ?? 0) }}</span>
            <span>{{ project.stats?.completion ?? 0 }}%</span>
          </span>
          <span class="rtf-project__track">
            <i :style="{ width: `${project.stats?.completion ?? 0}%` }" />
          </span>
          <ArrowUpRight class="rtf-project__arrow" :size="13" :stroke-width="1.7" />
        </button>
        <div v-if="!projectCards.length" class="rtf-projects__empty">
          NO PROJECT SIGNAL — 在 Tasks 中建立第一个项目
        </div>
      </div>
    </section>

    <footer class="rtf-cta">
      <div class="rtf-cta__lead">
        <span>PRACTICAL</span>
        <span>INTELLIGENCE.</span>
        <span class="is-red">REAL RESULTS.</span>
      </div>
      <ol class="rtf-cta__list">
        <li><em>01</em> PURPOSE-FIRST ENGINEERING</li>
        <li><em>02</em> LOCAL-FIRST DATA <span>NO CLOUD LOCK-IN</span></li>
        <li><em>03</em> TALK / PLAN / BUILD <span>ONE WORKFLOW</span></li>
      </ol>
      <div class="rtf-cta__action">
        <p>READY TO BUILD<br /><strong>WHAT MATTERS?</strong></p>
        <button type="button" @click="startProject">
          START A PROJECT
          <ArrowRight :size="16" :stroke-width="1.8" />
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.rtf-dashboard {
  --rtf-pad: 18px;
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(190px, 1.05fr) 40px minmax(196px, 1fr) auto auto auto;
  gap: 8px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 12px var(--rtf-pad) 10px;
  overflow: hidden;
  background: var(--rtf-paper);
  color: var(--rtf-ink);
  font-family: var(--font-body);
}

.rtf-field {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.rtf-field__grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgb(17 17 17 / 5%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(17 17 17 / 5%) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: linear-gradient(to bottom, #000 0 62%, transparent 100%);
}

.rtf-field__rule {
  position: absolute;
  background: rgb(17 17 17 / 22%);
}

.rtf-field__rule--a {
  top: 52%;
  right: 0;
  left: 0;
  height: 1px;
}

.rtf-field__rule--b {
  top: 0;
  bottom: 0;
  left: 64%;
  width: 1px;
}

.rtf-cross {
  position: absolute;
  color: var(--rtf-red);
  font-family: var(--font-mono);
  font-size: 17px;
  line-height: 1;
}

.rtf-cross--a {
  top: 96px;
  left: 46%;
}

.rtf-cross--b {
  right: 24px;
  bottom: 34%;
}

.rtf-cross--c {
  bottom: 18%;
  left: 18px;
}

.rtf-ruler {
  position: absolute;
  top: 15%;
  right: 0;
  bottom: 15%;
  width: 10px;
  background: repeating-linear-gradient(
    180deg,
    rgb(17 17 17 / 48%) 0 1px,
    transparent 1px 10px
  );
  border-left: 1px solid rgb(17 17 17 / 48%);
}

.rtf-top,
.rtf-hero,
.rtf-marquee,
.rtf-main,
.rtf-statement,
.rtf-projects,
.rtf-cta {
  position: relative;
  z-index: 1;
  min-width: 0;
}

.rtf-top {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 2px solid var(--rtf-ink);
}

.rtf-brand {
  display: flex;
  gap: 10px;
  align-items: baseline;
  min-width: 0;
}

.rtf-brand__mark {
  display: grid;
  grid-template-columns: repeat(4, 3px);
  gap: 2px;
  align-self: center;
}

.rtf-brand__mark i {
  display: block;
  height: 13px;
  background: var(--rtf-ink);
}

.rtf-brand__mark i:nth-child(2),
.rtf-brand__mark i:nth-child(4) {
  background: var(--rtf-red);
}

.rtf-brand__word {
  font-family: var(--font-display);
  font-size: 25px;
  line-height: 0.84;
  letter-spacing: 0.01em;
}

.rtf-brand__slash {
  color: var(--rtf-red);
  font-family: var(--font-mono);
  font-size: 12px;
}

.rtf-brand__page {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.rtf-brand__unit {
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.rtf-top__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: flex-end;
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.rtf-live {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  color: var(--rtf-ink);
}

.rtf-live i {
  width: 5px;
  height: 5px;
  background: var(--rtf-red);
}

.rtf-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.28fr) minmax(0, 0.72fr);
  gap: 18px;
  align-items: stretch;
  min-height: 0;
}

.rtf-hero__copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.rtf-hero__meta {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  min-height: 16px;
}

.rtf-eyebrow {
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.1em;
}

.rtf-hero h1 {
  margin: 4px 0 0;
  color: var(--rtf-ink);
  font-family: var(--font-display);
  font-size: clamp(50px, 4.2vw, 60px);
  font-weight: 400;
  letter-spacing: 0;
  line-height: 0.8;
  text-transform: uppercase;
}

.rtf-hero h1 span {
  color: var(--rtf-red);
}

.rtf-hero__copy p {
  max-width: 52ch;
  margin: 7px 0 0;
  color: var(--rtf-ink-soft);
  font-size: 11.5px;
  line-height: 1.5;
}

.rtf-readiness {
  display: flex;
  gap: 6px;
  align-items: baseline;
  padding-left: 8px;
  border-left: 2px solid var(--rtf-red);
}

.rtf-readiness i {
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.08em;
}

.rtf-readiness strong {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
  line-height: 0.8;
}

.rtf-readiness em {
  color: var(--rtf-red);
  font-size: 11px;
  font-style: normal;
}

.rtf-blueprint {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--rtf-ink);
  background: color-mix(in srgb, var(--rtf-paper-hi) 72%, transparent);
}

.rtf-blueprint::before,
.rtf-blueprint::after {
  position: absolute;
  width: 16px;
  height: 16px;
  border-color: var(--rtf-red);
  border-style: solid;
  content: '';
}

.rtf-blueprint::before {
  top: -1px;
  left: -1px;
  border-width: 2px 0 0 2px;
}

.rtf-blueprint::after {
  right: -1px;
  bottom: -1px;
  border-width: 0 2px 2px 0;
}

.rtf-blueprint__tag,
.rtf-blueprint__coord {
  position: relative;
  z-index: 1;
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.08em;
}

.rtf-blueprint__tag {
  color: var(--rtf-red);
}

.rtf-blueprint__coord {
  position: absolute;
  top: 12px;
  right: 12px;
  color: var(--rtf-muted);
}

.rtf-blueprint svg {
  width: 100%;
  height: 100%;
  min-height: 0;
  margin-top: 4px;
}

.rtf-blueprint__ink {
  color: rgb(17 17 17 / 62%);
  fill: none;
  stroke: currentColor;
  stroke-width: 1;
}

.rtf-blueprint__red {
  color: var(--rtf-red);
  fill: currentColor;
  stroke: currentColor;
  stroke-width: 1.2;
}

.rtf-blueprint__legend {
  display: flex;
  gap: 12px;
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.06em;
}

.rtf-blueprint__legend span {
  display: inline-flex;
  gap: 4px;
  align-items: center;
}

.rtf-blueprint__legend i {
  width: 5px;
  height: 5px;
  background: var(--rtf-ink);
}

.rtf-blueprint__legend span:nth-child(2) i {
  background: var(--rtf-red);
}

.rtf-blueprint__data {
  position: absolute;
  right: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 6.5px;
  font-style: normal;
}

.rtf-marquee {
  display: flex;
  flex: 0 0 auto;
  gap: 0;
  align-items: center;
  width: calc(100% + var(--rtf-pad) * 2);
  height: 40px;
  margin-left: calc(var(--rtf-pad) * -1);
  padding: 0;
  overflow: hidden;
  border-top: 1px solid var(--rtf-ink);
  border-bottom: 1px solid var(--rtf-ink);
  background: var(--rtf-paper-hi);
  white-space: nowrap;
}

.rtf-marquee span {
  flex: 0 0 auto;
  color: var(--rtf-ink);
  font-family: var(--font-display);
  font-size: 30px;
  line-height: 1;
  letter-spacing: 0.01em;
}

.rtf-marquee span span,
.rtf-marquee span {
  text-transform: uppercase;
}

.rtf-marquee span:nth-child(even) {
  color: transparent;
  -webkit-text-stroke: 1px var(--rtf-ink);
}

.rtf-marquee span i,
.rtf-marquee span {
  font-style: normal;
}

.rtf-main {
  display: grid;
  grid-template-columns: minmax(0, 1.32fr) minmax(0, 0.68fr);
  gap: 14px;
  min-height: 0;
  overflow: hidden;
}

.rtf-services {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--rtf-ink);
  background: var(--rtf-paper-hi);
}

.rtf-section-head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 7px 10px;
  border-bottom: 1px solid var(--rtf-ink);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.rtf-section-head__index {
  color: var(--rtf-red);
}

.rtf-section-head__title {
  font-weight: 600;
}

.rtf-section-head__meta {
  margin-left: auto;
  color: var(--rtf-muted);
  font-size: 7px;
}

.rtf-service {
  display: grid;
  grid-template-columns: 42px minmax(92px, 0.7fr) minmax(0, 1.6fr) 40px 54px 22px;
  gap: 9px;
  align-items: center;
  flex: 1 1 0;
  min-height: 0;
  padding: 2px 10px;
  border: 0;
  border-bottom: 1px solid var(--rtf-hair);
  background: transparent;
  color: var(--rtf-ink);
  text-align: left;
  cursor: pointer;
}

.rtf-service:last-child {
  border-bottom: 0;
}

.rtf-service:hover {
  background: var(--rtf-paper-lo);
}

.rtf-service:hover .rtf-service__plus {
  border-color: var(--rtf-red);
  background: var(--rtf-red);
  color: var(--rtf-paper-hi);
}

.rtf-service__index {
  display: inline-flex;
  gap: 4px;
  align-items: baseline;
  font-family: var(--font-display);
  font-size: 19px;
  line-height: 1;
}

.rtf-service__index i {
  color: var(--rtf-red);
  font-size: 13px;
  font-style: normal;
}

.rtf-service__name {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.rtf-service__name small {
  overflow: hidden;
  color: var(--rtf-muted);
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rtf-service__desc {
  overflow: hidden;
  color: var(--rtf-muted);
  font-size: 9.5px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rtf-service__svc,
.rtf-service__status {
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.rtf-service__status {
  color: var(--rtf-ink);
  text-align: right;
}

.rtf-service__plus {
  display: grid;
  width: 20px;
  height: 20px;
  border: 1px solid var(--rtf-ink);
  color: var(--rtf-ink);
  place-content: center;
  justify-self: end;
}

.rtf-brief {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--rtf-ink);
  background: var(--rtf-paper-hi);
  cursor: pointer;
}

.rtf-brief > :deep(.dashboard-brief) {
  min-height: 0;
  overflow: hidden;
}

.rtf-brief:focus-visible {
  outline: 2px solid var(--rtf-red);
  outline-offset: 2px;
}

.rtf-brief__tag {
  padding: 6px 10px;
  border-bottom: 1px solid var(--rtf-ink);
  color: var(--rtf-red);
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.08em;
}

.rtf-brief :deep(.dashboard-brief) {
  padding: 9px 10px 7px;
}

.rtf-statement {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) 210px minmax(0, 0.85fr);
  gap: 18px;
  align-items: center;
  padding: 9px 16px;
  background: var(--rtf-ink);
  color: var(--rtf-paper-hi);
}

.rtf-statement__copy {
  font-family: var(--font-display);
  font-size: clamp(22px, 2.1vw, 32px);
  line-height: 0.9;
  letter-spacing: 0.01em;
}

.rtf-statement__copy span {
  color: var(--rtf-red);
}

.rtf-statement__map {
  width: 100%;
  height: 92px;
}

.rtf-statement__map-ink {
  color: color-mix(in srgb, var(--rtf-paper-hi) 48%, transparent);
  fill: none;
  stroke: currentColor;
  stroke-width: 1;
}

.rtf-statement__map-red {
  color: var(--rtf-red);
  fill: currentColor;
}

.rtf-statement__data {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.rtf-statement__data > span {
  color: var(--rtf-red);
}

.rtf-statement__data p {
  margin: 0;
  color: color-mix(in srgb, var(--rtf-paper-hi) 74%, transparent);
  font-family: var(--font-body);
  font-size: 9.5px;
  line-height: 1.5;
}

.rtf-statement__coords {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 2px;
}

.rtf-statement__coords em {
  color: var(--rtf-paper-hi);
  font-style: normal;
}

.rtf-projects {
  border-top: 1px solid var(--rtf-ink);
  border-bottom: 1px solid var(--rtf-ink);
}

.rtf-projects .rtf-section-head {
  padding: 5px 0;
  border-bottom: 1px solid var(--rtf-hair);
}

.rtf-projects__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
}

.rtf-project {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 10px 8px;
  border: 0;
  border-right: 1px solid var(--rtf-hair);
  background: transparent;
  color: var(--rtf-ink);
  text-align: left;
  cursor: pointer;
}

.rtf-project:last-child {
  border-right: 0;
}

.rtf-project:hover {
  background: var(--rtf-paper-hi);
}

.rtf-project__no {
  color: var(--rtf-red);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.06em;
}

.rtf-project strong {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 400;
  line-height: 1;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.rtf-project__meta {
  display: flex;
  gap: 9px;
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 6.5px;
}

.rtf-project__track {
  display: block;
  height: 3px;
  margin-top: 3px;
  background: var(--rtf-hair);
}

.rtf-project__track i {
  display: block;
  height: 100%;
  background: var(--rtf-red);
}

.rtf-project__arrow {
  position: absolute;
  top: 8px;
  right: 9px;
  color: var(--rtf-muted);
}

.rtf-projects__empty {
  grid-column: 1 / -1;
  padding: 12px 10px;
  color: var(--rtf-muted);
  font-family: var(--font-mono);
  font-size: 8px;
}

.rtf-cta {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.25fr) auto;
  gap: 18px;
  align-items: center;
  padding: 7px 12px;
  background: var(--rtf-red);
  color: var(--rtf-paper-hi);
}

.rtf-cta__lead {
  display: flex;
  flex-direction: column;
  font-family: var(--font-display);
  font-size: clamp(22px, 2vw, 29px);
  line-height: 0.88;
  letter-spacing: 0.01em;
}

.rtf-cta__lead .is-red {
  color: var(--rtf-ink);
}

.rtf-cta__list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.rtf-cta__list li {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding-bottom: 2px;
  border-bottom: 1px solid rgb(244 237 221 / 34%);
}

.rtf-cta__list em {
  color: var(--rtf-ink);
  font-style: normal;
}

.rtf-cta__list span {
  margin-left: auto;
  color: rgb(244 237 221 / 76%);
}

.rtf-cta__action {
  display: flex;
  gap: 10px;
  align-items: center;
}

.rtf-cta__action p {
  margin: 0;
  font-family: var(--font-display);
  font-size: 17px;
  line-height: 0.9;
  text-align: right;
}

.rtf-cta__action p strong {
  color: var(--rtf-ink);
  font-weight: 400;
}

.rtf-cta__action button {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  padding: 9px 12px;
  border: 1px solid var(--rtf-ink);
  background: var(--rtf-ink);
  color: var(--rtf-paper-hi);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  cursor: pointer;
  white-space: nowrap;
}

.rtf-cta__action button:hover {
  background: var(--rtf-paper-hi);
  color: var(--rtf-ink);
}

@media (max-width: 1260px) {
  .rtf-dashboard {
    --rtf-pad: 14px;
    gap: 8px;
  }

  .rtf-hero h1 {
    font-size: clamp(50px, 5vw, 66px);
  }

  .rtf-service {
    grid-template-columns: 40px minmax(90px, 0.75fr) minmax(0, 1.4fr) 38px 48px 22px;
    gap: 8px;
    padding: 5px 8px;
  }

  .rtf-statement {
    grid-template-columns: minmax(0, 1.2fr) 160px minmax(0, 0.9fr);
    gap: 12px;
    padding: 10px 12px;
  }

  .rtf-cta {
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.2fr) auto;
    gap: 12px;
    padding: 8px 10px;
  }
}

@media (max-height: 800px) {
  .rtf-dashboard {
    gap: 7px;
    padding-top: 8px;
    padding-bottom: 8px;
  }

  .rtf-brand__word {
    font-size: 21px;
  }

  .rtf-brand__unit,
  .rtf-top__meta span:nth-child(2),
  .rtf-top__meta span:nth-child(3) {
    display: none;
  }

  .rtf-hero h1 {
    font-size: clamp(42px, 4.6vw, 56px);
  }

  .rtf-hero__copy p {
    font-size: 10.5px;
    line-height: 1.45;
  }

  .rtf-marquee span {
    font-size: 27px;
  }

  .rtf-service {
    padding: 4px 8px;
  }

  .rtf-service__index {
    font-size: 16px;
  }

  .rtf-service__desc {
    font-size: 9px;
  }

  .rtf-statement {
    padding: 8px 12px;
  }

  .rtf-statement__copy {
    font-size: 21px;
  }

  .rtf-statement__map {
    height: 72px;
  }

  .rtf-statement__data p {
    font-size: 8.5px;
  }

  .rtf-project strong {
    font-size: 17px;
  }

  .rtf-cta__lead {
    font-size: 21px;
  }

  .rtf-cta__action p {
    font-size: 14px;
  }

  .rtf-cta__action button {
    padding: 7px 9px;
    font-size: 7px;
  }
}

@media (max-height: 740px) {
  .rtf-projects {
    display: none;
  }

  .rtf-hero__copy p {
    display: none;
  }

  .rtf-statement__map {
    display: none;
  }

  .rtf-statement {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  }
}

@media (max-height: 780px) {
  .rtf-dashboard {
    grid-template-rows: auto minmax(128px, 1fr) 32px minmax(150px, 1fr) auto auto;
    gap: 6px;
    padding: 6px 12px;
  }

  .rtf-brand__word {
    font-size: 20px;
  }

  .rtf-brand__unit {
    display: none;
  }

  .rtf-hero h1 {
    font-size: 40px;
  }

  .rtf-hero__copy p {
    display: none;
  }

  .rtf-readiness strong {
    font-size: 18px;
  }

  .rtf-marquee {
    height: 32px;
  }

  .rtf-marquee span {
    font-size: 24px;
  }

  .rtf-main {
    gap: 10px;
  }

  .rtf-section-head {
    padding: 4px 8px;
    font-size: 7px;
  }

  .rtf-service {
    grid-template-columns: 34px minmax(80px, 0.7fr) minmax(0, 1fr) 34px 46px 20px;
    gap: 7px;
    padding: 1px 8px;
  }

  .rtf-service__index {
    font-size: 14px;
  }

  .rtf-service__name {
    font-size: 9.5px;
  }

  .rtf-service__name small {
    display: none;
  }

  .rtf-service__plus {
    width: 18px;
    height: 18px;
  }

  .rtf-brief__tag {
    padding: 4px 8px;
  }

  .rtf-statement {
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
    gap: 12px;
    padding: 6px 10px;
  }

  .rtf-statement__map {
    display: none;
  }

  .rtf-statement__data p {
    display: none;
  }

  .rtf-cta {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    padding: 6px 10px;
  }

  .rtf-cta__list {
    display: none;
  }

  .rtf-cta__lead {
    font-size: 19px;
  }

  .rtf-cta__action p {
    display: none;
  }
}
</style>
