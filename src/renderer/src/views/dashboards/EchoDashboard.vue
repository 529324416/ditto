<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight } from '@lucide/vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useClock } from '@renderer/composables/useClock'
import {
  isTodoDueToday,
  isTodoOverdue,
  type TodoTask
} from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import { useAppearance } from '@renderer/stores/appearance'
import { useWorkspaceStore } from '@renderer/stores/workspace'

const { clock } = useClock()
const { state } = useAppearance()
const { current } = useWorkspaceStore()
const { stats, activeProjects, taskNodes, projectById } = useTodoStore()

const workspaceName = computed(() => current.value?.name ?? 'LOCAL WORKSPACE')
const moduleLinks = MODULES.slice(0, 6)

const openTasks = computed(() => {
  const projectIds = new Set(activeProjects.value.map((project) => project.id))
  return taskNodes().filter(
    (task) => task.status === 'open' && projectIds.has(task.projectId)
  )
})

const focusTasks = computed(() =>
  [...openTasks.value]
    .sort(
      (left, right) =>
        taskPriority(left) - taskPriority(right) ||
        (left.dueDate ?? '9999-12-31').localeCompare(right.dueDate ?? '9999-12-31')
    )
    .slice(0, 5)
)

function taskPriority(task: TodoTask): number {
  if (isTodoOverdue(task)) return 0
  if (isTodoDueToday(task)) return 1
  if (task.dueDate) return 2
  return 3
}

function projectTitle(task: TodoTask): string {
  return projectById.value.get(task.projectId)?.title ?? 'NO PROJECT'
}

function dueText(task: TodoTask): string {
  if (isTodoOverdue(task)) return 'OVERDUE'
  if (isTodoDueToday(task)) return 'TODAY'
  if (task.dueDate) return task.dueDate.slice(5).replace('-', ' / ')
  return 'NO DATE'
}

function dueTone(task: TodoTask): 'accent' | 'text' | 'muted' {
  if (isTodoOverdue(task)) return 'accent'
  if (isTodoDueToday(task)) return 'text'
  return 'muted'
}

const statRows = computed(() => [
  { label: 'OPEN', value: String(stats.value.open).padStart(2, '0'), tone: 'text' },
  { label: 'OVERDUE', value: String(stats.value.overdue).padStart(2, '0'), tone: 'accent' },
  { label: 'DONE', value: String(stats.value.done).padStart(2, '0'), tone: 'muted' },
  { label: 'COMPLETE', value: `${stats.value.completion}%`, tone: 'text' }
])

const completionBars = computed(() => {
  const filled = Math.round((stats.value.completion / 100) * 12)
  return Array.from({ length: 12 }, (_, index) => index < filled)
})
</script>

