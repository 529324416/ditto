<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  ganttDependencyPath,
  type GanttBar,
  type GanttMonth
} from '@renderer/features/todo/gantt'
import { useTodoGantt, type GanttPreset } from '@renderer/features/todo/useTodoGantt'
import TodoDatePicker from './TodoDatePicker.vue'
import TodoSelect from './TodoSelect.vue'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  openTask: [id: string]
}>()

const {
  lengthMode,
  scope,
  startDate,
  endDate,
  data,
  options,
  activeScope,
  dayWidth,
  timelineWidth,
  showDayNumbers,
  rangeLabel,
  setLengthMode,
  setScope,
  applyPreset,
  updateRange
} = useTodoGantt()

const labelWidth = 280
const chartWidth = computed(() => labelWidth + timelineWidth.value)
const chartStyle = computed(() => ({
  '--gantt-label-width': `${labelWidth}px`,
  '--gantt-day-width': `${dayWidth.value}px`
}))

const chartRef = ref<HTMLElement | null>(null)
const dependencyLines = ref<Array<{ key: string; path: string }>>([])
const dependencyLayerHeight = ref(0)
let chartObserver: ResizeObserver | null = null

const dependencyLayerStyle = computed(() => ({
  left: `${labelWidth}px`,
  width: `${timelineWidth.value}px`,
  height: `${dependencyLayerHeight.value}px`
}))

interface BarPosition {
  startX: number
  endX: number
  centerY: number
}

/**
 * Measure the rendered bars instead of deriving row heights from CSS. The
 * overlay lives inside the scroll content, so positions are stored in content
 * coordinates (scroll offsets are removed) and scrolling needs no remeasure.
 */
async function measureDependencyLines(): Promise<void> {
  await nextTick()
  const chart = chartRef.value
  if (!chart || data.value.totalBars === 0) {
    dependencyLines.value = []
    dependencyLayerHeight.value = 0
    return
  }

  const chartRect = chart.getBoundingClientRect()
  const originX = chartRect.left - chart.scrollLeft
  const originY = chartRect.top - chart.scrollTop
  const bars = data.value.groups.flatMap((group) => group.bars)
  const positions = new Map<string, BarPosition>()

  for (const bar of bars) {
    const element = chart.querySelector<HTMLElement>(
      `[data-gantt-bar-id="${bar.id.replace(/["\\]/g, '\\$&')}"]`
    )
    if (!element) continue
    const rect = element.getBoundingClientRect()
    positions.set(bar.id, {
      startX: rect.left - originX - labelWidth,
      endX: rect.right - originX - labelWidth,
      centerY: rect.top - originY + rect.height / 2
    })
  }

  const visibleIds = new Set(bars.map((bar) => bar.id))
  const nextLines: Array<{ key: string; path: string }> = []
  for (const bar of bars) {
    const target = positions.get(bar.id)
    if (!target) continue
    for (const prerequisiteId of bar.dependsOn) {
      if (!visibleIds.has(prerequisiteId)) continue
      const source = positions.get(prerequisiteId)
      if (!source) continue
      nextLines.push({
        key: `${prerequisiteId}->${bar.id}`,
        path: ganttDependencyPath(
          source.endX,
          source.centerY,
          target.startX,
          target.centerY
        )
      })
    }
  }

  dependencyLines.value = nextLines
  dependencyLayerHeight.value = Math.max(chart.scrollHeight, chart.clientHeight)
}

watch([data, dayWidth], () => void measureDependencyLines(), { flush: 'post' })

watch(
  chartRef,
  (element) => {
    chartObserver?.disconnect()
    chartObserver = null
    if (!element || typeof ResizeObserver === 'undefined') return
    chartObserver = new ResizeObserver(() => void measureDependencyLines())
    chartObserver.observe(element)
    void measureDependencyLines()
  },
  { flush: 'post' }
)

onBeforeUnmount(() => {
  chartObserver?.disconnect()
  chartObserver = null
})

const presets: Array<{ value: GanttPreset; label: string }> = [
  { value: 'last-30', label: 'LAST 30 DAYS' },
  { value: 'this-month', label: 'THIS MONTH' },
  { value: 'last-3', label: 'LAST 3M' },
  { value: 'this-year', label: 'THIS YEAR' },
  { value: 'all', label: 'ALL' }
]

const scopeOptions = computed(() => [
  { value: 'all', label: 'ALL PROJECTS' },
  ...options.value.map((project) => ({
    value: project.id,
    label: `${project.title}${project.archivedAt ? ' [ARCHIVED]' : ''}`
  }))
])

function barStyle(bar: GanttBar): Record<string, string> {
  return {
    left: `${bar.startOffset * dayWidth.value}px`,
    width: `${Math.max(2, bar.durationDays * dayWidth.value - 2)}px`
  }
}

