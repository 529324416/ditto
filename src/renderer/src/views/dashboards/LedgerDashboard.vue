<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, ArrowUpRight, Search, SquareTerminal } from '@lucide/vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import DashboardTodoBriefWidget from './widgets/DashboardTodoBriefWidget.vue'
import { useClock } from '@renderer/composables/useClock'
import { useTodoStore } from '@renderer/features/todo/store'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { openCommandPalette } from '@renderer/stores/ui'
import { appMeta } from '@renderer/stores/appearance'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'

const router = useRouter()
const { clock } = useClock()
const { state, stats, activeProject, activeProjects, projectStats, setActiveProject, trashCount } =
  useTodoStore()
const { workspaceLabel } = useWorkspaceStore()
const { setMode } = useTodoBrowseMode()

const completion = computed(() => String(stats.value.completion).padStart(2, '0'))
const dueAlert = computed(() => stats.value.overdue > 0)
const activityTotal = computed(() => stats.value.activity.reduce((sum, count) => sum + count, 0))
const activityMax = computed(() => Math.max(1, ...stats.value.activity))
const activeDays = computed(() => stats.value.activity.filter((count) => count > 0).length)

const activityDays = computed(() =>
  stats.value.activity.map((count, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    return {
      count,
      label: new Intl.DateTimeFormat('en-GB', { weekday: 'narrow' }).format(date).toUpperCase(),
      date: new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date),
      day: String(date.getDate()).padStart(2, '0')
    }
  })
)

const openTaskCount = computed(() =>
  activeProject.value
    ? (projectStats.value.get(activeProject.value.id)?.open ?? 0)
    : stats.value.open
)

const portfolio = computed(() =>
  activeProjects.value
    .map((project) => {
      const metrics = projectStats.value.get(project.id)
      return {
        id: project.id,
        title: project.title,
        open: metrics?.open ?? 0,
        total: metrics?.total ?? 0,
        completion: metrics?.completion ?? 0
      }
    })
    .sort((left, right) => right.open - left.open || right.total - left.total)
    .slice(0, 5)
)

const modules = computed(() => MODULES.slice(0, 6))

const dotCells = computed(() =>
  Array.from({ length: 144 }, (_, index) => {
    const row = Math.floor(index / 18)
    const column = index % 18
    const lit = (column * 3 + row * 5) % 13 < 4
    const signal = (column === 13 && row > 2) || (row === 5 && column < 3)
    return { index, lit, signal }
  })
)

function openProject(projectId: string): void {
  setActiveProject(projectId)
  void router.push(modulePath('tasks'))
}

function goTasks(mode: 'edit' | 'stats' = 'edit'): void {
  if (mode === 'stats') setMode('stats')
  else setMode('edit')
  void router.push(modulePath('tasks'))
}

function openKanban(): void {
  setMode('kanban')
  void router.push(modulePath('tasks'))
}
</script>