<template>
  <section class="echo-dashboard">
    <svg class="echo-defs" width="0" height="0" aria-hidden="true">
      <filter id="echo-distress">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="1.8"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>

    <header class="echo-bar">
      <div class="echo-bar__identity">
        <span class="echo-bar__mark" />
        <span class="echo-bar__index">01</span>
        <span class="echo-bar__title">DASHBOARD</span>
        <span class="echo-bar__sep">/</span>
        <span class="echo-bar__sub">SIGNAL SURFACE</span>
      </div>
      <div class="echo-bar__status">
        <span class="echo-live"><i />LINK ONLINE</span>
        <span class="echo-bar__sep">/</span>
        <span>{{ clock.weekday }} {{ clock.date }}</span>
        <span class="echo-bar__sep">/</span>
        <span class="echo-bar__clock">{{ clock.time }}</span>
        <span class="echo-bar__sep">/</span>
        <span class="echo-bar__sub">{{ state.themeId }}.{{ state.mode }}</span>
      </div>
    </header>

    <section class="echo-hero">
      <div class="echo-hero__main">
        <div class="echo-hero__kicker">
          <span class="echo-kicker">TRANSMISSION / 001</span>
          <span class="echo-hero__rule" />
          <span class="echo-kicker echo-kicker--dim">SIGNAL STRENGTH 87%</span>
          <svg class="echo-wave" viewBox="0 0 120 24" fill="none" aria-hidden="true">
            <path
              d="M0 12h6l3-5 3 9 3-11 3 14 3-7 3 3 3-9 3 13 3-6 3 2 3-8 3 10 3-5 3 6 3-13 3 15 3-8 3 4 3-9 3 12 3-6 3 1 3-4h6"
              stroke="currentColor"
              stroke-width="1.2"
            />
          </svg>
        </div>

        <h1 class="echo-hero__title">
          <span>BEYOND</span>
          <span>HUMAN</span>
        </h1>

        <p class="echo-hero__copy">
          {{ workspaceName }} · {{ stats.total }} RECORDS IN THE LOCAL ARCHIVE.
          <span class="echo-hero__copy-zh">把今天的信号收进工作台；任务、笔记与文件都在本地。</span>
        </p>

        <div class="echo-stats">
          <div
            v-for="stat in statRows"
            :key="stat.label"
            class="echo-stat"
            :class="`is-${stat.tone}`"
          >
            <span class="echo-stat__label">{{ stat.label }}</span>
            <span class="echo-stat__value">{{ stat.value }}</span>
          </div>
        </div>

        <div class="echo-hero__actions">
          <RouterLink class="echo-button echo-button--primary" :to="modulePath('tasks')">
            INITIATE TASKS
            <ArrowUpRight :size="12" :stroke-width="1.8" />
          </RouterLink>
          <RouterLink class="echo-button" :to="modulePath('notes')">
            OPEN NOTES
          </RouterLink>
          <RouterLink class="echo-button echo-button--ghost" to="/modules">
            MODULE LIBRARY
          </RouterLink>
        </div>
      </div>

      <aside class="echo-hero__side">
        <div class="echo-coords">
          <div class="echo-coords__head">
            <span>COORDINATES</span>
            <span class="echo-coords__live">LIVE</span>
          </div>
          <dl class="echo-coords__list">
            <div><dt>WORKSPACE</dt><dd>{{ workspaceName.toUpperCase() }}</dd></div>
            <div><dt>OBJECT</dt><dd>PERSONAL / LOCAL</dd></div>
            <div><dt>THREAT</dt><dd class="is-accent">UNKNOWN</dd></div>
            <div><dt>PACKET</dt><dd>{{ clock.date.replace(/[^0-9]/g, '') }}-{{ stats.open }}</dd></div>
          </dl>
        </div>

        <div class="echo-signal">
          <div class="echo-signal__hazard" aria-hidden="true" />
          <span class="echo-kicker">PRIORITY / 01</span>
          <strong>FOCUS QUEUE</strong>
          <span class="echo-signal__count">{{ focusTasks.length }} SIGNALS</span>
          <span class="echo-signal__meta">
            {{ stats.overdue }} OVERDUE // {{ openTasks.length }} OPEN
          </span>
        </div>

        <div class="echo-orbit" aria-hidden="true">
          <span class="echo-orbit__ring echo-orbit__ring--a" />
          <span class="echo-orbit__ring echo-orbit__ring--b" />
          <span class="echo-orbit__core" />
          <span class="echo-orbit__blip" />
          <span class="echo-orbit__coord">ECHO-9 / 87%</span>
        </div>
      </aside>
    </section>

    <section class="echo-deck">
      <article class="echo-panel echo-panel--focus">
        <header class="echo-panel__head">
          <span class="echo-panel__name">TASK FOCUS</span>
          <span class="echo-panel__meta">{{ focusTasks.length }} PRIORITIES</span>
        </header>
        <ul v-if="focusTasks.length" class="echo-focus">
          <li v-for="(task, index) in focusTasks" :key="task.id" class="echo-focus__row">
            <span class="echo-focus__index">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="echo-focus__copy">
              <span class="echo-focus__title">{{ task.title }}</span>
              <span class="echo-focus__project">{{ projectTitle(task) }}</span>
            </span>
            <span class="echo-focus__due" :class="`is-${dueTone(task)}`">{{ dueText(task) }}</span>
          </li>
        </ul>
        <div v-else class="echo-empty">
          <span class="echo-empty__glyph" aria-hidden="true" />
          <strong>NO TRANSMISSION</strong>
          <span>No open tasks in active projects.</span>
        </div>
        <footer class="echo-panel__foot">
          <span>SIGNAL ORDER / OVERDUE → DUE DATE</span>
          <RouterLink :to="modulePath('tasks')">
            OPEN TASKS <ArrowUpRight :size="10" :stroke-width="1.8" />
          </RouterLink>
        </footer>
      </article>

      <article class="echo-panel echo-panel--modules">
        <header class="echo-panel__head">
          <span class="echo-panel__name">SYSTEM MODULES</span>
          <span class="echo-panel__meta">{{ moduleLinks.length }} ONLINE</span>
        </header>
        <div class="echo-modules">
          <RouterLink
            v-for="module in moduleLinks"
            :key="module.id"
            class="echo-module"
            :to="modulePath(module.id)"
          >
            <span class="echo-module__icon">
              <component :is="module.icon" :size="13" :stroke-width="1.4" />
            </span>
            <span class="echo-module__copy">
              <span class="echo-module__name">{{ module.name }}</span>
              <span class="echo-module__zh">{{ module.nameZh }}</span>
            </span>
            <span class="echo-module__state">READY</span>
          </RouterLink>
        </div>
        <footer class="echo-panel__foot">
          <RouterLink to="/modules">ALL MODULES</RouterLink>
          <span>{{ MODULES.length }} INSTALLED</span>
        </footer>
      </article>

      <article class="echo-panel echo-panel--telemetry">
        <header class="echo-panel__head">
          <span class="echo-panel__name">ARCHIVE</span>
          <span class="echo-panel__meta">INTEGRITY</span>
        </header>
        <div class="echo-telemetry">
          <span class="echo-telemetry__value">{{ stats.completion }}<small>%</small></span>
          <span class="echo-telemetry__label">COMPLETION</span>
          <div class="echo-meter" aria-hidden="true">
            <i v-for="(filled, index) in completionBars" :key="index" :class="{ 'is-on': filled }" />
          </div>
          <div class="echo-telemetry__rows">
            <div><span>DONE</span><strong>{{ stats.done }}</strong></div>
            <div><span>TOTAL</span><strong>{{ stats.total }}</strong></div>
            <div><span>OVERDUE</span><strong class="is-accent">{{ stats.overdue }}</strong></div>
          </div>
          <div class="echo-barcode" aria-hidden="true" />
        </div>
        <footer class="echo-panel__foot">
          <span>LOCAL / ENCRYPTED</span>
          <span class="echo-panel__signal">87%</span>
        </footer>
      </article>
    </section>

    <footer class="echo-foot">
      <span class="echo-foot__hazard" aria-hidden="true" />
      <span>FOR DITTO INTERNAL USE ONLY</span>
      <span class="echo-foot__sep">///</span>
      <span>DATA ENCRYPTED</span>
      <span class="echo-foot__spacer" />
      <span class="echo-foot__barcode" aria-hidden="true" />
      <span>{{ clock.time }} / {{ state.themeId.toUpperCase() }}.{{ state.mode.toUpperCase() }}</span>
    </footer>
  </section>
