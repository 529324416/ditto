<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AI_PROVIDERS } from '@shared/ai'
import { renderAssistantMarkdown } from '@renderer/features/ai/chat/markdown'
import { localDateISO } from '@renderer/features/todo/model'
import {
  buildTodoDailyReport,
  reportDateLabel,
  reportGapLabel,
  reportShortDateLabel,
  type TodoReportDay,
  type TodoReportEvent
} from '@renderer/features/todo/report'
import {
  ensureTodoReportDate,
  resetTodoReportDateToToday,
  todoReportDate
} from '@renderer/features/todo/report-session'
import { useTodoReportAi } from '@renderer/features/todo/useTodoReportAi'
import { useTodoStore } from '@renderer/features/todo/store'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const store = useTodoStore()
const workspaceStore = useWorkspaceStore()
const workspaceId = computed(() => workspaceStore.current.value?.id ?? '')

const REPORT_SPLIT_KEY = 'ditto:tasks:report-split:'
const REPORT_BLOCKS_KEY = 'ditto:tasks:report-blocks:'
const DEFAULT_SPLIT = 30
const MIN_SPLIT = 24
const MAX_SPLIT = 40
const MIN_TIMELINE_PX = 240
const AXIS_HEIGHT = 420
const HOUR_CARD_BASE = 24
const HOUR_CARD_ROW = 18
const CARD_GAP = 6
const LABEL_WIDTH = 36
const BAND_WIDTH = 24
const EDGE_GAP = 8

const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24]
const HEAT_HOURS = Array.from({ length: 24 }, (_, hour) => hour)

function readPref(key: string): string | null {
  const workspace = workspaceId.value
  if (!workspace) return null
  try {
    return localStorage.getItem(`${key}${workspace}`)
  } catch {
    return null
  }
}

function writePref(key: string, value: string | null): void {
  const workspace = workspaceId.value
  if (!workspace) return
  try {
    if (value === null) localStorage.removeItem(`${key}${workspace}`)
    else localStorage.setItem(`${key}${workspace}`, value)
  } catch {
    // A failed view preference write must never break the report.
  }
}

function resolveInitialSplit(): number {
  const stored = readPref(REPORT_SPLIT_KEY)
  const parsed = stored ? Number.parseFloat(stored) : Number.NaN
  if (!Number.isFinite(parsed)) return DEFAULT_SPLIT
  return Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, parsed))
}

function resolveInitialTaskBlocks(): boolean {
  return readPref(REPORT_BLOCKS_KEY) !== 'hidden'
}

const timelinePercent = ref(resolveInitialSplit())
const showTaskBlocks = ref(resolveInitialTaskBlocks())

function toggleTaskBlocks(): void {
  showTaskBlocks.value = !showTaskBlocks.value
  writePref(REPORT_BLOCKS_KEY, showTaskBlocks.value ? 'shown' : 'hidden')
}

watch(workspaceId, () => {
  timelinePercent.value = resolveInitialSplit()
  showTaskBlocks.value = resolveInitialTaskBlocks()
  void nextTick(() => scrollToReportDay())
})