<template>
  <section class="ld-dashboard">
    <header class="ld-mast">
      <div class="ld-brand">
        <svg class="ld-mark" viewBox="0 0 52 52" aria-hidden="true">
          <path d="M17 3h12L12 49H0z" />
          <path d="M43 3h9L35 49h-9z" opacity="0.46" />
          <path d="M30 3h6L19 49h-6z" opacity="0.2" />
        </svg>
        <div class="ld-brand__copy">
          <span class="ld-word">DITTO</span>
          <span class="ld-sub">PERSONAL OPERATING SYSTEM <i>/</i> LEDGER</span>
        </div>
      </div>

      <div class="ld-mast__meta">
        <div>
          <span>WORKSPACE</span>
          <strong>{{ workspaceLabel }}</strong>
        </div>
        <div>
          <span>LOCAL TIME</span>
          <strong class="is-tabular">{{ clock.time }}</strong>
        </div>
        <div>
          <span>DATE</span>
          <strong>{{ clock.weekday }} {{ clock.date }}</strong>
        </div>
        <div>
          <span>BUILD</span>
          <strong>V{{ appMeta.version }} / GEN.04</strong>
        </div>
      </div>
    </header>

    <div class="ld-grid">
      <section class="ld-hero">
        <div class="ld-eyebrow">
          <span class="ld-eyebrow__signal" />
          <span>TASK COMPLETION</span>
          <span class="ld-eyebrow__rule" />
          <span class="ld-eyebrow__muted">ACTIVE PROJECTS / {{ activeProjects.length }}</span>
        </div>

        <div class="ld-hero__main">
          <div class="ld-completion">
            <span class="ld-completion__number">{{ completion }}</span>
            <span class="ld-completion__unit">%</span>
          </div>

          <div class="ld-hero__side">
            <p class="ld-hero__line">
              CLOSED <b>{{ stats.done }}</b> <span>/</span> TOTAL <b>{{ stats.total }}</b>
            </p>
            <p class="ld-hero__line" :class="{ 'is-alert': dueAlert }">
              OPEN <b>{{ stats.open }}</b> <span>·</span> DUE TODAY <b>{{ stats.dueToday }}</b>
              <span>·</span> OVERDUE <b>{{ stats.overdue }}</b>
            </p>

            <div class="ld-week">
              <div
                v-for="(day, index) in activityDays"
                :key="day.date"
                class="ld-week__day"
                :class="{ 'is-today': index === activityDays.length - 1 }"
              >
                <span class="ld-week__bar">
                  <i :style="{ height: `${Math.max(8, Math.round((day.count / activityMax) * 100))}%` }" />
                </span>
                <span class="ld-week__label">{{ day.label }}</span>
              </div>
              <div class="ld-week__readout">
                <strong>{{ String(activityTotal).padStart(2, '0') }}</strong>
                <span>CLOSED<br />LAST 7D</span>
              </div>
            </div>
          </div>
        </div>

        <div class="ld-dotfield" aria-hidden="true">
          <i
            v-for="cell in dotCells"
            :key="cell.index"
            :class="{ 'is-lit': cell.lit, 'is-signal': cell.signal }"
          />
        </div>

        <footer class="ld-hero__foot">
          <span>ACTIVE PROJECT — {{ activeProject?.title ?? 'NO PROJECT YET' }}</span>
          <span class="ld-hero__foot-right">{{ openTaskCount }} OPEN TASKS</span>
        </footer>
      </section>

      <aside class="ld-profile">
        <header class="ld-profile__head">
          <span>PROFILE</span>
          <span class="ld-profile__id">[BISCUIT]</span>
        </header>

        <div class="ld-profile__ratio">
          <strong>{{ String(stats.open).padStart(2, '0') }}</strong>
          <span>/ {{ String(stats.total).padStart(2, '0') }}</span>
          <small>OPEN / TOTAL</small>
        </div>

        <dl class="ld-profile__rows">
          <div>
            <dt>WORKSPACE</dt>
            <dd>{{ workspaceLabel }}</dd>
          </div>
          <div>
            <dt>LOCAL USER</dt>
            <dd>BISCUIT / OWNER</dd>
          </div>
          <div>
            <dt>COLLECTIONS</dt>
            <dd>{{ state.collections.length }}</dd>
          </div>
          <div>
            <dt>TRASH</dt>
            <dd>{{ trashCount }}</dd>
          </div>
          <div>
            <dt>STORAGE</dt>
            <dd>LOCAL JSON</dd>
          </div>
        </dl>

        <div class="ld-profile__actions">
          <button type="button" class="ld-action ld-action--solid" @click="goTasks()">
            <ArrowRight :size="13" :stroke-width="1.8" />
            OPEN TASKS
          </button>
          <button type="button" class="ld-action" @click="openCommandPalette">
            <Search :size="13" :stroke-width="1.7" />
            COMMAND
          </button>
        </div>

        <footer class="ld-profile__foot">
          <span class="ld-profile__dot" />
          <span>SESSION HOLD / LOCAL FIRST</span>
        </footer>
      </aside>

      <section
        class="ld-log ld-log--brief"
        role="link"
        tabindex="0"
        aria-label="Open Today Brief in Kanban"
        @click="openKanban"
        @keydown.enter="openKanban"
        @keydown.space.prevent="openKanban"
      >
        <DashboardTodoBriefWidget variant="ledger" />
      </section>

      <section class="ld-index">
        <div class="ld-eyebrow">
          <span class="ld-eyebrow__signal" />
          <span>MODULE INDEX</span>
          <span class="ld-eyebrow__rule" />
          <span class="ld-eyebrow__muted">06</span>
        </div>

        <ul class="ld-list ld-list--index">
          <li v-for="(module, index) in modules" :key="module.id">
            <RouterLink :to="modulePath(module.id)" class="ld-row ld-row--module">
              <span class="ld-row__index">{{ String(index + 1).padStart(2, '0') }}</span>
              <component :is="module.icon" class="ld-row__icon" :size="13" :stroke-width="1.5" />
              <span class="ld-row__title">{{ module.name }}</span>
              <span class="ld-row__meta">{{ module.nameZh }}</span>
              <ArrowUpRight class="ld-row__arrow" :size="13" :stroke-width="1.6" />
            </RouterLink>
          </li>
        </ul>
      </section>

      <section class="ld-activity">
        <div class="ld-eyebrow">
          <span class="ld-eyebrow__signal" />
          <span>ACTIVITY</span>
          <span class="ld-eyebrow__rule" />
          <span class="ld-eyebrow__muted">{{ activeDays }} / 7 DAYS</span>
        </div>

        <div class="ld-activity__main">
          <strong>{{ String(activityTotal).padStart(2, '0') }}</strong>
          <span>COMPLETIONS<br />IN THE LAST 7 DAYS</span>
        </div>

        <div class="ld-activity__track">
          <span
            v-for="day in activityDays"
            :key="`a-${day.date}`"
            class="ld-activity__bar"
            :title="`${day.date}: ${day.count}`"
          >
            <i :style="{ height: `${Math.max(6, Math.round((day.count / activityMax) * 100))}%` }" />
          </span>
        </div>

        <footer class="ld-activity__foot">
          <span>WINDOW / 7D</span>
          <button type="button" class="ld-link" @click="goTasks('stats')">
            STATS <ArrowUpRight :size="12" :stroke-width="1.7" />
          </button>
        </footer>
      </section>

      <section class="ld-portfolio">
        <div class="ld-eyebrow">
          <span class="ld-eyebrow__signal" />
          <span>PORTFOLIO</span>
          <span class="ld-eyebrow__rule" />
          <span class="ld-eyebrow__muted">TOP {{ portfolio.length }}</span>
        </div>

        <ul v-if="portfolio.length" class="ld-portfolio__list">
          <li v-for="project in portfolio" :key="project.id">
            <button type="button" class="ld-portfolio__row" @click="openProject(project.id)">
              <span class="ld-portfolio__name">{{ project.title }}</span>
              <span class="ld-portfolio__track">
                <i :style="{ width: `${project.completion}%` }" />
              </span>
              <span class="ld-portfolio__value">{{ String(project.completion).padStart(2, '0') }}%</span>
              <span class="ld-portfolio__open">{{ project.open }} OPEN</span>
            </button>
          </li>
        </ul>
        <p v-else class="ld-empty">NO PROJECT YET. START WITH ONE.</p>
      </section>

      <section class="ld-system">
        <div class="ld-eyebrow">
          <span class="ld-eyebrow__signal" />
          <span>SYSTEM REPORT</span>
          <span class="ld-eyebrow__rule" />
          <span class="ld-eyebrow__muted">LIVE</span>
        </div>

        <dl class="ld-system__rows">
          <div><dt>APP</dt><dd>DITTO V{{ appMeta.version }}</dd></div>
          <div><dt>ELECTRON</dt><dd>{{ appMeta.electron }}</dd></div>
          <div><dt>THEME</dt><dd>LEDGER.DARK</dd></div>
          <div><dt>STORAGE</dt><dd>WORKSPACE / JSON</dd></div>
          <div><dt>TELEMETRY</dt><dd class="is-signal">DISABLED</dd></div>
        </dl>

        <footer class="ld-system__foot">
          <SquareTerminal :size="12" :stroke-width="1.5" />
          <span>LOCAL FIRST / NO CLOUD REQUIRED</span>
        </footer>
      </section>
    </div>

    <footer class="ld-foot">
      <span>DITTO / LEDGER / {{ clock.isoDate }}</span>
      <span class="ld-foot__center">ALL SYSTEMS NOMINAL</span>
      <span>CTRL K — COMMAND PALETTE</span>
    </footer>
  </section>