</template>

<style scoped>
.echo-dashboard {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  padding: 12px var(--page-pad) 10px;
  overflow: hidden;
  color: var(--text);
}

.echo-defs {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}

.echo-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  min-height: 22px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
  white-space: nowrap;
}

.echo-bar__identity,
.echo-bar__status {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.echo-bar__mark {
  width: 6px;
  height: 6px;
  background: var(--accent);
  box-shadow: 0 0 9px color-mix(in srgb, var(--accent) 55%, transparent);
}

.echo-bar__index,
.echo-bar__sep {
  color: var(--text-faint);
}

.echo-bar__title {
  color: var(--text);
}

.echo-bar__sub {
  color: var(--text-muted);
}

.echo-bar__clock {
  color: var(--text-soft);
}

.echo-live {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-soft);
}

.echo-live i {
  width: 4px;
  height: 4px;
  background: var(--accent);
  box-shadow: 0 0 7px color-mix(in srgb, var(--accent) 60%, transparent);
}

.echo-hero {
  position: relative;
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: minmax(0, 1fr) 318px;
  gap: 22px;
  padding: 18px 20px 16px;
  border: 1px solid var(--line);
  background:
    linear-gradient(180deg, rgb(233 228 219 / 2.6%), transparent 42%),
    var(--surface-sunken);
  overflow: hidden;
}