function monthStyle(month: GanttMonth): Record<string, string> {
  return { width: `${month.dayCount * dayWidth.value}px` }
}

function dayStyle(): Record<string, string> {
  return { width: `${dayWidth.value}px` }
}

function barLabel(bar: GanttBar): string {
  return `${bar.startDate} → ${bar.endDate}`
}

function barTooltip(bar: GanttBar): string {
  const modeLabel = lengthMode.value === 'planned' ? 'PLANNED' : 'ACTUAL'
  return `${modeLabel} · ${bar.title} · ${bar.startDate} → ${bar.endDate}${
    bar.archived ? ' · ARCHIVED PROJECT' : ''
  } · CLICK TO OPEN`
}

function barTextVisible(bar: GanttBar): boolean {
  return bar.durationDays * dayWidth.value >= 72
}

function onStartChange(value: string): void {
  if (!value) return
  updateRange(value, endDate.value < value ? value : endDate.value)
}

function onEndChange(value: string): void {
  if (!value) return
  updateRange(startDate.value > value ? value : startDate.value, value)
}
</script>

<template>
  <section class="todo-gantt" :class="`is-${props.variant}`">
    <header class="gantt-head">
      <div>
        <div class="gantt-kicker">
          <span>// TIMELINE</span>
          <span>{{ activeScope?.title ?? 'ALL PROJECTS' }} / READ-ONLY</span>
        </div>
        <h1>Gantt<em>计划 / 实际</em></h1>
        <p>按预期或真实日期展开任务；不修改任务，只查看时间分布。</p>
      </div>
      <div class="gantt-summary">
        <div><span>RANGE</span><strong>{{ rangeLabel }}</strong></div>
        <div><span>PROJECTS</span><strong>{{ data.totalProjects }}</strong></div>
        <div><span>TASKS</span><strong>{{ data.totalBars }}</strong></div>
      </div>
    </header>

    <section class="gantt-card">
      <div class="gantt-toolbar">
        <div class="gantt-toolbar__group">
          <div class="gantt-control">
            <span>SCOPE</span>
            <TodoSelect
              :model-value="scope"
              :options="scopeOptions"
              :variant="props.variant"
              label="Gantt project scope"
              @update:model-value="setScope"
            />
          </div>

          <div class="gantt-control">
            <span>LENGTH</span>
            <div class="gantt-segment" role="group" aria-label="Gantt length mode">
              <button
                type="button"
                :class="{ 'is-active': lengthMode === 'planned' }"
                :aria-pressed="lengthMode === 'planned'"
                @click="setLengthMode('planned')"
              >
                PLANNED
              </button>
              <button
                type="button"
                :class="{ 'is-active': lengthMode === 'actual' }"
                :aria-pressed="lengthMode === 'actual'"
                @click="setLengthMode('actual')"
              >
                ACTUAL
              </button>
            </div>
          </div>
        </div>

        <div class="gantt-toolbar__group">
          <div class="gantt-control">
            <span>FROM</span>
            <TodoDatePicker
              :model-value="startDate"
              :variant="props.variant"
              label="Gantt range start"
              @update:model-value="onStartChange"
            />
          </div>
          <div class="gantt-control">
            <span>TO</span>
            <TodoDatePicker
              :model-value="endDate"
              :variant="props.variant"
              label="Gantt range end"
              @update:model-value="onEndChange"
            />
          </div>
          <div class="gantt-presets">
            <button
              v-for="preset in presets"
              :key="preset.value"
              type="button"
              @click="applyPreset(preset.value)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="!data.totalBars" class="gantt-empty">
        <strong>NO TASKS IN THIS RANGE</strong>
        <span>
          Adjust the date range, switch PLANNED / ACTUAL, or choose a different Project.
        </span>
      </div>

      <div v-else ref="chartRef" class="gantt-chart" :style="chartStyle">
        <div class="gantt-header" :style="{ width: `${chartWidth}px` }">
          <div class="gantt-label gantt-label--head">
            <span>PROJECT / TASK</span>
            <small>{{ lengthMode === 'planned' ? 'EXPECTED RANGE' : 'ACTUAL RANGE' }}</small>
          </div>
          <div class="gantt-header__timeline" :style="{ width: `${timelineWidth}px` }">
            <div class="gantt-months">
              <div
                v-for="month in data.timeline.months"
                :key="month.key"
                class="gantt-month"
                :style="monthStyle(month)"
              >
                {{ month.label }}
              </div>
            </div>
            <div v-if="showDayNumbers" class="gantt-days">
              <span
                v-for="day in data.timeline.days"
                :key="day.date"
                class="gantt-day-head"
                :class="{ 'is-today': day.isToday }"
                :style="dayStyle()"
              >
                {{ day.day }}
              </span>
            </div>
          </div>
        </div>

        <div v-for="group in data.groups" :key="group.id" class="gantt-group">
          <div class="gantt-row gantt-row--group">
            <div class="gantt-label gantt-label--group">
              <span class="gantt-label__title">{{ group.title }}</span>
              <small>
                {{ group.bars.length }} TASKS
                <em v-if="group.archived">ARCHIVED</em>
              </small>
            </div>
            <div class="gantt-lane gantt-lane--group" :style="{ width: `${timelineWidth}px` }" />
          </div>

          <div v-for="bar in group.bars" :key="bar.id" class="gantt-row">
            <div class="gantt-label" :title="bar.title">
              <span class="gantt-label__title">{{ bar.title }}</span>
              <small>{{ barLabel(bar) }}</small>
            </div>
            <div class="gantt-lane" :style="{ width: `${timelineWidth}px` }">
              <button
                type="button"
                class="gantt-bar"
                :data-gantt-bar-id="bar.id"
                :class="{
                  'is-open': lengthMode === 'planned' && bar.status === 'open',
                  'is-done': bar.status === 'done',
                  'is-archived': bar.archived
                }"
                :style="barStyle(bar)"
                :title="barTooltip(bar)"
                :aria-label="bar.title"
                @click="emit('openTask', bar.id)"
              >
                <span v-if="barTextVisible(bar)">{{ bar.title }}</span>
              </button>
            </div>
          </div>
        </div>

        <svg
          v-if="dependencyLines.length"
          class="gantt-dependency-layer"
          :style="dependencyLayerStyle"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="gantt-dependency-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="3"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path class="gantt-dependency-arrow" d="M0,0 L7,3 L0,6 Z" />
            </marker>
          </defs>
          <path
            v-for="line in dependencyLines"
            :key="line.key"
            class="gantt-dependency-line"
            :data-dependency-key="line.key"
            :d="line.path"
            marker-end="url(#gantt-dependency-arrow)"
          />
        </svg>
      </div>

      <footer v-if="data.totalBars" class="gantt-legend">
        <span><i class="is-done" /> DONE</span>
        <span v-if="lengthMode === 'planned'"><i class="is-open" /> OPEN / PLANNED</span>
        <span v-if="data.dependencyCount" class="gantt-legend__dependency">
          <i class="is-dependency" /> {{ data.dependencyCount }} DEPENDENCY
          {{ data.dependencyCount === 1 ? 'LINK' : 'LINKS' }}
        </span>
        <span class="gantt-legend__range">{{ data.rangeStart }} → {{ data.rangeEnd }}</span>
        <span class="gantt-legend__hint">SCROLL HORIZONTALLY / VERTICALLY</span>
      </footer>
    </section>
  </section>