</template>

<style scoped>
.ld-dashboard {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  min-height: 0;
  padding: 22px 26px 14px;
  overflow: auto;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
}

/* Masthead --------------------------------------------------------------- */

.ld-mast {
  display: flex;
  flex: 0 0 auto;
  gap: 28px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--ld-hair-soft);
}

.ld-brand {
  display: flex;
  gap: 18px;
  align-items: center;
  min-width: 0;
}

.ld-mark {
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  color: var(--text);
}

.ld-brand__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ld-word {
  font-family: var(--font-display);
  font-size: clamp(38px, 4.2vw, 56px);
  font-weight: 500;
  letter-spacing: 0.2em;
  line-height: 0.8;
}

.ld-sub {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.16em;
}

.ld-sub i {
  color: var(--ld-signal);
  font-style: normal;
  padding: 0 4px;
}

.ld-mast__meta {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(4, auto);
  gap: 0 26px;
}

.ld-mast__meta div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding-left: 12px;
  border-left: 1px solid var(--ld-hair-soft);
}

.ld-mast__meta span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.16em;
}

.ld-mast__meta strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.is-tabular {
  font-variant-numeric: tabular-nums;
}

/* Grid ------------------------------------------------------------------- */

.ld-grid {
  display: grid;
  flex: 1 1 0;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 0.78fr);
  gap: 18px 22px;
  min-height: 0;
}

