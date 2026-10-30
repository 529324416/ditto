<script setup lang="ts">
import { computed } from 'vue'
import CompletionHeatmap from '@renderer/components/CompletionHeatmap.vue'
import { useTodoStats } from '@renderer/features/todo/useTodoStats'
import { useTodoHealth } from '@renderer/features/todo/health/store'
import TodoProjectActivityChart from './TodoProjectActivityChart.vue'
import TodoProjectRanking from './TodoProjectRanking.vue'
import TodoProjectHealthRanking from './TodoProjectHealthRanking.vue'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  selectDay: [date: string]
  openProject: [id: string]
}>()

const stats = useTodoStats()
const health = useTodoHealth()

const rangeLabel = computed(
  () => `${stats.value.startDate} → ${stats.value.endDate}`
)
const activityMeterStyle = computed(() => ({
  width: `${Math.min(100, Math.max(0, stats.value.activityRate))}%`
}))

function formatDate(value: string | null): string {
  return value ?? '—'
}

function formatRange(start: string | null, end: string | null): string {
  if (!start || !end) return '—'
  return `${start} → ${end}`
}

function formatDelta(value: number): string {
  if (value > 0) return `+${value}`
  return String(value)
}

function deltaClass(value: number): string {
  if (value > 0) return 'is-positive'
  if (value < 0) return 'is-negative'
  return 'is-neutral'
}
</script>

<template>
  <section class="todo-stats" :class="`is-${props.variant}`">
    <header class="stats-head">
      <div>
        <div class="stats-kicker">
          <span>// GLOBAL OVERVIEW</span>
          <span>ALL PROJECTS / LAST 12 MONTHS</span>
        </div>
        <h1>Stats<em>全部项目</em></h1>
        <p>Workspace 内所有 Project 的任务总量、完成节奏与近期活跃度。</p>
      </div>
      <span class="stats-range">{{ rangeLabel }}</span>
    </header>

    <CompletionHeatmap
      :months="stats.heatmap.months"
      :total="stats.heatmap.total"
      :variant="props.variant"
      large
      title="COMPLETION ACTIVITY / ALL PROJECTS / LAST 12 MONTHS"
      @select-day="emit('selectDay', $event)"
    />

    <div class="stats-boards">
      <article class="stats-board">
        <header class="stats-board__head">
          <span>01 / OVERVIEW</span>
          <span>ALL PROJECTS</span>
        </header>
        <div class="stats-board__main">
          <strong>{{ stats.completion }}<em>%</em></strong>
          <span>COMPLETION</span>
        </div>
        <div class="stats-board__meter">
          <i :style="{ width: `${stats.completion}%` }" />
        </div>
        <dl class="stats-board__list">
          <div><dt>DONE / TOTAL</dt><dd>{{ stats.done }} / {{ stats.total }}</dd></div>
          <div><dt>OPEN</dt><dd>{{ stats.open }}</dd></div>
          <div>
            <dt>PROJECTS</dt>
            <dd>{{ stats.activeProjects }} ACTIVE / {{ stats.archivedProjects }} ARCHIVED</dd>
          </div>
          <div><dt>DUE TODAY / OVERDUE</dt><dd>{{ stats.dueToday }} / {{ stats.overdue }}</dd></div>
        </dl>
      </article>

      <article class="stats-board">
        <header class="stats-board__head">
          <span>02 / PEAKS</span>
          <span>LAST 12 MONTHS</span>
        </header>
        <div class="stats-board__main">
          <strong>{{ stats.maxDay.count }}</strong>
          <span>MAX / DAY</span>
        </div>
        <div class="stats-board__aside">
          <span>PEAK DATE</span>
          <strong>{{ formatDate(stats.maxDay.date) }}</strong>
        </div>
        <dl class="stats-board__list">
          <div><dt>PEAK 7-DAY</dt><dd>{{ stats.max7.count }}</dd></div>
          <div>
            <dt>7-DAY WINDOW</dt>
            <dd>{{ formatRange(stats.max7.startDate, stats.max7.endDate) }}</dd>
          </div>
          <div>
            <dt>STREAK</dt>
            <dd>{{ stats.currentStreak }} CURRENT / {{ stats.longestStreak }} BEST</dd>
          </div>
          <div><dt>ACTIVE DAYS</dt><dd>{{ stats.activeDays }}</dd></div>
        </dl>
      </article>

      <article class="stats-board is-accent">
        <header class="stats-board__head">
          <span>03 / MOMENTUM</span>
          <span>7-DAY SLIDING</span>
        </header>
        <div class="stats-board__main">
          <strong>{{ stats.activityRate }}<em>%</em></strong>
          <span>RECENT ACTIVITY</span>
        </div>
        <div class="stats-board__meter is-activity">
          <i :style="activityMeterStyle" />
        </div>
        <div class="stats-board__ratio">
          <span>{{ stats.recent7 }} / {{ stats.max7.count }}</span>
          <small>RECENT 7D / PEAK 7D</small>
        </div>
        <dl class="stats-board__list">
          <div><dt>LAST 7D</dt><dd>{{ stats.recent7 }}</dd></div>
          <div>
            <dt>VS PREV 7D</dt>
            <dd :class="deltaClass(stats.delta7)">
              {{ formatDelta(stats.delta7) }}
            </dd>
          </div>
          <div><dt>AVG / DAY · 30D</dt><dd>{{ stats.averageDaily30.toFixed(1) }}</dd></div>
          <div><dt>PEAK 7D</dt><dd>{{ stats.max7.count }}</dd></div>
        </dl>
      </article>
    </div>

    <TodoProjectActivityChart
      :projects="stats.latestProjects"
      :variant="props.variant"
    />

    <div class="project-rankings">
      <TodoProjectRanking
        :ranking="stats.ranking"
        :variant="props.variant"
        @open-project="emit('openProject', $event)"
      />
      <TodoProjectHealthRanking
        :ranking="stats.ranking"
        :health="health.snapshots"
        :variant="props.variant"
        @open-project="emit('openProject', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.todo-stats {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.stats-head {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.stats-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.stats-kicker span:first-child {
  color: var(--accent);
}