.echo-hero::before {
  position: absolute;
  top: 0;
  left: 0;
  width: 156px;
  height: 5px;
  background: repeating-linear-gradient(
    -45deg,
    var(--accent) 0 7px,
    var(--on-accent) 7px 14px
  );
  content: '';
}

.echo-hero__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.echo-hero__kicker {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 16px;
}

.echo-kicker {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  white-space: nowrap;
}

.echo-kicker--dim {
  color: var(--text-faint);
}

.echo-hero__rule {
  flex: 1;
  height: 1px;
  background: var(--line);
}

.echo-wave {
  width: 92px;
  height: 18px;
  flex: 0 0 auto;
  color: var(--accent);
  opacity: 0.85;
}

.echo-hero__title {
  margin: 12px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(76px, 8.8vw, 126px);
  font-weight: 400;
  line-height: 0.9;
  letter-spacing: -0.018em;
  text-transform: uppercase;
  filter: url(#echo-distress);
}

.echo-hero__title span {
  display: block;
}

.echo-hero__title span:last-child {
  text-shadow: -2px 0 0 color-mix(in srgb, var(--accent) 26%, transparent);
}

.echo-hero__copy {
  margin: 10px 0 0;
  max-width: 620px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 11px;
  line-height: 1.6;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.echo-hero__copy-zh {
  display: block;
  margin-top: 2px;
  color: var(--text-faint);
  font-size: 11px;
  letter-spacing: 0;
  text-transform: none;
}

.echo-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
  margin-top: 14px;
  border-top: 1px solid var(--line-soft);
}

.echo-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 12px 0 0;
  border-right: 1px solid var(--line-soft);
}

.echo-stat:last-child {
  border-right: 0;
}

.echo-stat__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.2em;
}

.echo-stat__value {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  line-height: 1;
  letter-spacing: 0.02em;
}

.echo-stat.is-accent .echo-stat__value {
  color: var(--accent);
}

.echo-stat.is-muted .echo-stat__value {
  color: var(--text-soft);
}

.echo-hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 14px;
}

.echo-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  transition:
    background-color 140ms var(--ease-out),
    border-color 140ms var(--ease-out),
    color 140ms var(--ease-out);
}

.echo-button:hover {
  border-color: var(--text-soft);
  background: rgb(233 228 219 / 5%);
  color: var(--text);
}

.echo-button--primary {
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.echo-button--primary:hover {
  border-color: var(--accent-fill-hover);
  background: var(--accent-fill-hover);
  color: var(--on-accent);
}

.echo-button--ghost {
  border-color: transparent;
  color: var(--text-muted);
}

.echo-button--ghost:hover {
  border-color: transparent;
  background: transparent;
  color: var(--text);
}

.echo-hero__side {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 8px;
  min-height: 0;
}

.echo-coords {
  border: 1px solid var(--line);
  background: rgb(233 228 219 / 2%);
  padding: 8px 10px 7px;
}

.echo-coords__head {
  display: flex;
  justify-content: space-between;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.2em;
}

.echo-coords__live {
  color: var(--accent);
}

.echo-coords__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 7px 0 0;
}

.echo-coords__list div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.echo-coords__list dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.15em;
}

.echo-coords__list dd {
  margin: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.echo-coords__list dd.is-accent {
  color: var(--accent);
}

.echo-signal {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 46%, var(--line));
  background:
    repeating-linear-gradient(
      45deg,
      color-mix(in srgb, var(--accent) 11%, transparent) 0 1px,
      transparent 1px 8px
    ),
    color-mix(in srgb, var(--accent) 9%, var(--surface-sunken));
}

.echo-signal__hazard {
  height: 5px;
  margin: -8px -10px 7px;
  background: repeating-linear-gradient(
    -45deg,
    var(--accent) 0 7px,
    var(--on-accent) 7px 14px
  );
}

.echo-signal strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.01em;
}

.echo-signal__count {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.16em;
}

