<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowUpRight, Crosshair, Settings } from '@lucide/vue'
import TechwearPanel from '@renderer/components/TechwearPanel.vue'
import DashboardTodoBriefWidget from './widgets/DashboardTodoBriefWidget.vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useTodoStore } from '@renderer/features/todo/store'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTechwearBackdrop } from '@renderer/stores/techwear-backdrop'

const router = useRouter()
const todo = useTodoStore()
const { setMode } = useTodoBrowseMode()
const { hasBackdrop, backdropStyle } = useTechwearBackdrop()

const stats = todo.stats
const modules = MODULES.slice(0, 6)

const projectRows = computed(() =>
  todo.activeProjects.value.slice(0, 3).map((project) => {
    const score = todo.projectStats.value.get(project.id)
    return {
      id: project.id,
      title: project.title,
      open: score?.open ?? 0,
      done: score?.done ?? 0,
      total: score?.total ?? 0,
      completion: score?.completion ?? 0
    }
  })
)

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function openTasks(): void {
  setMode('kanban')
  void router.push(modulePath('tasks'))
}

</script>

<template>
  <section
    class="tw-dashboard"
    :class="{ 'has-custom-backdrop': hasBackdrop }"
    :style="backdropStyle"
  >
    <header class="tw-dash__bar">
      <div class="tw-dash__brand">
        <span class="tw-dash__mark" aria-hidden="true">
          <Crosshair :size="14" :stroke-width="1.7" />
        </span>
        <span class="tw-dash__brand-copy">
          <strong>FIELD OPERATIONS</strong>
          <small>SECTOR 05 / TACTICAL DECK</small>
        </span>
        <span class="tw-dash__sector">
          <span>GEN.05</span>
          <span>READY</span>
        </span>
      </div>

      <div class="tw-dash__telemetry">
        <span class="tw-dash__signal"><i /> LOCAL / ONLINE</span>
        <span class="tw-dash__data">LOCAL SESSION {{ pad(stats.open) }} OPEN</span>

        <button
          type="button"
          class="tw-dash__button"
          title="Settings"
          aria-label="Settings"
          @click="router.push('/settings')"
        >
          <Settings :size="12" :stroke-width="1.6" />
        </button>
      </div>
    </header>

    <div class="tw-dash__body">
      <TechwearPanel class="tw-hero" detail="signature">
        <div class="tw-hero__content">
          <div class="tw-hero__field" aria-hidden="true">
            <span class="tw-cross tw-cross--tl" />
            <span class="tw-cross tw-cross--br" />
            <span class="tw-ring tw-ring--a" />
            <span class="tw-ring tw-ring--b" />
            <span class="tw-barcode" />
            <span class="tw-hazard" />
            <span class="tw-hero__index">05</span>
          </div>

          <div class="tw-hero__main">
            <span class="tw-kicker">
              <span>OPERATIONS</span>
              <i />
              <span>NO SIGNAL / READY</span>
            </span>
            <h1>OPERATE <em>WITH INTENT.</em></h1>
            <p class="tw-hero__copy">机动工作台已就绪，注意力交给最重要的一件事。</p>

            <div class="tw-hero__bottom">
              <div class="tw-hero__stats">
                <div>
                  <span>OPEN</span>
                  <strong>{{ pad(stats.open) }}</strong>
                  <small>ACTIVE LOAD</small>
                </div>
                <div>
                  <span>DONE</span>
                  <strong>{{ pad(stats.done) }}</strong>
                  <small>COMPLETED</small>
                </div>
                <div>
                  <span>DUE</span>
                  <strong>{{ pad(stats.dueToday) }}</strong>
                  <small>TODAY</small>
                </div>
                <div :class="{ 'is-alert': stats.overdue > 0 }">
                  <span>OVERDUE</span>
                  <strong>{{ pad(stats.overdue) }}</strong>
                  <small>SIGNAL</small>
                </div>
              </div>

              <div class="tw-hero__actions">
                <button type="button" class="tw-primary" @click="openTasks">
                  ENTER TASKS
                  <ArrowUpRight :size="13" :stroke-width="1.8" />
                </button>
                <RouterLink class="tw-ghost" to="/modules">
                  MODULE LIBRARY
                  <ArrowUpRight :size="12" :stroke-width="1.7" />
                </RouterLink>
              </div>
            </div>
          </div>

          <div class="tw-hero__rail" aria-hidden="true">
            <span>01</span><span>05</span><span>GRM</span><span>OPS</span>
          </div>
        </div>
      </TechwearPanel>

      <div class="tw-dash__side">
        <section class="tw-brief">
          <div class="tw-brief__content">
            <header class="tw-brief__head">
              <div>
                <span class="tw-kicker">DAILY BRIEF / AI</span>
                <strong>OPERATOR LOG</strong>
              </div>
              <span class="tw-brief__status">SECTOR 05</span>
            </header>
            <DashboardTodoBriefWidget variant="techwear" />
          </div>
        </section>

        <section class="tw-projects">
          <div class="tw-projects__content">
            <header class="tw-panel-head">
              <span class="tw-kicker">PROJECT INDEX</span>
              <RouterLink to="/module/tasks">ALL <ArrowUpRight :size="11" :stroke-width="1.7" /></RouterLink>
            </header>

            <div v-if="projectRows.length" class="tw-projects__list">
              <button
                v-for="project in projectRows"
                :key="project.id"
                type="button"
                class="tw-project"
                @click="openTasks"
              >
                <span class="tw-project__copy">
                  <strong>{{ project.title }}</strong>
                  <small>{{ pad(project.done) }} / {{ pad(project.total) }} COMPLETE</small>
                </span>
                <span class="tw-project__value">{{ project.completion }}%</span>
              </button>
            </div>
            <p v-else class="tw-projects__empty">NO ACTIVE PROJECT / START ONE IN TASKS</p>
          </div>
        </section>
      </div>
    </div>

    <TechwearPanel class="tw-dash__dock" tone="ink" detail="plain">
      <div class="tw-dock__content" role="contentinfo">
        <span class="tw-dock__label">MODULE BAY</span>
        <RouterLink
          v-for="(module, index) in modules"
          :key="module.id"
          class="tw-dock__item"
          :to="modulePath(module.id)"
        >
          <span class="tw-dock__index">{{ pad(index + 1) }}</span>
          <span class="tw-dock__icon">
            <component :is="module.icon" :size="14" :stroke-width="1.4" />
          </span>
          <span class="tw-dock__copy">
            <strong>{{ module.name }}</strong>
            <small>{{ module.nameZh }}</small>
          </span>
          <ArrowUpRight class="tw-dock__arrow" :size="12" :stroke-width="1.6" />
        </RouterLink>
        <span class="tw-dock__state"><i /> ALL LOCAL</span>
      </div>
    </TechwearPanel>
  </section>