.stats-head h1 {
  display: flex;
  gap: 13px;
  align-items: baseline;
  margin: 8px 0 6px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(34px, 4vw, 52px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 0.95;
}

.stats-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.stats-head p {
  max-width: 660px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
}

.stats-range {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  text-align: right;
}

.stats-boards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.stats-board {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.todo-stats.is-scifi .stats-board {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.todo-stats.is-scifi .stats-board.is-accent {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.stats-board__head {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.stats-board__head span:first-child {
  color: var(--text-soft);
}

.stats-board__main {
  display: flex;
  gap: 9px;
  align-items: baseline;
}

.stats-board__main strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(32px, 3.1vw, 44px);
  font-weight: 400;
  letter-spacing: -0.04em;
  line-height: 0.9;
}

.stats-board__main em {
  color: var(--accent);
  font-family: var(--font-body);
  font-size: 17px;
  font-style: normal;
}

.stats-board__main > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.stats-board__meter {
  width: 100%;
  height: 4px;
  background: var(--line-soft);
}

.stats-board__meter i {
  display: block;
  height: 100%;
  background: var(--accent);
}

.stats-board__meter.is-activity i {
  background: var(--accent-focus);
}

.todo-stats.is-scifi .stats-board__meter i {
  box-shadow: 0 0 5px color-mix(in srgb, var(--accent) 30%, transparent);
}

.stats-board__aside {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
}

.stats-board__aside strong {
  color: var(--text-soft);
  font-size: 12px;
  font-weight: 400;
}

.stats-board__ratio {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding: 2px 0;
  font-family: var(--font-mono);
}

.stats-board__ratio span {
  color: var(--text-soft);
  font-size: 14px;
}

.stats-board__ratio small {
  color: var(--text-muted);
  font-size: 9px;
}

.stats-board__list {
  display: flex;
  flex-direction: column;
  margin: 0;
}

.stats-board__list div {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}

.stats-board__list div:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}

.stats-board__list dt {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.stats-board__list dd {
  margin: 0;
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stats-board__list dd.is-positive {
  color: var(--success);
}

.stats-board__list dd.is-negative {
  color: var(--danger);
}

.stats-board__list dd.is-neutral {
  color: var(--text-faint);
}

.project-rankings {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

@media (max-width: 980px) {
  .project-rankings {
    grid-template-columns: 1fr;
  }
}

.todo-stats.is-scifi .stats-head h1 {
  color: transparent;
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-stats.is-scifi .stats-head h1 em {
  color: var(--text-faint);
  -webkit-text-stroke: 0;
}

@media (max-width: 1000px) {
  .stats-boards {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 900px) {
  .stats-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .stats-range {
    text-align: left;
  }
}
</style>