.echo-signal__meta {
  margin-top: 2px;
  color: color-mix(in srgb, var(--accent) 58%, var(--text-faint));
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.echo-orbit {
  position: relative;
  min-height: 46px;
  border: 1px solid var(--line-soft);
  background:
    linear-gradient(var(--line-soft), var(--line-soft)) center / 1px 100% no-repeat,
    linear-gradient(var(--line-soft), var(--line-soft)) center / 100% 1px no-repeat,
    var(--surface-sunken);
  overflow: hidden;
}

.echo-orbit__ring {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 136px;
  height: 44px;
  border: 1px solid color-mix(in srgb, var(--text) 18%, transparent);
  border-radius: 50%;
  transform: translate(-50%, -50%) rotate(-22deg);
}

.echo-orbit__ring--b {
  width: 84px;
  height: 28px;
  border-color: color-mix(in srgb, var(--accent) 34%, transparent);
  transform: translate(-50%, -50%) rotate(-22deg);
}

.echo-orbit__core {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: radial-gradient(circle at 34% 30%, #45454c, #0b0b0e 70%);
  box-shadow:
    inset -4px -4px 8px #000,
    0 0 16px color-mix(in srgb, var(--accent) 12%, transparent);
  transform: translate(-50%, -50%);
}

.echo-orbit__blip {
  position: absolute;
  top: 32%;
  right: 22%;
  width: 4px;
  height: 4px;
  background: var(--accent);
  box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 60%, transparent);
}

.echo-orbit__coord {
  position: absolute;
  right: 7px;
  bottom: 5px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.16em;
}

.echo-deck {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) 250px;
  gap: 12px;
  min-height: 0;
}

.echo-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  background: var(--surface);
}

.echo-panel__head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 27px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.echo-panel__name {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-soft);
}

.echo-panel__name::before {
  width: 4px;
  height: 4px;
  background: var(--accent);
  content: '';
}

.echo-panel__meta {
  color: var(--text-faint);
}

.echo-panel__foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 24px;
  padding: 0 10px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.echo-panel__foot a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-muted);
}

.echo-panel__foot a:hover {
  color: var(--accent);
}

.echo-panel__signal {
  color: var(--accent);
}

.echo-focus {
  display: flex;
  flex: 1;
  flex-direction: column;
  margin: 0;
  padding: 0 10px;
  list-style: none;
  overflow: auto;
}

.echo-focus__row {
  display: grid;
  flex: 1;
  grid-template-columns: 20px minmax(0, 1fr) auto;
  gap: 7px;
  align-items: center;
  min-height: 0;
  padding: 5px 0;
  border-bottom: 1px solid var(--line-soft);
}

.echo-focus__row:last-child {
  border-bottom: 0;
}

.echo-focus__index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.echo-focus__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.echo-focus__title {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: 11px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.echo-focus__project {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.12em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.echo-focus__due {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  white-space: nowrap;
}

.echo-focus__due.is-accent {
  color: var(--accent);
}

.echo-focus__due.is-text {
  color: var(--text-soft);
}

.echo-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
  text-align: center;
  text-transform: uppercase;
}

.echo-empty__glyph {
  position: relative;
  width: 30px;
  height: 30px;
  margin-bottom: 3px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
}

.echo-empty__glyph::before,
.echo-empty__glyph::after {
  position: absolute;
  background: var(--line-strong);
  content: '';
}

.echo-empty__glyph::before {
  top: -5px;
  bottom: -5px;
  left: 50%;
  width: 1px;
}

.echo-empty__glyph::after {
  top: 50%;
  right: -5px;
  left: -5px;
  height: 1px;
}

.echo-empty strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.echo-modules {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  padding: 3px 8px;
  overflow: auto;
}

.echo-module {
  display: grid;
  flex: 1;
  grid-template-columns: 24px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  min-height: 0;
  padding: 3px 4px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
}

.echo-module:last-child {
  border-bottom: 0;
}

.echo-module:hover {
  background: color-mix(in srgb, var(--accent) 7%, transparent);
  color: var(--text);
}

.echo-module__icon {
  display: grid;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  place-items: center;
}

.echo-module:hover .echo-module__icon {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  color: var(--accent);
}

.echo-module__copy {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
}

.echo-module__name {
  color: var(--text-soft);
  font-size: 10.5px;
  line-height: 1.25;
}

.echo-module__zh {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.06em;
}

.echo-module__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.12em;
}