</template>

<style scoped>
.tw-dashboard {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
  padding: 12px var(--page-pad) 15px;
  overflow: hidden;
  background: #050505;
  color: var(--text);
}

.tw-dashboard::before {
  position: absolute;
  inset: 0;
  z-index: 0;
  background-image:
    linear-gradient(rgba(0, 0, 0, 0.82), rgba(0, 0, 0, 0.94)),
    var(--tw-wallpaper, none);
  background-position: center;
  background-size: cover;
  filter: grayscale(1) brightness(0.6);
  opacity: 0.45;
  content: '';
  pointer-events: none;
}

.tw-dashboard.has-custom-backdrop::before {
  background-image: var(--tw-custom-backdrop);
  filter: none;
  opacity: 1;
}

.tw-dashboard.has-custom-backdrop::after {
  display: none;
}

.tw-dashboard::after {
  position: absolute;
  inset: 0;
  z-index: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.032) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.032) 1px, transparent 1px);
  background-size: 96px 96px;
  mask-image: linear-gradient(to bottom, #000, transparent 88%);
  content: '';
  pointer-events: none;
}

.tw-dash__bar,
.tw-dash__body,
.tw-dash__dock {
  position: relative;
  z-index: 1;
}

.tw-dash__bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  min-height: 34px;
  border-bottom: 1px solid var(--tw-hair);
}