</template>

<style scoped>
.todo-gantt {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.gantt-head {
  display: flex;
  flex: none;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.gantt-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.gantt-kicker span:first-child {
  color: var(--accent);
}

.gantt-head h1 {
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

.gantt-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.gantt-head p {
  max-width: 660px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
}

.gantt-summary {
  display: flex;
  gap: 18px;
  align-items: flex-end;
  padding-bottom: 2px;
}

.gantt-summary div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.gantt-summary span,
.gantt-summary strong {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.gantt-summary span {
  color: var(--text-muted);
}

.gantt-summary strong {
  color: var(--text-soft);
  font-size: 12px;
}

.gantt-card {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.todo-gantt.is-scifi .gantt-card {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.gantt-toolbar {
  position: relative;
  z-index: 8;
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 12px 18px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 13px 16px;
  border-bottom: 1px solid var(--line-soft);
}

.gantt-toolbar__group {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-end;
}

.gantt-control {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.gantt-control > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.gantt-segment {
  display: flex;
  height: 30px;
  padding: 2px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.gantt-segment button {
  min-width: 66px;
  padding: 0 8px;
  border: 1px solid transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.gantt-segment button.is-active {
  border-color: var(--accent);
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}

.gantt-segment button:focus-visible,
.gantt-presets button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.todo-gantt.is-scifi .gantt-segment {
  border-radius: 0;
}

.gantt-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.gantt-presets button {
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
}

.gantt-presets button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.gantt-chart {
  position: relative;
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow: auto;
  overscroll-behavior: contain;
}

.gantt-dependency-layer {
  position: absolute;
  top: 0;
  z-index: 1;
  overflow: visible;
  pointer-events: none;
}

.gantt-dependency-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.95;
}

.gantt-dependency-arrow {
  fill: var(--accent);
}

.gantt-header {
  position: sticky;
  top: 0;
  z-index: 4;
  display: flex;
  align-items: stretch;
  min-height: 38px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.gantt-label {
  position: sticky;
  left: 0;
  z-index: 2;
  display: flex;
  flex: 0 0 var(--gantt-label-width);
  flex-direction: column;
  gap: 3px;
  justify-content: center;
  width: var(--gantt-label-width);
  min-width: 0;
  padding: 0 12px;
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line-soft);
  background: var(--surface);
}

.gantt-label--head {
  z-index: 6;
  justify-content: flex-end;
  padding-bottom: 7px;
  border-bottom: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.gantt-label--head small {
  color: var(--text-muted);
  font-size: 9px;
}

.gantt-label__title {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 12px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gantt-label small {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gantt-label--group {
  gap: 4px;
  background: color-mix(in srgb, var(--surface) 82%, var(--surface-hover));
}

.gantt-label--group .gantt-label__title {
  color: var(--text);
  font-size: 12px;
}

.gantt-label--group small {
  color: var(--text-muted);
  font-size: 9px;
}

.gantt-label--group em {
  margin-left: 7px;
  color: var(--accent);
  font-style: normal;
}

.gantt-header__timeline {
  flex: 0 0 auto;
  background: var(--surface);
}

.gantt-months {
  display: flex;
  height: 24px;
  border-bottom: 1px solid var(--line-soft);
}

.gantt-month {
  display: flex;
  align-items: center;
  min-width: 0;
  padding-left: 7px;
  border-left: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.gantt-month:first-child {
  border-left: 0;
}

.gantt-days {
  display: flex;
  height: 18px;
}

.gantt-day-head {
  flex: 0 0 auto;
  overflow: hidden;
  border-left: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 18px;
  text-align: center;
}

.gantt-day-head:first-child {
  border-left: 0;
}

.gantt-day-head.is-today {
  color: var(--accent);
  font-weight: 600;
}

.gantt-row {
  display: flex;
  align-items: stretch;
  min-height: 34px;
  border-bottom: 1px solid var(--line-soft);
}

.gantt-row--group {
  position: relative;
  z-index: 2;
  min-height: 32px;
  background: color-mix(in srgb, var(--surface) 82%, var(--surface-hover));
}

.gantt-lane {
  position: relative;
  flex: 0 0 auto;
  background-image: repeating-linear-gradient(
    to right,
    var(--line-soft) 0 1px,
    transparent 1px var(--gantt-day-width)
  );
}

.gantt-lane--group {
  background-image: none;
}

.gantt-bar {
  position: absolute;
  top: 8px;
  z-index: 3;
  height: 18px;
  min-width: 2px;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 2px;
  background: var(--accent-fill);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 18px;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.gantt-bar:focus-visible {
  outline: 1px solid var(--text);
  outline-offset: 1px;
}

.gantt-bar span {
  display: block;
  padding: 0 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gantt-bar.is-open {
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  color: var(--text-soft);
}

.gantt-bar.is-archived {
  opacity: 0.7;
}

.todo-gantt.is-scifi .gantt-bar {
  border-radius: 0;
  background: var(--accent-focus);
  color: var(--on-accent);
  box-shadow: 0 0 5px color-mix(in srgb, var(--accent) 28%, transparent);
}

.todo-gantt.is-scifi .gantt-bar.is-open {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 15%, transparent);
  color: var(--text-soft);
  box-shadow: none;
}

.gantt-empty {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  padding: 24px;
  color: var(--text-muted);
  text-align: center;
}

.gantt-empty strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.05em;
}

.gantt-empty span {
  max-width: 440px;
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.6;
}

.gantt-legend {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  padding: 10px 16px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.gantt-legend span {
  display: flex;
  gap: 6px;
  align-items: center;
}

.gantt-legend i {
  display: inline-block;
  width: 7px;
  height: 7px;
}

.gantt-legend i.is-done {
  background: var(--accent-fill);
}

.gantt-legend i.is-open {
  border: 1px solid var(--accent);
  background: transparent;
}

.gantt-legend i.is-dependency {
  position: relative;
  width: 14px;
  height: 0;
  border-top: 1px solid var(--accent);
}

.gantt-legend i.is-dependency::after {
  position: absolute;
  top: -4px;
  right: -1px;
  width: 0;
  height: 0;
  border-top: 3px solid transparent;
  border-bottom: 3px solid transparent;
  border-left: 5px solid var(--accent);
  content: '';
}

.gantt-legend__range {
  margin-left: auto;
}

.gantt-legend__hint {
  color: var(--text-faint);
}

.todo-gantt.is-scifi .gantt-head h1 {
  color: transparent;
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-gantt.is-scifi .gantt-head h1 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

@media (max-width: 900px) {
  .gantt-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .gantt-summary {
    align-items: flex-start;
  }

  .gantt-summary div {
    align-items: flex-start;
  }

  .gantt-legend__range {
    margin-left: 0;
  }
}
</style>