.echo-telemetry {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5px;
  padding: 10px 10px 8px;
  overflow: hidden;
}

.echo-telemetry__value {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 42px;
  line-height: 0.9;
  letter-spacing: 0.01em;
}

.echo-telemetry__value small {
  color: var(--text-muted);
  font-size: 16px;
}

.echo-telemetry__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.18em;
}

.echo-meter {
  display: flex;
  gap: 2px;
  margin-top: 2px;
}

.echo-meter i {
  height: 4px;
  flex: 1;
  background: rgb(233 228 219 / 10%);
}

.echo-meter i.is-on {
  background: var(--accent);
  box-shadow: 0 0 6px color-mix(in srgb, var(--accent) 42%, transparent);
}

.echo-telemetry__rows {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 3px;
}

.echo-telemetry__rows div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.echo-telemetry__rows strong {
  color: var(--text-soft);
  font-weight: 500;
}

.echo-telemetry__rows strong.is-accent {
  color: var(--accent);
}

.echo-barcode {
  height: 28px;
  margin-top: auto;
  background: repeating-linear-gradient(
    90deg,
    var(--text) 0 1px,
    transparent 1px 3px,
    var(--text) 3px 4px,
    transparent 4px 7px,
    var(--text) 7px 10px,
    transparent 10px 12px
  );
  opacity: 0.55;
}

.echo-foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 10px;
  min-height: 18px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.echo-foot__hazard {
  width: 72px;
  height: 5px;
  background: repeating-linear-gradient(
    -45deg,
    var(--accent) 0 6px,
    var(--on-accent) 6px 12px
  );
}

.echo-foot__sep {
  color: var(--accent);
}

.echo-foot__spacer {
  flex: 1;
}

.echo-foot__barcode {
  width: 92px;
  height: 9px;
  background: repeating-linear-gradient(
    90deg,
    var(--text-faint) 0 1px,
    transparent 1px 3px,
    var(--text-faint) 3px 4px,
    transparent 4px 8px
  );
}

@media (max-width: 1260px) {
  .echo-hero {
    grid-template-columns: minmax(0, 1fr) 286px;
    padding: 14px 16px 13px;
  }

  .echo-hero__title {
    font-size: clamp(74px, 8.6vw, 108px);
  }

  .echo-deck {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  }

  .echo-panel--telemetry {
    display: none;
  }
}

@media (max-width: 980px) {
  .echo-dashboard {
    padding: 10px 14px 8px;
  }

  .echo-bar__identity .echo-bar__sub,
  .echo-bar__status .echo-bar__sep:first-of-type,
  .echo-bar__status .echo-live {
    display: none;
  }

  .echo-hero {
    grid-template-columns: minmax(0, 1fr) 220px;
    gap: 14px;
  }

  .echo-hero__title {
    font-size: clamp(60px, 11vw, 92px);
  }

  .echo-hero__copy {
    font-size: 10px;
  }

  .echo-orbit {
    display: none;
  }

  .echo-hero__side {
    grid-template-rows: auto auto;
  }

  .echo-stat {
    padding-right: 7px;
  }

  .echo-stat__value {
    font-size: 23px;
  }
}

@media (max-height: 780px) {
  .echo-dashboard {
    gap: 8px;
    padding-top: 8px;
  }

  .echo-bar {
    padding-bottom: 5px;
  }

  .echo-hero {
    padding-top: 12px;
    padding-bottom: 10px;
  }

  .echo-hero__title {
    margin-top: 8px;
    font-size: clamp(64px, 7.4vw, 96px);
  }

  .echo-hero__copy-zh {
    display: none;
  }

  .echo-stats {
    margin-top: 9px;
  }

  .echo-stat__value {
    font-size: 23px;
  }

  .echo-hero__actions {
    margin-top: 9px;
  }

  .echo-button {
    height: 25px;
  }

  .echo-foot {
    display: none;
  }

  .echo-orbit {
    min-height: 34px;
  }
}
</style>