.tw-dash__brand {
  display: flex;
  gap: 9px;
  align-items: center;
  min-width: 0;
}

.tw-dash__mark {
  display: grid;
  width: 26px;
  height: 26px;
  border: 1px solid rgb(255 255 255 / 22%);
  border-radius: 2px;
  background: rgb(255 255 255 / 5%);
  color: var(--text-soft);
  place-items: center;
}

.tw-dash__brand-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.tw-dash__brand-copy strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 13px;
  letter-spacing: 0.2em;
  line-height: 1;
}

.tw-dash__brand-copy small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.12em;
}

.tw-dash__sector {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-left: 6px;
  padding: 4px 8px;
  border: 1px solid rgb(255 255 255 / 14%);
  border-radius: 2px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.tw-dash__sector span + span {
  padding-left: 6px;
  border-left: 1px solid rgb(255 255 255 / 14%);
  color: var(--text-faint);
}

.tw-dash__telemetry {
  display: flex;
  gap: 11px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.tw-dash__signal {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
}

.tw-dash__signal i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-soft);
}

.tw-dash__data {
  color: var(--text-faint);
}

.tw-dash__clock {
  padding-left: 11px;
  border-left: 1px solid var(--tw-hair);
  color: var(--text);
  font-size: 9px;
}

.tw-dash__button {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  height: 27px;
  padding: 0 9px;
  border: 1px solid var(--tw-hair);
  border-radius: 2px;
  background: rgb(255 255 255 / 4%);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
  transition:
    border-color 150ms var(--ease-out),
    color 150ms var(--ease-out),
    background-color 150ms var(--ease-out);
}

.tw-dash__button:hover:not(:disabled) {
  border-color: rgb(255 255 255 / 22%);
  background: rgb(255 255 255 / 4%);
  color: var(--text);
}

.tw-dash__button:disabled {
  cursor: wait;
  opacity: 0.5;
}

.tw-dash__body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1.55fr) minmax(330px, 0.82fr);
  gap: 10px;
  min-height: 0;
}

.tw-hero,
.tw-brief,
.tw-projects {
  min-height: 0;
  background: transparent;
}

.tw-hero {
  align-self: start;
  justify-self: start;
  width: min(100%, 660px);
  height: 200px;
}

.tw-dash__side {
  text-shadow:
    0 1px 4px rgb(0 0 0 / 90%),
    0 0 14px rgb(0 0 0 / 75%);
}

.tw-hero__content {
  position: relative;
  display: flex;
  height: 100%;
  padding: 40px 44px 28px 56px;
  overflow: hidden;
}