function clockLabel(minutes: number): string {
  const safe = Math.min(24 * 60, Math.max(0, minutes))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

function minutesNow(): number {
  const date = new Date()
  return date.getHours() * 60 + date.getMinutes()
}

/** The report day is session-frozen and does not advance at midnight. */
ensureTodoReportDate()
const reportDate = computed(() => todoReportDate.value ?? localDateISO())
const todayActual = ref(localDateISO())
const nowMinutes = ref(minutesNow())
const isReportToday = computed(() => reportDate.value === todayActual.value)
let clock: ReturnType<typeof setInterval> | null = null

const reportNow = computed(() => {
  const [year, month, day] = reportDate.value.split('-').map(Number)
  return new Date(year, month - 1, day, 12, 0, 0)
})

const versionTitleById = computed(() => {
  const map = new Map<string, string>()
  for (const version of store.state.versions) map.set(version.id, version.title)
  return map
})

const tagTitleById = computed(() => {
  const map = new Map<string, string>()
  for (const template of store.tagTemplates.value) {
    for (const tag of template.items) map.set(tag.id, tag.title)
  }
  return map
})

const report = computed(() =>
  buildTodoDailyReport({
    items: store.state.items,
    trash: store.state.trash,
    projects: store.state.projects,
    versionTitleById: versionTitleById.value,
    tagTitleById: tagTitleById.value,
    now: reportNow.value
  })
)

const {
  settings: aiSettings,
  cache: aiCache,
  configOpen: aiConfigOpen,
  generating: aiGenerating,
  error: aiError,
  streamChars: aiStreamChars,
  excludedSet: aiExcludedSet,
  providerLabel: aiProviderLabel,
  modelLabel: aiModelLabel,
  parsed: aiParsed,
  stale: aiStale,
  canGenerate: canGenerateAi,
  disabledReason: aiDisabledReason,
  statusText: aiStatusText,
  toggleConfig: toggleAiConfig,
  closeConfig: closeAiConfig,
  onProviderChange: onAiProviderChange,
  onModelChange: onAiModelChange,
  toggleExclude: toggleAiExclude,
  generate: generateAi,
  cancel: cancelAi
} = useTodoReportAi({ report, workspaceId })

const aiExcludableProjects = computed(() => {
  const ids = new Set(report.value.heatEvents.map((event) => event.projectId))
  for (const project of report.value.projects) ids.add(project.projectId)
  const counts = new Map(
    report.value.projects.map((project) => [project.projectId, project.events.length])
  )
  return store.state.projects
    .filter((project) => ids.has(project.id))
    .map((project) => ({
      projectId: project.id,
      title: project.title,
      archived: Boolean(project.archivedAt),
      count: counts.get(project.id) ?? 0
    }))
    .sort((left, right) => {
      if (left.count !== right.count) return right.count - left.count
      return left.title.localeCompare(right.title)
    })
})

const aiActiveExcludedCount = computed(
  () =>
    aiExcludableProjects.value.filter((project) => aiExcludedSet.value.has(project.projectId))
      .length
)

const aiOverviewHtml = computed(() =>
  aiParsed.value?.overview ? renderAssistantMarkdown(aiParsed.value.overview) : ''
)
const aiAdviceHtml = computed(() =>
  aiParsed.value?.advice ? renderAssistantMarkdown(aiParsed.value.advice) : ''
)
const aiFallbackHtml = computed(() =>
  aiParsed.value?.fallback ? renderAssistantMarkdown(aiParsed.value.overview) : ''
)
const aiProjectHtmlById = computed(() => {
  const map = new Map<string, string>()
  const parsedValue = aiParsed.value
  if (!parsedValue || parsedValue.fallback) return map
  for (const [projectId, text] of Object.entries(parsedValue.projectTextByProjectId)) {
    if (text) map.set(projectId, renderAssistantMarkdown(text))
  }
  return map
})

type ReportTimedEvent = TodoReportEvent & { minutes: number }

interface ReportHourGroup {
  key: string
  label: string
  minutes: number
  events: ReportTimedEvent[]
}

/** Tasks completed in the same local hour share one timeline block. */
const hourGroups = computed(() => {
  const map = new Map<string, ReportHourGroup[]>()
  for (const day of report.value.days168) {
    const byHour = new Map<number, ReportHourGroup>()
    for (const event of report.value.weekEvents) {
      if (event.date !== day.date || event.minutes === null) continue
      const minutes = event.minutes
      const timed = event as ReportTimedEvent
      const hour = Math.floor(minutes / 60)
      const existing = byHour.get(hour)
      if (existing) {
        existing.minutes = Math.min(existing.minutes, minutes)
        existing.events.push(timed)
      } else {
        byHour.set(hour, {
          key: `${day.date}-${hour}`,
          label: clockLabel(hour * 60),
          minutes,
          events: [timed]
        })
      }
    }
    const groups = [...byHour.values()].sort((a, b) => a.minutes - b.minutes)
    for (const group of groups) group.events.sort((a, b) => a.minutes - b.minutes)
    map.set(day.date, groups)
  }
  return map
})

interface ReportHourCardLayout {
  group: ReportHourGroup
  side: 'left' | 'right'
  cardTop: number
  cardHeight: number
  cardX: number
  cardWidth: number
  lineStartX: number
  lineStartY: number
  lineEndX: number
  lineEndY: number
}

interface ReportDotLayout {
  key: string
  count: number
  x: number
  y: number
}

interface ReportDayLayout {
  width: number
  height: number
  axisX: number
  bandLeft: number
  cards: ReportHourCardLayout[]
  dots: ReportDotLayout[]
}

const timelineWidth = ref(0)

const dayLayouts = computed(() => {
  const map = new Map<string, ReportDayLayout>()
  const width = Math.max(240, Math.floor(timelineWidth.value - 24))
  const leftCardWidth = Math.floor(
    width / 2 - BAND_WIDTH / 2 - LABEL_WIDTH - EDGE_GAP * 2
  )
  const rightCardWidth = Math.floor(width / 2 - BAND_WIDTH / 2 - EDGE_GAP * 2)
  const twoSided = leftCardWidth >= 110
  const axisX = twoSided ? width / 2 : LABEL_WIDTH + EDGE_GAP * 2 + BAND_WIDTH / 2
  const bandLeft = axisX - BAND_WIDTH / 2
  const oneSidedCardX = axisX + BAND_WIDTH / 2 + EDGE_GAP

  for (const day of report.value.days168) {
    const groups = hourGroups.value.get(day.date) ?? []
    const cards: ReportHourCardLayout[] = []
    const dots: ReportDotLayout[] = []
    let leftBottom = 0
    let rightBottom = 0
    let index = 0

    for (const group of groups) {
      const markerY = (group.minutes / (24 * 60)) * AXIS_HEIGHT
      dots.push({
        key: group.key,
        count: group.events.length,
        x: axisX,
        y: markerY
      })

      const side = twoSided && index % 2 === 0 ? 'left' : 'right'
      const cardWidth = twoSided
        ? side === 'left'
          ? leftCardWidth
          : rightCardWidth
        : Math.max(80, width - oneSidedCardX - EDGE_GAP)
      const cardX = side === 'left'
        ? LABEL_WIDTH + EDGE_GAP
        : twoSided
          ? width - EDGE_GAP - cardWidth
          : oneSidedCardX
      const cardHeight = HOUR_CARD_BASE + HOUR_CARD_ROW * group.events.length
      const cardTop = Math.max(
        markerY - cardHeight / 2,
        (side === 'left' ? leftBottom : rightBottom) + CARD_GAP,
        0
      )
      cards.push({
        group,
        side,
        cardTop,
        cardHeight,
        cardX,
        cardWidth,
        lineStartX: axisX,
        lineStartY: markerY,
        lineEndX: side === 'left' ? cardX + cardWidth : cardX,
        lineEndY: cardTop + 8
      })
      if (side === 'left') leftBottom = cardTop + cardHeight
      else rightBottom = cardTop + cardHeight
      index += 1
    }

    map.set(day.date, {
      width,
      height: Math.max(AXIS_HEIGHT, leftBottom, rightBottom) + 16,
      axisX,
      bandLeft,
      cards,
      dots
    })
  }

  return map
})

const timelineDays = computed(() =>
  report.value.days168
    .map((day) => ({ day, layout: dayLayouts.value.get(day.date) }))
    .filter(
      (entry): entry is { day: TodoReportDay; layout: ReportDayLayout } =>
        Boolean(entry.layout)
    )
)

const timelineScroll = ref<HTMLElement | null>(null)

const rangeLabel = computed(() => {
  const days = report.value.days168
  const first = days[0]
  const last = days[days.length - 1]
  if (!first || !last) return ''
  return `${reportShortDateLabel(first.date)} – ${reportShortDateLabel(last.date)}`
})

function timelineDayLabel(day: TodoReportDay): string {
  return reportShortDateLabel(day.date)
}

function scrollToReportDay(smooth = false): void {
  const scroll = timelineScroll.value
  if (!scroll) return
  const target = scroll.querySelector<HTMLElement>(
    `[data-report-day="${reportDate.value}"]`
  )
  if (!target) return
  const top =
    target.getBoundingClientRect().top -
    scroll.getBoundingClientRect().top +
    scroll.scrollTop
  scroll.scrollTo({
    top: Math.max(0, top + target.offsetHeight - scroll.clientHeight),
    behavior: smooth ? 'smooth' : 'auto'
  })
}

function goToToday(): void {
  const current = localDateISO()
  todayActual.value = current
  if (reportDate.value !== current) {
    resetTodoReportDateToToday()
    void nextTick(() => scrollToReportDay())
    return
  }
  scrollToReportDay(true)
}

const trashedCount = computed(
  () => report.value.events.filter((event) => event.trashed).length
)
const backlogTotal = computed(() =>
  report.value.projects.reduce((sum, project) => sum + project.remaining.open, 0)
)
const heatTotal = computed(() =>
  report.value.days168.reduce((sum, day) => sum + day.total, 0)
)

function heatDayLabel(day: TodoReportDay): string {
  if (!day.isToday) return reportShortDateLabel(day.date)
  return isReportToday.value ? 'TODAY' : 'REPORT'
}

function heatCellTitle(day: TodoReportDay, hour: number): string {
  const count = day.buckets[hour] ?? 0
  return `${reportShortDateLabel(day.date)} ${clockLabel(hour * 60)} · ${count} completion${
    count === 1 ? '' : 's'
  }`
}

function heatBandColor(level: number): string {
  if (level <= 0) return 'color-mix(in srgb, var(--text) 5%, var(--surface))'
  if (level === 1) return 'color-mix(in srgb, var(--heat-color) 26%, var(--surface))'
  if (level === 2) return 'color-mix(in srgb, var(--heat-color) 48%, var(--surface))'
  if (level === 3) return 'color-mix(in srgb, var(--heat-color) 72%, var(--surface))'
  return 'var(--heat-hot)'
}

/**
 * The axis is a single continuous strip: one heat colour per hour, sampled at
 * the hour's centre so CSS interpolates between adjacent hours instead of
 * drawing 24 hard segments. A day with no completions therefore stays uniformly
 * faint instead of inheriting a decorative accent gradient.
 */
function bandGradient(day: TodoReportDay): string {
  const stops: string[] = []
  for (let hour = 0; hour < 24; hour++) {
    const percent = ((hour + 0.5) / 24) * 100
    stops.push(`${heatBandColor(day.levels[hour] ?? 0)} ${percent.toFixed(2)}%`)
  }
  return `linear-gradient(180deg, ${heatBandColor(
    day.levels[0] ?? 0
  )} 0%, ${stops.join(', ')}, ${heatBandColor(day.levels[23] ?? 0)} 100%)`
}

const nowTop = computed(() => (nowMinutes.value / (24 * 60)) * AXIS_HEIGHT)
const nowLabel = computed(() => clockLabel(nowMinutes.value))

const hourTicks = HOUR_TICKS.map((hour) => ({
  hour,
  top: (hour / 24) * AXIS_HEIGHT,
  label: clockLabel(hour * 60)
}))

function shareLabel(share: number): string {
  return `${Math.round(share * 100)}%`
}

const bodyRef = ref<HTMLElement | null>(null)
const timelineRef = ref<HTMLElement | null>(null)
const resizing = ref(false)

function clampSplit(percent: number, width: number): number {
  const minPercent = width > 0 ? (MIN_TIMELINE_PX / width) * 100 : MIN_SPLIT
  return Math.min(MAX_SPLIT, Math.max(minPercent, percent))
}

function startResize(event: PointerEvent): void {
  const target = event.currentTarget as HTMLElement | null
  if (!target) return
  target.setPointerCapture(event.pointerId)
  resizing.value = true
  event.preventDefault()
}

function onResizeMove(event: PointerEvent): void {
  if (!resizing.value) return
  const body = bodyRef.value
  if (!body) return
  const rect = body.getBoundingClientRect()
  if (rect.width <= 0) return
  const left = timelineRef.value?.getBoundingClientRect().left ?? rect.left
  timelinePercent.value = clampSplit(
    ((event.clientX - left) / rect.width) * 100,
    rect.width
  )
}

function endResize(event: PointerEvent): void {
  if (!resizing.value) return
  resizing.value = false
  const target = event.currentTarget as HTMLElement | null
  if (target?.hasPointerCapture(event.pointerId)) {
    target.releasePointerCapture(event.pointerId)
  }
  writePref(REPORT_SPLIT_KEY, timelinePercent.value.toFixed(2))
}

function resetSplit(): void {
  timelinePercent.value = DEFAULT_SPLIT
  writePref(REPORT_SPLIT_KEY, DEFAULT_SPLIT.toFixed(2))
}

function nudgeSplit(delta: number): void {
  const width = bodyRef.value?.getBoundingClientRect().width ?? 0
  timelinePercent.value = clampSplit(timelinePercent.value + delta, width)
  writePref(REPORT_SPLIT_KEY, timelinePercent.value.toFixed(2))
}

let timelineObserver: ResizeObserver | null = null

function measureTimeline(): void {
  const scroll = timelineScroll.value
  if (!scroll) return
  timelineWidth.value = scroll.clientWidth
}

onMounted(() => {
  measureTimeline()
  const scroll = timelineScroll.value
  if (scroll && typeof ResizeObserver !== 'undefined') {
    timelineObserver = new ResizeObserver(() => measureTimeline())
    timelineObserver.observe(scroll)
  }
  clock = setInterval(() => {
    nowMinutes.value = minutesNow()
    const current = localDateISO()
    if (current !== todayActual.value) todayActual.value = current
  }, 30_000)
  void nextTick(() => scrollToReportDay())
})

onBeforeUnmount(() => {
  timelineObserver?.disconnect()
  timelineObserver = null
  if (clock) clearInterval(clock)
  clock = null
})
</script>

<template>
  <section
    class="todo-report"
    :class="[`is-${props.variant}`, { 'is-resizing': resizing }]"
  >
    <header class="report-head">
      <div>
        <div class="report-kicker">
          <span>// WORK REPORT / DAILY</span>
          <span>COMPLETION EVENTS · LOCAL TIME</span>
          <span v-if="!isReportToday" class="report-kicker__frozen">
            REVIEWING {{ reportShortDateLabel(report.date) }}
          </span>
        </div>
        <h1>Report<em>工作日报</em></h1>
        <p>
          报告日完成的所有任务，按完成时间与 Project 复盘；只统计普通任务，清除到回收站的完成也会计入。
        </p>
      </div>
      <div class="report-summary">
        <div>
          <span>COMPLETED</span>
          <strong>{{ report.total }}</strong>
        </div>
        <div>
          <span>PROJECTS</span>
          <strong>{{ report.projectCount }}</strong>
        </div>
        <div title="Project changes between consecutive completions">
          <span>SWITCHES</span>
          <strong>{{ report.switches }}</strong>
        </div>
      </div>
    </header>

    <div ref="bodyRef" class="report-body">
      <aside class="report-panel report-heatpanel">
        <header class="report-panel__head">
          <div class="report-panel__title">
            <span>168 HOURS</span>
            <strong>{{ heatTotal }} COMPLETIONS</strong>
          </div>
          <div class="report-legend" aria-hidden="true">
            <span>LESS</span>
            <i data-level="1" />
            <i data-level="2" />
            <i data-level="3" />
            <i data-level="4" />
            <span>MORE</span>
          </div>
        </header>
        <div class="report-heatpanel__body">
          <div class="report-heatweek">
            <div
              v-for="day in report.days168"
              :key="day.date"
              class="report-heatweek__day"
              :class="{ 'is-today': day.isToday }"
            >
              <div class="report-heatweek__label">
                <strong>{{ heatDayLabel(day) }}</strong>
                <span>{{ day.weekday.slice(0, 3) }}</span>
              </div>
              <div class="report-heatweek__tiles">
                <span
                  v-for="hour in HEAT_HOURS"
                  :key="hour"
                  class="report-heatweek__cell"
                  :data-level="day.levels[hour] ?? 0"
                  :title="heatCellTitle(day, hour)"
                />
              </div>
            </div>
          </div>
        </div>
      </aside>

      <aside ref="timelineRef" class="report-panel report-timeline" :style="{ width: `${timelinePercent}%` }">
        <header class="report-panel__head">
          <div class="report-panel__title">
            <span>TIMELINE · {{ rangeLabel }}</span>
            <strong>{{ report.weekEvents.length }} EVENTS</strong>
          </div>
          <UiButton
            size="xs"
            :class="{ 'is-blocks-on': showTaskBlocks }"
            :aria-pressed="showTaskBlocks"
            :title="
              showTaskBlocks
                ? 'Hide task dots and hour blocks'
                : 'Show task dots and hour blocks'
            "
            @click="toggleTaskBlocks"
          >
            {{ showTaskBlocks ? 'TASKS' : 'HEAT' }}
          </UiButton>
          <UiButton size="xs" :class="{ 'is-today-action': !isReportToday }" @click="goToToday">
            {{ isReportToday ? 'TODAY' : 'GO TO TODAY' }}
          </UiButton>
        </header>

        <div ref="timelineScroll" class="report-timeline__scroll">
          <div class="report-timeline__inner">
            <section
              v-for="entry in timelineDays"
              :key="entry.day.date"
              class="report-day"
              :data-report-day="entry.day.date"
              :class="{ 'is-report-day': entry.day.isToday }"
            >
              <header class="report-day__head">
                <strong>{{ timelineDayLabel(entry.day) }}</strong>
                <span>{{ entry.day.weekday }}</span>
                <em v-if="entry.day.isToday" class="report-day__badge">
                  {{ isReportToday ? 'TODAY' : 'REPORT DAY' }}
                </em>
              </header>
              <div
                class="report-day__track"
                :style="{
                  height: `${showTaskBlocks ? entry.layout.height : AXIS_HEIGHT + 16}px`
                }"
              >
                <div class="report-track__inner">
                  <svg
                    v-if="showTaskBlocks"
                    class="report-leaders"
                    :viewBox="`0 0 ${entry.layout.width} ${entry.layout.height}`"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <line
                      v-for="card in entry.layout.cards"
                      :key="`line-${card.group.key}`"
                      :x1="card.lineStartX"
                      :y1="card.lineStartY"
                      :x2="card.lineEndX"
                      :y2="card.lineEndY"
                    />
                  </svg>

                  <span
                    class="report-band"
                    :style="{
                      left: `${entry.layout.bandLeft}px`,
                      height: `${AXIS_HEIGHT}px`,
                      background: bandGradient(entry.day)
                    }"
                    aria-hidden="true"
                  />

                  <div
                    v-for="tick in hourTicks"
                    :key="tick.hour"
                    class="report-tick"
                    :style="{ top: `${tick.top}px` }"
                  >
                    <span class="report-tick__label">{{ tick.label }}</span>
                    <i class="report-tick__line" />
                  </div>

                  <div
                    v-if="isReportToday && entry.day.isToday"
                    class="report-now"
                    :style="{ top: `${nowTop}px` }"
                    aria-hidden="true"
                  >
                    <span>NOW {{ nowLabel }}</span>
                  </div>

                  <template v-if="showTaskBlocks">
                    <span
                      v-for="dot in entry.layout.dots"
                      :key="dot.key"
                      class="report-dot"
                      :class="{ 'is-cluster': dot.count > 1 }"
                      :style="{ top: `${dot.y}px`, left: `${dot.x}px` }"
                      aria-hidden="true"
                    >
                      <span v-if="dot.count > 1">{{ dot.count }}</span>
                    </span>

                    <div
                      v-for="card in entry.layout.cards"
                      :key="card.group.key"
                      class="report-hour"
                      :class="`is-${card.side}`"
                      :style="{
                        top: `${card.cardTop}px`,
                        left: `${card.cardX}px`,
                        width: `${card.cardWidth}px`,
                        height: `${card.cardHeight}px`
                      }"
                    >
                      <div class="report-hour__head">
                        <span class="report-hour__time">{{ card.group.label }}</span>
                        <span class="report-hour__count">
                          {{ card.group.events.length }} TASK{{
                            card.group.events.length === 1 ? '' : 'S'
                          }}
                        </span>
                      </div>
                      <ul class="report-hour__list">
                        <li
                          v-for="event in card.group.events"
                          :key="event.taskId"
                          :title="`${event.timeLabel} · ${event.title} · ${event.projectTitle}${
                            event.trashed ? ' · TRASHED' : ''
                          }${event.milestone ? ' · MILESTONE' : ''}`"
                        >
                          <span class="report-hour__item-time">{{ event.timeLabel }}</span>
                          <span class="report-hour__item-title">{{ event.title }}</span>
                          <span class="report-hour__item-project">
                            {{ event.projectTitle
                            }}<template v-if="event.trashed"> · TRASHED</template>
                            <template v-if="event.milestone"> · MILESTONE</template>
                          </span>
                        </li>
                      </ul>
                    </div>
                  </template>
                </div>
              </div>
            </section>
          </div>
        </div>
      </aside>

      <button
        type="button"
        class="report-resizer"
        role="separator"
        aria-orientation="vertical"
        :aria-valuenow="Math.round(timelinePercent)"
        aria-valuemin="24"
        aria-valuemax="40"
        aria-label="Resize the timeline and report panels"
        @pointerdown="startResize"
        @pointermove="onResizeMove"
        @pointerup="endResize"
        @pointercancel="endResize"
        @dblclick="resetSplit"
        @keydown.left.prevent="nudgeSplit(-2)"
        @keydown.right.prevent="nudgeSplit(2)"
      />

      <aside class="report-panel report-paper">
        <header class="report-ai-bar">
          <div class="report-ai-bar__title">
            <span>AI REVIEW</span>
            <strong>{{ aiStatusText }}</strong>
            <em v-if="aiStale" class="report-ai-stale">STALE</em>
          </div>
          <div class="report-ai-bar__meta" :title="`${aiProviderLabel} · ${aiModelLabel}`">
            {{ aiProviderLabel }} · {{ aiModelLabel }}
            <template v-if="aiActiveExcludedCount > 0">
              · EXCLUDE {{ aiActiveExcludedCount }}
            </template>
          </div>
          <div class="report-ai-bar__actions">
            <UiButton size="xs" @click="toggleAiConfig">CONFIG</UiButton>
            <UiButton v-if="aiGenerating" size="xs" variant="danger" @click="cancelAi">
              CANCEL
            </UiButton>
            <UiButton
              v-else
              size="xs"
              variant="primary"
              accent
              :disabled="!canGenerateAi"
              :title="aiDisabledReason || undefined"
              @click="generateAi"
            >
              {{ aiCache ? 'REGENERATE' : 'GENERATE' }}
            </UiButton>
          </div>

          <div v-if="aiConfigOpen" class="report-ai-config" @click.stop>
            <div class="report-ai-config__head">
              <span>AI CONFIG</span>
              <UiButton size="xs" @click="closeAiConfig">CLOSE</UiButton>
            </div>
            <label class="report-ai-config__field">
              <span>PROVIDER</span>
              <UiSelect :value="aiSettings.providerId" @change="onAiProviderChange">
                <option v-for="provider in AI_PROVIDERS" :key="provider.id" :value="provider.id">
                  {{ provider.label }}
                </option>
              </UiSelect>
            </label>
            <label class="report-ai-config__field">
              <span>MODEL</span>
              <UiInput
                :model-value="aiSettings.model"
                mono
                :placeholder="aiModelLabel"
                @update:model-value="onAiModelChange"
              />
            </label>
            <div class="report-ai-config__exclude">
              <span>EXCLUDE FROM AI</span>
              <p>被排除的 Project 仍会出现在日报里，只是不会发送给模型。</p>
              <div class="report-ai-config__projects">
                <label
                  v-for="project in aiExcludableProjects"
                  :key="project.projectId"
                  class="report-ai-config__project"
                >
                  <input
                    type="checkbox"
                    :checked="aiExcludedSet.has(project.projectId)"
                    @change="toggleAiExclude(project.projectId)"
                  />
                  <span class="report-ai-config__project-title">{{ project.title }}</span>
                  <em v-if="project.count > 0">{{ project.count }} DONE</em>
                  <em v-else-if="project.archived">ARCHIVED</em>
                </label>
              </div>
              <p v-if="aiExcludableProjects.length === 0" class="report-ai-config__empty">
                NO PROJECTS WITH COMPLETIONS IN THE LAST 7 DAYS
              </p>
            </div>
            <p class="report-ai-config__hint">配置与结果只保存在本机，并按 Workspace 隔离。</p>
          </div>
        </header>

        <div v-if="aiConfigOpen" class="report-ai-backdrop" @click="closeAiConfig" />

        <div class="report-paper__scroll">
          <div class="report-paper__inner">
            <header class="report-masthead">
              <span class="report-masthead__kicker">REPORT PAPER</span>
              <h2>{{ reportDateLabel(report.date) }}</h2>
              <p>
                {{ report.weekday }} · {{ report.total }} COMPLETIONS ACROSS
                {{ report.projectCount }} PROJECTS
                <template v-if="trashedCount > 0"> · {{ trashedCount }} FROM TRASH</template>
              </p>
              <dl class="report-masthead__stats">
                <div title="First completion on the report day">
                  <dt>FIRST</dt>
                  <dd>{{ report.firstLabel ?? '—' }}</dd>
                </div>
                <div title="Last completion on the report day">
                  <dt>LAST</dt>
                  <dd>{{ report.lastLabel ?? '—' }}</dd>
                </div>
                <div title="Longest gap between two completions on the report day">
                  <dt>LONGEST GAP</dt>
                  <dd>
                    {{ reportGapLabel(report.longestGapMinutes) }}
                  </dd>
                </div>
                <div title="Open tasks in the Projects worked on during the report day">
                  <dt>BACKLOG</dt>
                  <dd>{{ backlogTotal }}</dd>
                </div>
              </dl>
            </header>

            <p v-if="aiError" class="report-ai-error">{{ aiError }}</p>

            <section v-if="aiGenerating" class="report-ai-block report-ai-block--progress">
              <span class="report-ai-block__label">AI REVIEW</span>
              <p class="report-ai-progress-text">正在生成… {{ aiStreamChars }} 字符</p>
              <span class="report-ai-progress"><i /></span>
            </section>
            <section v-else-if="aiParsed?.fallback" class="report-ai-block">
              <span class="report-ai-block__label">AI REVIEW</span>
              <div class="report-ai-markdown" v-html="aiFallbackHtml" />
              <p v-if="aiStale" class="report-ai-stale-note">数据已变化 · 重新生成以更新</p>
            </section>
            <section v-else-if="aiParsed?.overview" class="report-ai-block">
              <span class="report-ai-block__label">AI OVERVIEW</span>
              <div class="report-ai-markdown" v-html="aiOverviewHtml" />
              <p v-if="aiStale" class="report-ai-stale-note">数据已变化 · 重新生成以更新</p>
            </section>

            <div v-if="report.projects.length === 0" class="report-paper__empty">
              <strong>NOTHING COMPLETED ON THIS DAY</strong>
              <p>
                完成的任务会按 Project 归档在这里。清除到回收站的完成也会出现在日报中，标记为
                TRASHED。
              </p>
            </div>

            <section
              v-for="project in report.projects"
              :key="project.projectId"
              class="report-project"
            >
              <header class="report-project__head">
                <h3>{{ project.title }}</h3>
                <span class="report-project__count">{{ project.events.length }} DONE</span>
                <span v-if="project.archived" class="report-project__badge">ARCHIVED</span>
                <span v-if="report.projectCount > 1" class="report-project__share">
                  {{ shareLabel(project.share) }}
                </span>
              </header>

              <div
                v-if="
                  !aiGenerating &&
                  aiProjectHtmlById.get(project.projectId) &&
                  !aiExcludedSet.has(project.projectId)
                "
                class="report-project__ai"
              >
                <span class="report-project__ai-label">AI</span>
                <div
                  class="report-ai-markdown"
                  v-html="aiProjectHtmlById.get(project.projectId)"
                />
              </div>

              <ul class="report-project__list">
                <li v-for="event in project.events" :key="event.taskId" class="report-row">
                  <time class="report-row__time">{{ event.timeLabel }}</time>
                  <div class="report-row__body">
                    <span class="report-row__title">{{ event.title }}</span>
                    <span
                      v-if="
                        event.trashed ||
                        event.milestone ||
                        event.versionTitle ||
                        event.tagTitles.length > 0
                      "
                      class="report-row__chips"
                    >
                      <span v-if="event.trashed" class="report-chip is-trashed">TRASHED</span>
                      <span v-if="event.milestone" class="report-chip">MILESTONE</span>
                      <span v-if="event.versionTitle" class="report-chip is-version">
                        {{ event.versionTitle }}
                      </span>
                      <span
                        v-for="tag in event.tagTitles.slice(0, 3)"
                        :key="tag"
                        class="report-chip"
                      >
                        {{ tag }}
                      </span>
                    </span>
                  </div>
                </li>
              </ul>

              <p v-if="project.remaining.open > 0" class="report-project__remaining">
                <span>OPEN {{ project.remaining.open }}</span>
                <span v-if="project.remaining.overdue > 0">
                  OVERDUE {{ project.remaining.overdue }}
                </span>
                <span v-if="project.remaining.dueToday > 0">
                  DUE TODAY {{ project.remaining.dueToday }}
                </span>
              </p>
            </section>

            <section
              v-if="!aiGenerating && aiParsed && !aiParsed.fallback && aiParsed.advice"
              class="report-ai-block report-ai-block--advice"
            >
              <span class="report-ai-block__label">AI WORK MODE</span>
              <div class="report-ai-markdown" v-html="aiAdviceHtml" />
            </section>
          </div>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.todo-report {
  --heat-color: var(--accent);
  --heat-hot: var(--accent);
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.todo-report.is-scifi {
  --heat-hot: var(--accent-focus);
}

.report-head {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.report-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.report-kicker span:first-child {
  color: var(--accent);
}

.report-kicker__frozen {
  color: var(--danger);
}

.report-head h1 {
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

.report-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.report-head p {
  max-width: 720px;
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.7;
}

.todo-report.is-scifi .report-head h1 {
  color: transparent;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-report.is-scifi .report-head h1 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

.report-summary {
  display: flex;
  flex: 0 0 auto;
  gap: 18px;
  align-items: flex-end;
  padding-bottom: 2px;
}

.report-summary div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.report-summary span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.report-summary strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 400;
  line-height: 1;
}

.report-body {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.report-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.report-timeline {
  flex: 0 0 auto;
}

.report-heatpanel {
  flex: 0 0 168px;
  margin-right: 8px;
}

.report-heatpanel .report-panel__head {
  padding: 10px;
}

.report-paper {
  position: relative;
  flex: 1 1 auto;
}

.report-resizer {
  position: relative;
  display: block;
  flex: 0 0 8px;
  align-self: stretch;
  min-width: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: col-resize;
  touch-action: none;
}

.report-resizer::after {
  content: '';
  position: absolute;
  inset: 8px 3px;
  border-radius: 2px;
  background: var(--accent);
  opacity: 0;
  transition: opacity 120ms var(--ease-out);
}

.report-resizer:hover::after,
.report-resizer:focus-visible::after,
.todo-report.is-resizing .report-resizer::after {
  opacity: 0.45;
}

.report-resizer:focus-visible {
  outline: 2px solid var(--accent-focus);
  outline-offset: -2px;
}

.todo-report.is-resizing {
  cursor: col-resize;
  user-select: none;
}

.report-panel__head {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px 10px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 3%, transparent);
}

.report-panel__title {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.report-panel__title span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.report-panel__title strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.1;
}

.report-legend {
  display: flex;
  gap: 3px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.report-legend i {
  width: 8px;
  height: 8px;
  border-radius: 1px;
  background: color-mix(in srgb, var(--heat-color) 26%, var(--surface));
}

.report-legend i[data-level='2'] {
  background: color-mix(in srgb, var(--heat-color) 48%, var(--surface));
}

.report-legend i[data-level='3'] {
  background: color-mix(in srgb, var(--heat-color) 72%, var(--surface));
}

.report-legend i[data-level='4'] {
  background: var(--heat-hot);
}

.report-timeline :deep(.is-today-action) {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  color: var(--accent);
}

.report-timeline :deep(.is-blocks-on) {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  color: var(--accent);
}

.report-heatpanel__body {
  display: flex;
  flex: 1;
  min-height: 0;
  padding: 0 10px 10px;
}

.report-timeline__scroll {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.report-timeline__inner {
  display: flex;
  flex-direction: column;
}

.report-day {
  position: relative;
}

.report-day__head {
  position: sticky;
  top: 0;
  z-index: 4;
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 6px 12px;
  border-bottom: 1px solid var(--line-soft);
  background: var(--surface);
}

.report-day__head strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.report-day__head span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.report-day__head em {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.05em;
}

.report-day.is-report-day .report-day__head strong {
  color: var(--accent);
}

.report-day.is-report-day .report-day__head em {
  color: var(--accent);
}

.report-day__track {
  position: relative;
}

.report-track__inner {
  position: relative;
  height: 100%;
  margin: 0 12px;
}

.report-leaders {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.report-leaders line {
  stroke: color-mix(in srgb, var(--line-strong) 75%, var(--accent));
  stroke-width: 1;
}

.report-tick {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 1;
  height: 0;
}

.report-tick__label {
  position: absolute;
  left: 0;
  width: 36px;
  transform: translateY(-50%);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  text-align: right;
  white-space: nowrap;
}

.report-tick__line {
  position: absolute;
  top: 0;
  right: 0;
  left: 40px;
  border-top: 1px solid var(--line-soft);
}

.report-band {
  position: absolute;
  top: 0;
  z-index: 1;
  width: 24px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 5%, transparent);
}

.report-dot {
  position: absolute;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 9px;
  height: 9px;
  padding: 0;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--surface);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 7px;
  line-height: 1;
  transform: translate(-50%, -50%);
}

.report-dot.is-cluster {
  width: auto;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 9px;
}

.report-hour {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  padding: 5px 7px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-chip);
  background: var(--surface-raised);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--text) 6%, transparent);
  box-sizing: border-box;
}

.report-hour:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.report-hour__head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  height: 14px;
  border-bottom: 1px solid var(--line-soft);
  box-sizing: border-box;
}

.report-hour__time {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  line-height: 13px;
}

.report-hour__count {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
  line-height: 13px;
}

.report-hour__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report-hour__list li {
  display: flex;
  flex: 0 0 16px;
  gap: 5px;
  align-items: center;
  height: 16px;
  min-width: 0;
}

.report-hour__item-time {
  flex: 0 0 30px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.02em;
}

.report-hour__item-title {
  flex: 1 1 auto;
  overflow: hidden;
  color: var(--text);
  font-size: 10px;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-hour__item-project {
  flex: 0 1 38%;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-now {
  position: absolute;
  right: 0;
  left: 40px;
  z-index: 1;
  height: 0;
  border-top: 1px dashed color-mix(in srgb, var(--accent) 60%, transparent);
  pointer-events: none;
}

.report-now span {
  position: absolute;
  top: -13px;
  right: 0;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.report-heatweek {
  --heat-week-cell: 13px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  margin: 0;
  padding: 6px 0;
}

.report-heatweek__day {
  display: flex;
  gap: 6px;
  align-items: center;
}

.report-heatweek__label {
  display: flex;
  flex: 0 0 54px;
  flex-direction: column;
  gap: 1px;
  align-items: flex-start;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  text-align: left;
  white-space: nowrap;
}

.report-heatweek__label strong {
  color: var(--text-muted);
  font-weight: 500;
}

.report-heatweek__label span {
  color: var(--text-faint);
  font-size: 7px;
}

.report-heatweek__day.is-today .report-heatweek__label strong {
  color: var(--accent);
}

.report-heatweek__tiles {
  display: grid;
  grid-template-columns: repeat(6, var(--heat-week-cell));
  grid-template-rows: repeat(4, var(--heat-week-cell));
  gap: 2px;
}

.report-heatweek__day.is-today .report-heatweek__tiles {
  outline: 1px solid var(--accent);
  outline-offset: 2px;
}

.report-heatweek__cell {
  width: var(--heat-week-cell);
  height: var(--heat-week-cell);
  border-radius: 1px;
  background: color-mix(in srgb, var(--text) 5%, transparent);
}

.report-heatweek__cell[data-level='1'] {
  background: color-mix(in srgb, var(--heat-color) 26%, var(--surface));
}

.report-heatweek__cell[data-level='2'] {
  background: color-mix(in srgb, var(--heat-color) 48%, var(--surface));
}

.report-heatweek__cell[data-level='3'] {
  background: color-mix(in srgb, var(--heat-color) 72%, var(--surface));
}

.report-heatweek__cell[data-level='4'] {
  background: var(--heat-hot);
}

.report-heatweek__cell:hover {
  outline: 1px solid var(--text-soft);
  outline-offset: -1px;
}

.report-paper__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px 20px 24px;
}

.report-paper__inner {
  width: min(100%, 880px);
  margin: 0 auto;
}

.report-masthead {
  padding: 2px 0 14px;
  border-top: 3px solid var(--text);
  border-bottom: 1px solid var(--line-strong);
}

.report-masthead__kicker {
  display: block;
  margin-top: 10px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.report-masthead h2 {
  margin: 8px 0 4px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(28px, 3vw, 40px);
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.report-masthead p {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  line-height: 1.6;
}

.report-masthead__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--line-soft);
}

.report-masthead__stats div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.report-masthead__stats dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.report-masthead__stats dd {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 400;
  line-height: 1.1;
  white-space: nowrap;
}

.report-paper__empty {
  padding: 46px 0 34px;
  text-align: center;
}

.report-paper__empty strong {
  display: block;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.report-paper__empty p {
  max-width: 420px;
  margin: 10px auto 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
}

.report-project {
  padding: 16px 0 14px;
  border-bottom: 1px solid var(--line-soft);
}

.report-project:last-child {
  border-bottom: 0;
}

.report-project__head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.report-project__head h3 {
  overflow: hidden;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.15;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-project__count {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.report-project__badge {
  padding: 1px 4px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-chip);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.report-project__share {
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.report-project__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 9px 0 0;
  padding: 0;
  list-style: none;
}

.report-row {
  display: flex;
  gap: 10px;
  align-items: baseline;
  min-width: 0;
  padding: 2px 4px;
  border-radius: var(--radius-chip);
}

.report-row:hover {
  background: color-mix(in srgb, var(--text) 4%, transparent);
}

.report-row__time {
  flex: 0 0 38px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.report-row__body {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 8px;
  align-items: baseline;
  min-width: 0;
}

.report-row__title {
  color: var(--text-soft);
  font-size: 13px;
  line-height: 1.5;
}

.report-row__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.report-chip {
  padding: 1px 4px;
  border: 1px solid var(--line);
  border-radius: var(--radius-chip);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.report-chip.is-trashed {
  border-style: dashed;
}

.report-chip.is-version {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
  color: var(--accent);
}

.report-project__remaining {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 9px 0 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

/* AI review ---------------------------------------------------------------- */

.report-ai-bar {
  position: relative;
  z-index: 6;
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 3%, transparent);
}

.report-ai-bar__title {
  display: flex;
  flex: 1 1 auto;
  gap: 6px;
  align-items: baseline;
  min-width: 0;
}

.report-ai-bar__title > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.report-ai-bar__title strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-ai-stale {
  padding: 1px 4px;
  border: 1px solid color-mix(in srgb, var(--danger) 45%, var(--line));
  border-radius: var(--radius-chip);
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.05em;
}

.report-ai-bar__meta {
  overflow: hidden;
  flex: 0 1 auto;
  max-width: 100%;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-ai-bar__actions {
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
}

.report-ai-backdrop {
  position: absolute;
  inset: 0;
  z-index: 4;
}

.report-ai-config {
  position: absolute;
  top: calc(100% + 6px);
  right: 8px;
  z-index: 7;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(320px, calc(100% - 16px));
  max-height: min(420px, calc(100vh - 220px));
  padding: 10px 12px 12px;
  overflow: auto;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
}

.report-ai-config__head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.report-ai-config__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.report-ai-config__field > span,
.report-ai-config__exclude > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.report-ai-config__field :deep(.ui-select),
.report-ai-config__field :deep(.ui-input) {
  width: 100%;
}

.report-ai-config__exclude {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.report-ai-config__exclude > p {
  margin: 0;
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.report-ai-config__projects {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 150px;
  margin-top: 2px;
  padding: 4px 0;
  overflow: auto;
  border-top: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
}

.report-ai-config__project {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  padding: 2px 3px;
  border-radius: var(--radius-chip);
  color: var(--text-soft);
  font-size: 11px;
  cursor: pointer;
}

.report-ai-config__project:hover {
  background: color-mix(in srgb, var(--text) 4%, transparent);
}

.report-ai-config__project input {
  flex: 0 0 auto;
  accent-color: var(--accent);
}

.report-ai-config__project-title {
  overflow: hidden;
  flex: 1 1 auto;
  min-width: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-ai-config__project em {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.03em;
}

.report-ai-config__empty {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.report-ai-config__hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 10px;
  line-height: 1.5;
}

.report-ai-error {
  margin: 12px 0 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.6;
}

.report-ai-block {
  margin: 14px 0 0;
  padding: 10px 12px 10px 14px;
  border-left: 2px solid var(--accent);
  border-radius: var(--radius-chip);
  background: color-mix(in srgb, var(--text) 3%, transparent);
}

.report-ai-block__label {
  display: block;
  margin-bottom: 5px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.report-ai-block--advice {
  margin-bottom: 6px;
}

.report-ai-markdown {
  color: var(--text-soft);
  font-size: 13px;
  line-height: 1.7;
}

.report-ai-markdown :deep(p) {
  margin: 0 0 6px;
}

.report-ai-markdown :deep(p:last-child) {
  margin-bottom: 0;
}

.report-ai-markdown :deep(ul),
.report-ai-markdown :deep(ol) {
  margin: 4px 0 0;
  padding-left: 16px;
}

.report-ai-markdown :deep(li) {
  margin: 2px 0;
}

.report-ai-markdown :deep(strong) {
  color: var(--text);
  font-weight: 600;
}

.report-ai-markdown :deep(a) {
  color: var(--accent);
}

.report-ai-markdown :deep(code) {
  padding: 1px 3px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--text) 6%, transparent);
  font-family: var(--font-mono);
  font-size: 11px;
}

.report-ai-markdown :deep(h1),
.report-ai-markdown :deep(h2),
.report-ai-markdown :deep(h3) {
  margin: 8px 0 4px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.2;
}

.report-ai-stale-note {
  margin: 8px 0 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.report-ai-progress-text {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
}

.report-ai-progress {
  display: block;
  height: 2px;
  margin-top: 9px;
  overflow: hidden;
  background: var(--line-soft);
}

.report-ai-progress i {
  display: block;
  width: 38%;
  height: 100%;
  background: var(--accent);
  animation: report-ai-scan 1.2s var(--ease-out) infinite;
}

.report-project__ai {
  margin: 8px 0 2px;
  padding: 8px 10px;
  border-left: 2px solid color-mix(in srgb, var(--accent) 50%, var(--line));
  border-radius: var(--radius-chip);
  background: color-mix(in srgb, var(--text) 3%, transparent);
}

.report-project__ai-label {
  display: inline-block;
  margin-bottom: 4px;
  padding: 1px 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
  border-radius: var(--radius-chip);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.report-project__ai .report-ai-markdown {
  font-size: 12px;
}

@keyframes report-ai-scan {
  from {
    transform: translateX(-100%);
  }

  to {
    transform: translateX(360%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .report-ai-progress i {
    width: 100%;
    animation: none;
    opacity: 0.5;
  }
}

@media (max-width: 1180px) {
  .report-summary {
    display: none;
  }

  .report-head p {
    display: none;
  }

  .report-head {
    padding-bottom: 10px;
  }
}

@media (max-width: 980px) {
  .report-masthead__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