.ld-hero {
  position: relative;
  display: flex;
  flex-direction: column;
  grid-column: 1 / 9;
  grid-row: 1 / 2;
  min-width: 0;
  padding: 2px 0 0;
  overflow: hidden;
}

.ld-eyebrow {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  min-width: 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.18em;
  white-space: nowrap;
}

.ld-eyebrow__signal {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--ld-signal);
}

.ld-eyebrow__rule {
  flex: 1;
  height: 1px;
  background: var(--ld-hair-soft);
}

.ld-eyebrow__muted {
  color: var(--text-faint);
}

.ld-hero__main {
  display: flex;
  flex: 1;
  gap: 34px;
  align-items: flex-end;
  min-height: 0;
  padding-top: 10px;
}

.ld-completion {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  color: var(--text);
  font-family: var(--font-display);
  line-height: 0.74;
}

.ld-completion__number {
  font-size: clamp(96px, 11.4vw, 158px);
  font-weight: 500;
  letter-spacing: -0.075em;
  font-variant-numeric: tabular-nums;
}

.ld-completion__unit {
  margin-top: 0.2em;
  margin-left: 8px;
  color: var(--ld-signal);
  font-family: var(--font-mono);
  font-size: clamp(18px, 2vw, 28px);
  letter-spacing: 0;
}

.ld-hero__side {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding-bottom: 11px;
}

.ld-hero__line {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.ld-hero__line b {
  color: var(--text);
  font-weight: 500;
}

.ld-hero__line span {
  color: var(--text-faint);
}

.ld-hero__line.is-alert b:last-of-type {
  color: var(--ld-signal);
}

.ld-week {
  display: flex;
  gap: 7px;
  align-items: flex-end;
  height: 66px;
  margin-top: 10px;
}

.ld-week__day {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  width: 18px;
}

.ld-week__bar {
  display: flex;
  align-items: flex-end;
  width: 100%;
  height: 42px;
  background: var(--ld-hair-soft);
}

.ld-week__bar i {
  display: block;
  width: 100%;
  background: var(--text-soft);
  opacity: 0.6;
}

.ld-week__day.is-today .ld-week__bar i {
  background: var(--ld-signal);
  opacity: 1;
}

.ld-week__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.ld-week__readout {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-left: 7px;
  padding-left: 12px;
  border-left: 1px solid var(--ld-hair-soft);
}

.ld-week__readout strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 26px;
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1;
}