.tw-hero__field {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.tw-cross {
  position: absolute;
  width: 24px;
  height: 24px;
  border-color: rgb(255 255 255 / 22%);
  border-style: solid;
}

.tw-cross--tl {
  top: 18px;
  left: 18px;
  border-width: 1px 0 0 1px;
}

.tw-cross--br {
  right: 18px;
  bottom: 18px;
  border-width: 0 1px 1px 0;
}

.tw-ring {
  position: absolute;
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 50%;
}

.tw-ring--a {
  top: -110px;
  right: -80px;
  width: 390px;
  height: 390px;
}

.tw-ring--b {
  top: -54px;
  right: -24px;
  width: 278px;
  height: 278px;
  border-style: dashed;
}

.tw-barcode {
  position: absolute;
  right: 24px;
  bottom: 22px;
  width: 130px;
  height: 24px;
  background: repeating-linear-gradient(
    90deg,
    rgb(255 255 255 / 36%) 0 2px,
    transparent 2px 5px,
    rgb(255 255 255 / 22%) 5px 6px,
    transparent 6px 11px
  );
  opacity: 0.45;
}

.tw-hazard {
  position: absolute;
  top: 72px;
  right: 24px;
  width: 108px;
  height: 7px;
  background: repeating-linear-gradient(
    115deg,
    rgb(255 255 255 / 42%) 0 5px,
    transparent 5px 11px
  );
  opacity: 0.5;
}

.tw-hero__index {
  position: absolute;
  right: 18px;
  bottom: -34px;
  color: transparent;
  font-family: var(--font-display);
  font-size: 220px;
  font-weight: 700;
  letter-spacing: -0.12em;
  line-height: 1;
  opacity: 0.1;
  -webkit-text-stroke: 1px rgb(255 255 255 / 40%);
}

.tw-hero__main {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  max-width: 680px;
}

.tw-kicker {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.16em;
}

.tw-kicker i {
  width: 22px;
  height: 1px;
  background: currentColor;
  opacity: 0.6;
}

.tw-hero h1 {
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(26px, 2.6vw, 36px);
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1;
  text-transform: uppercase;
  white-space: nowrap;
  text-shadow: 0 18px 60px rgb(0 0 0 / 35%);
}

.tw-hero h1 em {
  color: var(--text);
  font-style: normal;
}

.tw-hero__copy {
  max-width: 360px;
  margin: 7px 0 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.5;
  text-shadow: 0 1px 10px rgb(0 0 0 / 55%);
}

.tw-hero__bottom {
  display: flex;
  gap: 22px;
  align-items: center;
  margin-top: 16px;
}

.tw-hero__stats {
  display: flex;
  flex: 1;
  flex-wrap: nowrap;
  gap: 12px;
  align-items: center;
  min-width: 0;
  padding-top: 0;
}

.tw-hero__stats div {
  display: flex;
  flex: 0 0 auto;
  flex-direction: row;
  gap: 4px;
  align-items: baseline;
  min-width: 0;
  padding-left: 10px;
  border-left: 1px solid rgb(255 255 255 / 8%);
}

.tw-hero__stats div:first-child {
  padding-left: 0;
  border-left: 0;
}

.tw-hero__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.tw-hero__stats strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.04em;
  line-height: 1;
}

.tw-hero__stats small {
  display: none;
}

.tw-hero__stats div.is-alert strong {
  color: #ff8b78;
}

.tw-hero__actions {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
  align-items: center;
  margin-top: 0;
}