.ld-week__readout span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
  line-height: 1.5;
}

.ld-dotfield {
  position: absolute;
  right: -8px;
  bottom: 34px;
  display: grid;
  grid-template-columns: repeat(18, 3px);
  gap: 8px;
  opacity: 0.6;
  pointer-events: none;
  mask-image: linear-gradient(90deg, transparent, #000 34%, #000);
}

.ld-dotfield i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--text);
  opacity: 0.12;
}

.ld-dotfield i.is-lit {
  opacity: 0.5;
}

.ld-dotfield i.is-signal {
  background: var(--ld-signal);
  opacity: 1;
}

.ld-hero__foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px solid var(--ld-hair-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
}

.ld-hero__foot-right {
  color: var(--text-muted);
}

/* Profile panel ---------------------------------------------------------- */

.ld-profile {
  display: flex;
  flex-direction: column;
  grid-column: 9 / 13;
  grid-row: 1 / 3;
  min-width: 0;
  padding: 20px 22px 16px;
  border-radius: 18px;
  background: var(--ld-panel-strong);
  color: var(--ld-ink);
  box-shadow: 0 24px 60px rgb(0 0 0 / 28%);
}

.ld-profile__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 14px;
  border-bottom: 1px solid rgb(255 253 227 / 18%);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.18em;
}

.ld-profile__id {
  color: rgb(255 253 227 / 64%);
}

.ld-profile__ratio {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 19px 0 4px;
}

.ld-profile__ratio strong {
  font-family: var(--font-display);
  font-size: clamp(54px, 5vw, 76px);
  font-weight: 500;
  letter-spacing: -0.06em;
  line-height: 0.82;
  font-variant-numeric: tabular-nums;
}

.ld-profile__ratio span {
  color: rgb(255 253 227 / 52%);
  font-family: var(--font-mono);
  font-size: 12px;
}

.ld-profile__ratio small {
  margin-left: auto;
  color: rgb(255 253 227 / 48%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.ld-profile__rows {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0;
  margin: 14px 0 0;
  min-height: 0;
}

.ld-profile__rows div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid rgb(255 253 227 / 12%);
}

.ld-profile__rows dt {
  color: rgb(255 253 227 / 48%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.14em;
}

.ld-profile__rows dd {
  max-width: 62%;
  margin: 0;
  overflow: hidden;
  color: var(--ld-ink);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ld-profile__actions {
  display: flex;
  gap: 8px;
  padding-top: 14px;
}

.ld-action {
  display: flex;
  flex: 1;
  gap: 7px;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 10px;
  border: 1px solid rgb(255 253 227 / 34%);
  border-radius: 10px;
  background: transparent;
  color: var(--ld-ink);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
  white-space: nowrap;
  transition:
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}

.ld-action:hover {
  border-color: var(--ld-ink);
  background: rgb(255 253 227 / 8%);
}

.ld-action--solid {
  border-color: var(--ld-signal);
  background: var(--ld-signal);
}

.ld-action--solid:hover {
  border-color: var(--accent-fill-hover);
  background: var(--accent-fill-hover);
}

.ld-profile__foot {
  display: flex;
  gap: 7px;
  align-items: center;
  padding-top: 13px;
  color: rgb(255 253 227 / 46%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.ld-profile__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--ld-signal);
}

/* Task log / module index ------------------------------------------------ */

.ld-log {
  display: flex;
  flex-direction: column;
  grid-column: 1 / 6;
  grid-row: 2 / 3;
  min-width: 0;
  padding-top: 3px;
}

.ld-log--brief {
  cursor: pointer;
}

.ld-log--brief:focus-visible {
  outline: 1px solid var(--ld-signal);
  outline-offset: 4px;
}

.ld-log--brief :deep(.dashboard-brief) {
  height: 100%;
  gap: 6px;
  padding: 0;
}

.ld-log--brief :deep(.dashboard-brief__headline) {
  font-size: clamp(16px, 1.4vw, 20px);
}

.ld-log__project {
  display: flex;
  gap: 16px;
  align-items: baseline;
  justify-content: space-between;
  padding: 12px 0 10px;
  border-bottom: 1px solid var(--ld-hair-soft);
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(18px, 1.7vw, 23px);
  font-weight: 500;
  letter-spacing: -0.02em;
}

.ld-link {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
  transition: color 150ms var(--ease-out);
}

.ld-link:hover {
  color: var(--text);
}

.ld-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  margin: 0;
  padding: 0;
  min-height: 0;
  overflow: hidden;
  list-style: none;
}

.ld-list li {
  min-height: 0;
}

.ld-row {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  min-height: 34px;
  padding: 0 2px;
  border: 0;
  border-bottom: 1px solid var(--ld-hair-soft);
  background: transparent;
  color: var(--text);
  text-align: left;
  transition: background-color 140ms var(--ease-out);
}

.ld-row:hover {
  background: var(--surface);
}

.ld-row__index {
  flex: 0 0 auto;
  width: 20px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.ld-row__title {
  flex: 1;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 12px;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ld-row__meta {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.ld-row__priority {
  color: var(--ld-signal);
}

.ld-row__due.is-overdue {
  color: var(--ld-signal);
}

.ld-row__arrow {
  flex: 0 0 auto;
  color: var(--text-faint);
  opacity: 0;
  transition: opacity 140ms var(--ease-out);
}

.ld-row:hover .ld-row__arrow {
  opacity: 1;
}

.ld-empty {
  margin: 0;
  padding: 22px 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.14em;
}

.ld-index {
  display: flex;
  flex-direction: column;
  grid-column: 6 / 9;
  grid-row: 2 / 3;
  min-width: 0;
  padding-top: 3px;
}

.ld-list--index {
  padding-top: 9px;
}

.ld-row--module {
  min-height: 34px;
}

.ld-row__icon {
  flex: 0 0 auto;
  color: var(--text-muted);
}

.ld-row--module .ld-row__title {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.ld-row--module .ld-row__meta {
  font-family: var(--font-body);
  font-size: 9px;
  letter-spacing: 0;
}

/* Activity / portfolio / system ----------------------------------------- */

.ld-activity {
  display: flex;
  flex-direction: column;
  grid-column: 1 / 5;
  grid-row: 3 / 4;
  min-width: 0;
  padding-top: 3px;
}

.ld-activity__main {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px 0 11px;
}

.ld-activity__main strong {
  font-family: var(--font-display);
  font-size: clamp(42px, 3.8vw, 54px);
  font-weight: 500;
  letter-spacing: -0.06em;
  line-height: 0.86;
  font-variant-numeric: tabular-nums;
}

.ld-activity__main span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
  line-height: 1.5;
}

.ld-activity__track {
  display: flex;
  flex: 1;
  gap: 6px;
  align-items: flex-end;
  min-height: 38px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--ld-hair-soft);
}

.ld-activity__bar {
  display: flex;
  flex: 1;
  align-items: flex-end;
  height: 38px;
  background: var(--ld-hair-soft);
}

.ld-activity__bar i {
  display: block;
  width: 100%;
  background: var(--text-soft);
  opacity: 0.5;
}

.ld-activity__bar:last-child i {
  background: var(--ld-signal);
  opacity: 1;
}

.ld-activity__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 9px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.ld-activity__foot .ld-link {
  border: 0;
  background: transparent;
}

.ld-portfolio {
  display: flex;
  flex-direction: column;
  grid-column: 5 / 9;
  grid-row: 3 / 4;
  min-width: 0;
  padding-top: 3px;
}

.ld-portfolio__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  margin: 0;
  padding: 4px 0 0;
  min-height: 0;
  list-style: none;
}

.ld-portfolio__row {
  display: flex;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-height: 27px;
  padding: 0 2px;
  border: 0;
  border-bottom: 1px solid var(--ld-hair-soft);
  background: transparent;
  color: var(--text);
  text-align: left;
  transition: background-color 140ms var(--ease-out);
}

.ld-portfolio__row:hover {
  background: var(--surface);
}

.ld-portfolio__name {
  flex: 0 1 38%;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ld-portfolio__track {
  flex: 1;
  height: 3px;
  background: var(--ld-hair-soft);
}

.ld-portfolio__track i {
  display: block;
  height: 100%;
  background: var(--text-soft);
}

.ld-portfolio__row:hover .ld-portfolio__track i {
  background: var(--ld-signal);
}

.ld-portfolio__value {
  flex: 0 0 auto;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  font-variant-numeric: tabular-nums;
}

.ld-portfolio__open {
  flex: 0 0 46px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  text-align: right;
  white-space: nowrap;
}

.ld-system {
  display: flex;
  flex-direction: column;
  grid-column: 9 / 13;
  grid-row: 3 / 4;
  min-width: 0;
  padding-top: 3px;
}

.ld-system__rows {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  margin: 0;
  padding: 4px 0 0;
  min-height: 0;
}

.ld-system__rows div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--ld-hair-soft);
}

.ld-system__rows dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.ld-system__rows dd {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.ld-system__rows dd.is-signal {
  color: var(--ld-signal);
}

.ld-system__foot {
  display: flex;
  gap: 7px;
  align-items: center;
  padding-top: 9px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

/* Page footer ------------------------------------------------------------ */

.ld-foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--ld-hair-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.14em;
}

.ld-foot__center {
  color: var(--text-muted);
}

@media (max-width: 1320px) {
  .ld-mast__meta {
    gap: 0 16px;
  }

  .ld-dotfield {
    display: none;
  }

  .ld-hero__main {
    gap: 24px;
  }

  .ld-grid {
    gap: 16px 18px;
  }
}

@media (max-width: 1120px) {
  .ld-dashboard {
    padding: 18px 20px 12px;
  }

  .ld-mast {
    align-items: center;
  }

  .ld-mast__meta div:nth-child(1),
  .ld-mast__meta div:nth-child(4) {
    display: none;
  }

  .ld-word {
    font-size: 36px;
  }

  .ld-grid {
    grid-template-rows: minmax(220px, 1.1fr) minmax(196px, 1fr) minmax(150px, 0.76fr);
    min-height: 598px;
  }

  .ld-week__readout {
    display: none;
  }

  .ld-profile {
    padding: 16px 18px 14px;
  }

  .ld-profile__ratio strong {
    font-size: 50px;
  }

  .ld-row--module .ld-row__meta {
    display: none;
  }
}

@media (max-height: 760px) {
  .ld-profile__rows div {
    padding: 7px 0;
  }

  .ld-profile__ratio {
    padding-top: 14px;
  }

  .ld-activity__main {
    padding: 10px 0 8px;
  }

  .ld-system__rows div {
    padding: 4px 0;
  }
}

@media (max-height: 880px) {
  .ld-dashboard {
    gap: 14px;
  }

  .ld-grid {
    flex: 0 0 auto;
    grid-template-rows: 230px 200px 160px;
  }
}

@media (max-height: 760px) {
  .ld-grid {
    grid-template-rows: 208px 178px 144px;
    gap: 12px 16px;
  }

  .ld-mast {
    padding-bottom: 10px;
  }

  .ld-profile {
    padding: 16px 18px 13px;
  }

  .ld-profile__rows div {
    padding: 7px 0;
  }

  .ld-system__rows div {
    padding: 4px 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ld-dashboard * {
    transition-duration: 0.01ms !important;
  }
}
</style>