.tw-primary,
.tw-ghost {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  height: 28px;
  padding: 0 9px;
  border-radius: 2px;
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.tw-primary {
  border: 1px solid #ccff00;
  background: #ccff00;
  color: #090b04;
  font-weight: 600;
  box-shadow: none;
}

.tw-primary:hover {
  background: #e6ff66;
}

.tw-ghost {
  border: 1px solid var(--tw-hair);
  background: rgb(255 255 255 / 4%);
  color: var(--text-soft);
}

.tw-ghost:hover {
  border-color: rgb(255 255 255 / 20%);
  color: var(--text);
}

.tw-hero__rail {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
  justify-content: flex-end;
  width: 36px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.12em;
  writing-mode: vertical-rl;
}

.tw-dash__side {
  display: grid;
  grid-template-rows: minmax(0, 1.35fr) minmax(0, 0.9fr);
  gap: 10px;
  min-height: 0;
}

.tw-brief__content {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 0;
  overflow: visible;
}

.tw-brief__head {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgb(255 255 255 / 8%);
}

.tw-brief__head strong {
  display: block;
  margin-top: 3px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 15px;
  letter-spacing: 0.02em;
}

.tw-brief__status {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.tw-projects__content {
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: visible;
}

.tw-panel-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 7px;
  border-bottom: 1px solid rgb(255 255 255 / 8%);
}

.tw-panel-head a {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.tw-projects__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-height: 0;
  padding-top: 5px;
  overflow: hidden;
}

.tw-project {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  min-height: 30px;
  padding: 4px 0;
  border: 0;
  color: var(--text);
  text-align: left;
  transition: color 150ms var(--ease-out);
}

.tw-project:hover {
  color: #ffffff;
}

.tw-project__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.tw-project__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tw-project__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tw-project__value {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 8px;
}

.tw-projects__empty {
  margin: 16px 0 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.tw-dash__dock {
  flex: 0 0 auto;
  min-width: 0;
  height: 54px;
}

.tw-dock__content {
  display: flex;
  gap: 0;
  align-items: center;
  width: 100%;
  height: 100%;
  padding: 0 18px;
}

.tw-dock__label {
  flex: 0 0 auto;
  padding-right: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.14em;
  writing-mode: vertical-rl;
}

.tw-dock__item {
  display: flex;
  flex: 1;
  gap: 8px;
  align-items: center;
  min-width: 0;
  height: 38px;
  padding: 0 9px;
  border-left: 1px solid rgb(255 255 255 / 7%);
  color: var(--text-muted);
  text-align: left;
  transition:
    background-color 150ms var(--ease-out),
    color 150ms var(--ease-out);
}

.tw-dock__item:hover {
  border-radius: 2px;
  background: rgb(255 255 255 / 5%);
  color: var(--text);
}

.tw-dock__index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.tw-dock__icon {
  display: grid;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border: 1px solid rgb(255 255 255 / 8%);
  border-radius: 2px;
  background: rgb(255 255 255 / 3%);
  color: var(--text-soft);
  place-items: center;
}

.tw-dock__copy {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
}

.tw-dock__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tw-dock__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-size: 7px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tw-dock__arrow {
  margin-left: auto;
  color: var(--text-faint);
  opacity: 0;
  transition: opacity 150ms var(--ease-out);
}

.tw-dock__item:hover .tw-dock__arrow {
  opacity: 1;
}

.tw-dock__state {
  display: flex;
  flex: 0 0 auto;
  gap: 5px;
  align-items: center;
  padding-left: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.tw-dock__state i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-soft);
}

@media (max-width: 1260px) {
  .tw-dash__data:nth-of-type(3),
  .tw-dock__copy small {
    display: none;
  }

  .tw-hero__copy {
    font-size: 10px;
  }

  .tw-dock__item {
    padding: 0 6px;
  }

  .tw-dock__copy strong {
    font-size: 10px;
  }
}

@media (max-width: 1120px), (max-height: 780px) {
  .tw-dashboard {
    padding: 9px 12px 11px;
  }

  .tw-dash__sector,
  .tw-dash__data,
  .tw-dock__label,
  .tw-dock__state,
  .tw-hero__rail {
    display: none;
  }

  .tw-dash__body {
    grid-template-columns: minmax(0, 1.45fr) minmax(300px, 0.9fr);
    gap: 8px;
  }

  .tw-dash__side {
    grid-template-rows: minmax(0, 1.3fr) minmax(0, 0.8fr);
    gap: 8px;
  }

  .tw-hero {
    width: 100%;
    height: 200px;
  }

  .tw-hero__content {
    padding: 32px 34px 24px 44px;
  }

  .tw-hero h1 {
    margin-top: 7px;
    font-size: 30px;
  }

  .tw-hero__copy {
    margin-top: 6px;
    line-height: 1.5;
  }

  .tw-hero__bottom {
    gap: 12px;
    margin-top: 14px;
  }

  .tw-hero__stats {
    padding-top: 0;
  }

  .tw-hero__stats strong {
    font-size: 18px;
  }

  .tw-hero__actions {
    margin-top: 0;
  }

  .tw-primary,
  .tw-ghost {
    height: 28px;
    padding: 0 9px;
  }

  .tw-dash__dock {
    height: 48px;
  }

  .tw-brief__content,
  .tw-projects__content {
    padding: 0;
  }

  .tw-dock__content {
    padding: 0 12px;
  }

  .tw-project {
    min-height: 32px;
  }
}
</style>
