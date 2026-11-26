<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowUpRight } from '@lucide/vue'
import { formatTodoDue, localDateISO } from '@renderer/features/todo/model'
import { useTodoFocus } from '@renderer/features/todo/useTodoFocus'
import { useTodoStore } from '@renderer/features/todo/store'
import type { TodoBriefContent } from '@renderer/features/todo/brief/model'
import {
  useWorkers,
  workerOutput,
  workerStatus
} from '@renderer/workers/runtime'

type BriefWidgetVariant = 'business' | 'scifi' | 'hangar' | 'retro-futurism' | 'techwear'
type BriefLayout = 'full' | 'compact' | 'narrow' | 'tiny'

const props = defineProps<{
  variant: BriefWidgetVariant
}>()

const todo = useTodoStore()
const workers = useWorkers()
const { data: focus } = useTodoFocus()
const brief = computed(() => workerOutput<TodoBriefContent>('todo-ai-helper'))
const status = computed(() => workerStatus('todo-ai-helper'))
const config = computed(() => workers.config.workers['todo-ai-helper'])
const root = ref<HTMLElement | null>(null)
const layout = ref<BriefLayout>('full')
let resizeObserver: ResizeObserver | null = null

const today = computed(() => localDateISO())
const briefDate = computed(() => brief.value?.briefDate ?? today.value)
const issueDate = computed(() => briefDate.value.replaceAll('-', '.'))
const stats = computed(() => todo.stats.value)
const generating = computed(() => Boolean(status.value?.running))
const edition = computed(() => {
  const hour = new Date().getHours()
  if (hour < 12) return 'MORNING'
  if (hour < 18) return 'AFTERNOON'
  return 'EVENING'
})

const headline = computed(() => {
  if (brief.value?.headline) return brief.value.headline
  if (stats.value.overdue > 0) return '先清理逾期，再推进今天的关键事项'
  if (stats.value.dueToday > 0) return '先完成今天到期的事项'
  if (stats.value.open > 0) return '从 Tasks 里挑一件最重要的事开始'
  return '今天没有未完成任务'
})

const deck = computed(() => {
  if (brief.value?.summary?.trim()) return brief.value.summary.trim()
  if (stats.value.overdue > 0) {
    return `今天有 ${stats.value.overdue} 条逾期、${stats.value.dueToday} 条今日到期。先推进最紧的一件，让清单重新流动起来。`
  }
  if (stats.value.open > 0) {
    return `当前有 ${stats.value.open} 条未完成事项。不必一次做完，先选定今天真正要推进的一件。`
  }
  return ''
})

interface BriefGroup {
  id: string
  title: string
  reason: string
  tasks: string[]
}

const groups = computed<BriefGroup[]>(() => {
  const recommendations = brief.value?.recommendations ?? []
  const aiGroups: BriefGroup[] = []
  for (const [index, recommendation] of recommendations.entries()) {
    // The brief sanitizer allows five recommendations. Business / Sci-Fi render
    // as many as fit inside the measured list.
    if (aiGroups.length >= 5) break
    const taskTitles: string[] = []
    for (const taskId of recommendation.taskIds) {
      const node = todo.nodeById.value.get(taskId)
      if (node && node.type === 'task') taskTitles.push(node.title)
      if (taskTitles.length >= 2) break
    }
    aiGroups.push({
      id: `ai-${index}-${recommendation.title}`,
      title: recommendation.title,
      reason: recommendation.reason,
      tasks: taskTitles
    })
  }
  if (aiGroups.length) return aiGroups

  return focus.value.items.slice(0, 5).map((item) => ({
    id: item.id,
    title: item.title,
    reason: item.dueDate
      ? `${item.projectTitle} · 到期 ${formatTodoDue(item.dueDate)}`
      : `${item.projectTitle} · ${item.startedToday ? '今天开始' : `计划 ${formatTodoDue(item.effectiveStart)} 开始`}`,
    tasks: []
  }))
})

const lead = computed(() => groups.value[0] ?? null)
const rest = computed(() => groups.value.slice(1, 3))
const matrixCells = computed(() => Math.min(24, Math.max(8, stats.value.open)))

/**
 * Business / Sci-Fi task flow. All rows are measured first, then only the rows
 * that fit together with the overflow ellipsis are kept. This avoids showing a
 * half-clipped "title + reason" group at the bottom.
 */
const flowRef = ref<HTMLElement | null>(null)
const visibleItemCount = ref(Number.POSITIVE_INFINITY)
const visibleGroups = computed(() => groups.value.slice(0, visibleItemCount.value))
const hiddenGroupCount = computed(() =>
  Math.max(0, groups.value.length - visibleGroups.value.length)
)

const FLOW_ELLIPSIS_HEIGHT = 18

async function measureFlow(): Promise<void> {
  const flow = flowRef.value
  if (!flow) return
  // Render every group once so hidden rows can also be measured accurately.
  visibleItemCount.value = Number.POSITIVE_INFINITY
  await nextTick()
  const element = flowRef.value
  if (!element) return
  const items = [...element.querySelectorAll<HTMLElement>('.brief-flow__item')]
  if (items.length === 0) return

  const available = element.clientHeight
  const gap = Number.parseFloat(getComputedStyle(element).rowGap) || 6
  const heights = items.map((item) => item.offsetHeight)
  const total = heights.reduce((sum, height) => sum + height, 0) + gap * (heights.length - 1)
  if (total <= available) {
    visibleItemCount.value = groups.value.length
    return
  }

  let used = 0
  let count = 0
  for (const height of heights) {
    const next = used + (count > 0 ? gap : 0) + height
    if (next + gap + FLOW_ELLIPSIS_HEIGHT <= available) {
      used = next
      count += 1
    } else {
      break
    }
  }
  visibleItemCount.value = Math.min(count, groups.value.length)
}

const statusLabel = computed(() => {
  if (generating.value) return 'GENERATING'
  if (config.value && !config.value.enabled) return 'BRIEF OFF'
  if (brief.value?.parseFailed) return 'PARTIAL'
  if (status.value?.lastStatus === 'error' || (!brief.value && status.value?.lastError)) {
    return 'AI UNAVAILABLE'
  }
  if (!config.value?.ai.providerId || !config.value?.ai.model) return 'NOT CONFIGURED'
  return 'AI BRIEF'
})
const statusError = computed(
  () =>
    status.value?.lastStatus === 'error' ||
    Boolean(!brief.value && status.value?.lastError) ||
    (!config.value?.ai.providerId || !config.value?.ai.model)
)
const generatedLabel = computed(() => {
  const generatedAt = brief.value?.generatedAt
  if (!generatedAt) return '等待首次生成'
  const date = new Date(generatedAt)
  if (Number.isNaN(date.getTime())) return '生成时间未知'
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  return localDateISO(date) === today.value
    ? `今天 ${time}`
    : `${date.getMonth() + 1}.${date.getDate()} ${time}`
})
const errorTitle = computed(
  () => status.value?.lastError ?? workers.error ?? undefined
)

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function updateLayout(width: number, height: number): void {
  if (width < 220 || height < 240) {
    layout.value = 'tiny'
    return
  }
  if (width < 380 && height >= 400) {
    layout.value = 'narrow'
    return
  }
  if (width < 420 || height < 420) {
    layout.value = 'compact'
    return
  }
  layout.value = 'full'
}

watch(
  groups,
  () => {
    visibleItemCount.value = Number.POSITIVE_INFINITY
    void nextTick(measureFlow)
  },
  { flush: 'post' }
)

onMounted(() => {
  if (!root.value) return
  resizeObserver = new ResizeObserver(() => {
    if (!root.value) return
    const rect = root.value.getBoundingClientRect()
    updateLayout(rect.width, rect.height)
    void nextTick(measureFlow)
  })
  resizeObserver.observe(root.value)
  updateLayout(root.value.clientWidth, root.value.clientHeight)
  void nextTick(measureFlow)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <article
    ref="root"
    class="dashboard-brief"
    :class="[
      `is-${props.variant}`,
      `is-layout-${layout}`,
      { 'is-hangar-poster': props.variant === 'hangar' }
    ]"
    :title="errorTitle"
  >
    <template v-if="props.variant === 'hangar'">
      <span class="hg-brief__corner hg-brief__corner--tl" aria-hidden="true" />
      <span class="hg-brief__corner hg-brief__corner--tr" aria-hidden="true" />
      <span class="hg-brief__corner hg-brief__corner--bl" aria-hidden="true" />
      <span class="hg-brief__corner hg-brief__corner--br" aria-hidden="true" />
      <span class="hg-brief__watermark" aria-hidden="true">01</span>
      <span class="hg-brief__scan" aria-hidden="true" />

      <header class="hg-brief__header">
        <div class="hg-brief__meta">
          <span>[00.00_ALPHA]</span>
          <span>{{ issueDate }} / {{ edition }}</span>
          <span class="hg-brief__status" :class="{ 'is-error': statusError }">
            {{ statusLabel }}
          </span>
        </div>

        <div class="hg-brief__title-row">
          <h3 class="hg-brief__title">WORKLOG</h3>
          <span class="hg-brief__mark">HG<br />01</span>
        </div>

        <div class="hg-brief__bars" aria-hidden="true">
          <i /><i />
        </div>
        <p class="hg-brief__subtitle">PRIORITY TO COMPLETION PROGRESSION</p>
      </header>

      <p v-if="deck" class="hg-brief__deck">{{ deck }}</p>

      <div class="hg-brief__telemetry">
        <div><span>OVERDUE</span><strong>{{ pad(stats.overdue) }}</strong></div>
        <div><span>DUE TODAY</span><strong>{{ pad(stats.dueToday) }}</strong></div>
        <div><span>OPEN</span><strong>{{ pad(stats.open) }}</strong></div>
      </div>

      <div v-if="rest.length" class="hg-brief__blocks">
        <article
          v-for="(group, index) in rest"
          :key="group.id"
          class="hg-brief__block"
        >
          <span class="hg-brief__block-label">
            [{{ index === 0 ? 'ALPHA' : 'BETA' }}_{{ pad(index + 2) }}]
          </span>
          <strong>{{ group.title }}</strong>
          <p>{{ group.reason }}</p>
        </article>
      </div>

      <div v-if="lead" class="hg-brief__climax-row">
        <article class="hg-brief__climax">
          <span class="hg-brief__climax-label">[NEXT_ACTION]</span>
          <strong>{{ lead.title }}</strong>
          <p>{{ lead.reason }}</p>
          <span v-if="lead.tasks.length" class="hg-brief__climax-tasks">
            {{ lead.tasks.join(' / ') }}
          </span>
        </article>
        <div class="hg-brief__chevrons" aria-hidden="true">
          <i v-for="chevron in 5" :key="chevron" />
        </div>
      </div>
      <div v-else class="hg-brief__empty">NO PRIORITY SIGNAL</div>

      <div class="hg-brief__ledger">
        <span>[AI]</span>
        <i aria-hidden="true" />
        <span class="hg-brief__ledger-value">
          {{ config?.ai.providerId ?? 'NOT_SET' }}<template v-if="config?.ai.model"> / {{ config.ai.model }}</template>
        </span>
      </div>
      <div class="hg-brief__ledger">
        <span>[CALLS]</span>
        <i aria-hidden="true" />
        <span class="hg-brief__ledger-value">
          {{ pad(status?.callsToday ?? 0) }} / {{ pad(config?.maxCallsPerDay ?? 0) }}
        </span>
      </div>
      <div class="hg-brief__ledger">
        <span>[UPDATED]</span>
        <i aria-hidden="true" />
        <span class="hg-brief__ledger-value">{{ generatedLabel }}</span>
      </div>

      <div class="hg-brief__matrix">
        <div class="hg-brief__matrix-head">
          <span>[TASK_MATRIX]</span>
          <span>{{ pad(stats.open) }} OPEN</span>
        </div>
        <div class="hg-brief__matrix-grid" aria-hidden="true">
          <i
            v-for="cell in matrixCells"
            :key="cell"
            :class="{ 'is-hot': cell <= stats.overdue }"
          />
        </div>
        <div class="hg-brief__barcode" aria-hidden="true" />
      </div>
    </template>

    <template v-else>
      <header class="dashboard-brief__masthead">
        <div class="dashboard-brief__brand">
          <span class="dashboard-brief__wordmark">THE DAILY DITTO</span>
          <span class="dashboard-brief__wordmark-zh">今日工作日报</span>
        </div>
        <span
          class="dashboard-brief__status"
          :class="{ 'is-error': statusError }"
        >
          {{ statusLabel }}
        </span>
      </header>

      <div class="dashboard-brief__dateline">
        <span>{{ issueDate }}</span>
        <span>{{ edition }} EDITION</span>
      </div>

      <h3 class="dashboard-brief__headline">{{ headline }}</h3>
      <p v-if="deck" class="dashboard-brief__deck">{{ deck }}</p>

      <div v-if="groups.length" ref="flowRef" class="brief-flow">
        <article
          v-for="(group, index) in visibleGroups"
          :key="group.id"
          class="brief-flow__item"
        >
          <span class="brief-flow__index">{{ pad(index + 1) }}</span>
          <div class="brief-flow__copy">
            <strong>{{ group.title }}</strong>
            <p v-if="group.reason">{{ group.reason }}</p>
            <span v-if="group.tasks.length" class="brief-flow__hint">
              {{ group.tasks.join(' · ') }}
            </span>
          </div>
        </article>
        <span
          v-if="hiddenGroupCount > 0"
          class="brief-flow__more"
          :aria-label="`${hiddenGroupCount} more items`"
        >
          …
        </span>
      </div>

      <div v-else class="dashboard-brief__empty">
        <strong>暂无重点</strong>
        <span>打开 Tasks，先挑一件今天要做的事。</span>
      </div>

      <footer class="dashboard-brief__foot">
        <span class="dashboard-brief__updated">
          <i aria-hidden="true" />
          {{ generatedLabel }}
        </span>
        <span class="dashboard-brief__action">
          OPEN TASKS
          <ArrowUpRight :size="12" :stroke-width="1.7" />
        </span>
      </footer>
    </template>
  </article>
</template>

<style scoped>
.dashboard-brief {
  --db-fg: var(--text);
  --db-soft: var(--text-soft);
  --db-muted: var(--text-muted);
  --db-faint: var(--text-faint);
  --db-accent: var(--accent);
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 0;
  padding: 16px 18px;
  color: var(--db-fg);
}

.dashboard-brief__masthead {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 0;
}

.dashboard-brief__brand {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.dashboard-brief__wordmark {
  overflow: hidden;
  color: var(--db-fg);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-brief__wordmark-zh {
  flex: 0 0 auto;
  color: var(--db-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.dashboard-brief__status {
  flex: 0 0 auto;
  color: var(--db-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.dashboard-brief__status.is-error {
  color: var(--danger);
}

.dashboard-brief__dateline {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  color: var(--db-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.dashboard-brief__dateline span + span {
  padding-left: 0;
  border-left: 0;
}

.dashboard-brief__headline {
  display: -webkit-box;
  flex: 0 0 auto;
  margin: 0;
  overflow: hidden;
  color: var(--db-fg);
  font-family: var(--font-display);
  font-size: clamp(28px, 2.35vw, 36px);
  font-weight: 500;
  letter-spacing: -0.04em;
  line-height: 1.1;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.dashboard-brief__deck {
  display: -webkit-box;
  flex: 0 0 auto;
  margin: 0;
  overflow: hidden;
  color: var(--db-muted);
  font-family: var(--font-body);
  font-size: 12.5px;
  line-height: 1.6;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.dashboard-brief__empty {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 3px;
  justify-content: center;
  min-height: 0;
  border: 0;
  color: var(--db-muted);
}

.dashboard-brief__empty strong {
  color: var(--db-soft);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 500;
}

.dashboard-brief__empty span {
  font-family: var(--font-body);
  font-size: 10.5px;
}

.dashboard-brief__foot {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 0;
  border: 0;
  color: var(--db-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.dashboard-brief__updated {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-brief__updated i {
  flex: 0 0 auto;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--db-accent);
}

.dashboard-brief__action {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 5px;
  align-items: center;
  color: var(--db-accent);
  white-space: nowrap;
}

/* Business / Sci-Fi sequential brief ---------------------------------------- */

/*
 * The wireframe rectangles are ranges, not visible boxes. The top section keeps
 * the existing masthead / headline / summary; everything below is one
 * sequential list of task descriptions, flowing until the surface runs out of
 * height. No borders or filled card backgrounds are used.
 */
.brief-flow {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  /* Half-width text column: rows wrap sooner, consume more height, and the
   * lowest items are pushed out of the clipped list. */
  width: 50%;
  min-height: 0;
  gap: 6px;
  overflow: hidden;
  opacity: 0.7;
}

.brief-flow__item {
  display: flex;
  flex: 0 0 auto;
  gap: 9px;
  align-items: flex-start;
  min-width: 0;
  padding: 4px 0 5px;
}

.brief-flow__index {
  flex: 0 0 auto;
  color: var(--db-accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  line-height: 1.45;
}

.brief-flow__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.brief-flow__copy strong {
  display: -webkit-box;
  overflow: hidden;
  color: var(--db-fg);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.brief-flow__copy p {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--db-muted);
  font-family: var(--font-body);
  font-size: 10.5px;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.brief-flow__hint {
  overflow: hidden;
  color: var(--db-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-brief.is-layout-compact .brief-flow,
.dashboard-brief.is-layout-narrow .brief-flow,
.dashboard-brief.is-layout-tiny .brief-flow {
  gap: 4px;
}

.dashboard-brief.is-layout-compact .brief-flow__item,
.dashboard-brief.is-layout-narrow .brief-flow__item,
.dashboard-brief.is-layout-tiny .brief-flow__item {
  gap: 7px;
  padding: 3px 0 4px;
}

.dashboard-brief.is-layout-compact .brief-flow__copy strong,
.dashboard-brief.is-layout-narrow .brief-flow__copy strong {
  font-size: 11.5px;
  -webkit-line-clamp: 2;
}

.dashboard-brief.is-layout-compact .brief-flow__copy p,
.dashboard-brief.is-layout-narrow .brief-flow__copy p,
.dashboard-brief.is-layout-compact .brief-flow__hint,
.dashboard-brief.is-layout-narrow .brief-flow__hint {
  display: none;
}

.dashboard-brief.is-layout-tiny .brief-flow__copy strong {
  font-size: 10.5px;
  -webkit-line-clamp: 1;
}

.dashboard-brief.is-layout-tiny .brief-flow__copy p,
.dashboard-brief.is-layout-tiny .brief-flow__hint {
  display: none;
}

.brief-flow__more {
  flex: 0 0 auto;
  padding-left: 9px;
  color: var(--db-muted);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1;
  letter-spacing: 0.14em;
}

.dashboard-brief.is-business.is-layout-compact .dashboard-brief__deck,
.dashboard-brief.is-scifi.is-layout-compact .dashboard-brief__deck,
.dashboard-brief.is-business.is-layout-narrow .dashboard-brief__deck,
.dashboard-brief.is-scifi.is-layout-narrow .dashboard-brief__deck {
  display: -webkit-box;
  -webkit-line-clamp: 1;
}

/* The Sci-Fi focus slot is narrow; drop the Chinese subtitle so the masthead
 * wordmark and AI status both stay readable. */
.dashboard-brief.is-scifi .dashboard-brief__wordmark-zh {
  display: none;
}

/* Hangar edition: a monochrome technical poster, not an editorial column. */
.dashboard-brief.is-hangar-poster {
  --hg-poster-ink: var(--hg-ink, #1a1a21);
  --hg-poster-paper: var(--hg-paper, #ffffff);
  --hg-poster-accent: var(--hg-accent, #0066ec);
  position: relative;
  gap: 0;
  padding: 12px 11px 9px;
  overflow: hidden;
  background: var(--hg-poster-paper);
  color: var(--hg-poster-ink);
  font-family: var(--font-body);
}

.dashboard-brief.is-hangar-poster > :not(.hg-brief__scan):not(.hg-brief__watermark):not(.hg-brief__corner) {
  position: relative;
  z-index: 1;
}

.hg-brief__scan {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent 0,
    transparent 3px,
    rgb(26 26 33 / 2.2%) 3px,
    rgb(26 26 33 / 2.2%) 4px
  );
  pointer-events: none;
}

.hg-brief__corner {
  position: absolute;
  z-index: 2;
  width: 12px;
  height: 12px;
  color: var(--hg-poster-ink);
  opacity: 0.55;
  pointer-events: none;
}

.hg-brief__corner--tl {
  top: 5px;
  left: 5px;
  border-top: 1px solid currentColor;
  border-left: 1px solid currentColor;
}

.hg-brief__corner--tr {
  top: 5px;
  right: 5px;
  border-top: 1px solid currentColor;
  border-right: 1px solid currentColor;
}

.hg-brief__corner--bl {
  bottom: 5px;
  left: 5px;
  border-bottom: 1px solid currentColor;
  border-left: 1px solid currentColor;
}

.hg-brief__corner--br {
  right: 5px;
  bottom: 5px;
  border-right: 1px solid currentColor;
  border-bottom: 1px solid currentColor;
}

.hg-brief__watermark {
  position: absolute;
  right: -9px;
  bottom: 30px;
  z-index: 0;
  color: transparent;
  font-family: var(--font-display);
  font-size: 108px;
  font-weight: 700;
  letter-spacing: -0.1em;
  line-height: 0.72;
  opacity: 0.12;
  pointer-events: none;
  -webkit-text-stroke: 1px var(--hg-poster-ink);
}

.hg-brief__header {
  flex: 0 0 auto;
}

.hg-brief__meta {
  display: flex;
  gap: 7px;
  align-items: center;
  color: color-mix(in srgb, var(--hg-poster-ink) 62%, transparent);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.hg-brief__status {
  margin-left: auto;
  color: var(--hg-poster-accent);
  font-weight: 600;
}

.hg-brief__status.is-error {
  color: #b13c45;
}

.hg-brief__title-row {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  justify-content: space-between;
  margin-top: 3px;
}

.hg-brief__title {
  margin: 0;
  color: var(--hg-poster-ink);
  font-family: var(--font-display);
  font-size: 48px;
  font-weight: 700;
  letter-spacing: -0.09em;
  line-height: 0.82;
  white-space: nowrap;
}

.hg-brief__mark {
  display: grid;
  flex: 0 0 auto;
  width: 28px;
  height: 30px;
  margin-bottom: 2px;
  border: 1px solid color-mix(in srgb, var(--hg-poster-ink) 55%, transparent);
  color: color-mix(in srgb, var(--hg-poster-ink) 70%, transparent);
  font-family: var(--font-mono);
  font-size: 6px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.2;
  text-align: center;
  place-content: center;
}

.hg-brief__bars {
  display: flex;
  gap: 6px;
  height: 6px;
  margin-top: 7px;
}

.hg-brief__bars i {
  display: block;
  height: 100%;
  background: var(--hg-poster-ink);
}

.hg-brief__bars i:first-child {
  flex: 4;
}

.hg-brief__bars i:last-child {
  flex: 1;
}

.hg-brief__subtitle {
  margin: 6px 0 0;
  color: color-mix(in srgb, var(--hg-poster-ink) 82%, transparent);
  font-family: var(--font-display);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.08em;
  line-height: 1;
}

.hg-brief__deck {
  display: -webkit-box;
  flex: 0 0 auto;
  margin: 9px 0 0;
  overflow: hidden;
  color: color-mix(in srgb, var(--hg-poster-ink) 68%, transparent);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}

.hg-brief__telemetry {
  display: flex;
  flex: 0 0 auto;
  gap: 16px;
  align-items: flex-end;
  margin-top: 9px;
}

.hg-brief__telemetry div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.hg-brief__telemetry span {
  color: color-mix(in srgb, var(--hg-poster-ink) 58%, transparent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.hg-brief__telemetry strong {
  color: var(--hg-poster-ink);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.04em;
  line-height: 0.9;
}

.hg-brief__blocks {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.hg-brief__block {
  min-width: 0;
}

.hg-brief__block-label {
  display: block;
  color: var(--hg-poster-accent);
  font-family: var(--font-mono);
  font-size: 6px;
  font-weight: 600;
  letter-spacing: 0.06em;
  line-height: 1;
}

.hg-brief__block strong {
  display: block;
  margin-top: 2px;
  color: var(--hg-poster-ink);
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.12;
}

.hg-brief__block p {
  display: -webkit-box;
  margin: 3px 0 0;
  overflow: hidden;
  color: color-mix(in srgb, var(--hg-poster-ink) 68%, transparent);
  font-family: var(--font-body);
  font-size: 7.5px;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.hg-brief__climax-row {
  display: flex;
  flex: 0 0 auto;
  gap: 6px;
  align-items: stretch;
  margin-top: 9px;
}

.hg-brief__climax {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  padding: 7px 8px 7px;
  background: var(--hg-poster-ink);
  color: var(--hg-poster-paper);
}

.hg-brief__climax-label {
  color: color-mix(in srgb, var(--hg-poster-paper) 58%, transparent);
  font-family: var(--font-mono);
  font-size: 5.5px;
  letter-spacing: 0.08em;
}

.hg-brief__climax strong {
  display: -webkit-box;
  margin-top: 3px;
  overflow: hidden;
  color: var(--hg-poster-paper);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.15;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.hg-brief__climax p {
  display: -webkit-box;
  margin: 3px 0 0;
  overflow: hidden;
  color: color-mix(in srgb, var(--hg-poster-paper) 76%, transparent);
  font-family: var(--font-body);
  font-size: 7.5px;
  line-height: 1.4;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.hg-brief__climax-tasks {
  overflow: hidden;
  margin-top: 4px;
  color: color-mix(in srgb, var(--hg-poster-paper) 52%, transparent);
  font-family: var(--font-mono);
  font-size: 5.5px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hg-brief__chevrons {
  display: flex;
  flex: 0 0 46px;
  gap: 3px;
  align-items: stretch;
  min-height: 42px;
}

.hg-brief__chevrons i {
  display: block;
  flex: 1;
  background: var(--hg-poster-ink);
  clip-path: polygon(0 0, 68% 50%, 0 100%, 34% 100%, 100% 50%, 34% 0);
}

.hg-brief__empty {
  margin-top: 9px;
  padding: 8px;
  background: var(--hg-poster-ink);
  color: var(--hg-poster-paper);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.hg-brief__ledger {
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
  align-items: baseline;
  margin-top: 6px;
  color: color-mix(in srgb, var(--hg-poster-ink) 52%, transparent);
  font-family: var(--font-mono);
  font-size: 5.5px;
  letter-spacing: 0.04em;
  line-height: 1.2;
}

.hg-brief__ledger i {
  flex: 1;
  min-width: 8px;
  border-bottom: 1px dotted color-mix(in srgb, var(--hg-poster-ink) 25%, transparent);
}

.hg-brief__ledger-value {
  max-width: 62%;
  overflow: hidden;
  color: color-mix(in srgb, var(--hg-poster-ink) 74%, transparent);
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hg-brief__matrix {
  flex: 0 0 auto;
  margin-top: auto;
  padding-top: 12px;
}

.hg-brief__matrix-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: color-mix(in srgb, var(--hg-poster-ink) 50%, transparent);
  font-family: var(--font-mono);
  font-size: 5.5px;
  letter-spacing: 0.06em;
}

.hg-brief__matrix-grid {
  display: grid;
  grid-template-columns: repeat(13, minmax(0, 1fr));
  gap: 2px;
  margin-top: 4px;
}

.hg-brief__matrix-grid i {
  height: 6px;
  background: color-mix(in srgb, var(--hg-poster-ink) 14%, transparent);
}

.hg-brief__matrix-grid i.is-hot {
  background: var(--hg-poster-ink);
}

.hg-brief__barcode {
  height: 15px;
  margin-top: 7px;
  background: repeating-linear-gradient(
    90deg,
    var(--hg-poster-ink) 0,
    var(--hg-poster-ink) 1px,
    transparent 1px,
    transparent 3px,
    var(--hg-poster-ink) 3px,
    var(--hg-poster-ink) 4px,
    transparent 4px,
    transparent 8px
  );
  opacity: 0.55;
}

.dashboard-brief.is-hangar-poster.is-layout-compact {
  padding: 10px 11px 8px;
}

.dashboard-brief.is-hangar-poster.is-layout-compact .hg-brief__title {
  font-size: 36px;
}

.dashboard-brief.is-hangar-poster.is-layout-compact .hg-brief__deck {
  display: none;
}

.dashboard-brief.is-hangar-poster.is-layout-compact .hg-brief__blocks .hg-brief__block:nth-child(2) {
  display: none;
}

.dashboard-brief.is-hangar-poster.is-layout-compact .hg-brief__blocks {
  gap: 6px;
  margin-top: 8px;
}

.dashboard-brief.is-hangar-poster.is-layout-compact .hg-brief__climax-row {
  margin-top: 7px;
}

.dashboard-brief.is-hangar-poster.is-layout-compact .hg-brief__matrix {
  display: none;
}

@media (max-width: 1180px) {
  .dashboard-brief:not(.is-layout-tiny) {
    padding: 11px 12px;
  }
}

/* Retro-Futurism: the brief is a measured service log, not an editorial page. */
.dashboard-brief.is-retro-futurism {
  gap: 6px;
  padding: 0;
  color: var(--rtf-ink);
  font-family: var(--font-body);
}

.dashboard-brief.is-retro-futurism .dashboard-brief__masthead {
  padding-bottom: 5px;
  border-bottom: 1px solid var(--rtf-ink);
}

.dashboard-brief.is-retro-futurism .dashboard-brief__brand {
  gap: 7px;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__wordmark {
  color: var(--rtf-ink);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 600;
  letter-spacing: 0.09em;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__wordmark-zh {
  color: var(--rtf-muted);
  font-size: 7px;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__status {
  color: var(--rtf-red);
  font-size: 7px;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__status.is-error {
  color: var(--rtf-ink);
}

.dashboard-brief.is-retro-futurism .dashboard-brief__dateline {
  color: var(--rtf-muted);
  font-size: 6.5px;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__headline {
  color: var(--rtf-ink);
  font-family: var(--font-display);
  font-size: clamp(18px, 1.5vw, 24px);
  font-weight: 400;
  letter-spacing: 0;
  line-height: 0.95;
  -webkit-line-clamp: 2;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__deck {
  display: none;
}

.dashboard-brief.is-retro-futurism .brief-flow {
  width: 100%;
  gap: 0;
  opacity: 1;
}

.dashboard-brief.is-retro-futurism .brief-flow__item {
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px solid var(--rtf-hair);
}

.dashboard-brief.is-retro-futurism .brief-flow__index {
  color: var(--rtf-red);
  font-size: 7px;
}

.dashboard-brief.is-retro-futurism .brief-flow__copy {
  gap: 1px;
}

.dashboard-brief.is-retro-futurism .brief-flow__copy strong {
  color: var(--rtf-ink);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.35;
  -webkit-line-clamp: 1;
}

.dashboard-brief.is-retro-futurism .brief-flow__copy p {
  color: var(--rtf-muted);
  font-size: 8px;
  line-height: 1.4;
  -webkit-line-clamp: 1;
}

.dashboard-brief.is-retro-futurism .brief-flow__hint {
  color: var(--rtf-muted);
  font-size: 6.5px;
}

.dashboard-brief.is-retro-futurism .brief-flow__more {
  padding-left: 0;
  color: var(--rtf-red);
  font-size: 11px;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__foot {
  margin-top: auto;
  padding-top: 4px;
  border-top: 1px solid var(--rtf-ink);
  color: var(--rtf-muted);
  font-size: 6.5px;
}

.dashboard-brief.is-retro-futurism .dashboard-brief__updated i {
  border-radius: 0;
  background: var(--rtf-red);
}

.dashboard-brief.is-retro-futurism .dashboard-brief__action {
  color: var(--rtf-red);
}

.dashboard-brief.is-retro-futurism.is-layout-compact .dashboard-brief__deck,
.dashboard-brief.is-retro-futurism.is-layout-narrow .dashboard-brief__deck,
.dashboard-brief.is-retro-futurism.is-layout-tiny .dashboard-brief__deck {
  display: none;
}

.dashboard-brief.is-retro-futurism.is-layout-compact .brief-flow__copy p,
.dashboard-brief.is-retro-futurism.is-layout-narrow .brief-flow__copy p,
.dashboard-brief.is-retro-futurism.is-layout-tiny .brief-flow__copy p {
  display: none;
}

/* Techwear: a compact operator log inside the frosted brief plate. */
.dashboard-brief.is-techwear {
  gap: 5px;
  padding: 9px 0 0;
  color: var(--text);
}

.dashboard-brief.is-techwear .dashboard-brief__masthead {
  padding-bottom: 5px;
  border-bottom: 1px solid rgb(255 255 255 / 8%);
}

.dashboard-brief.is-techwear .dashboard-brief__brand {
  gap: 6px;
}

.dashboard-brief.is-techwear .dashboard-brief__wordmark {
  display: none;
}

.dashboard-brief.is-techwear .dashboard-brief__wordmark-zh {
  display: none;
}

.dashboard-brief.is-techwear .dashboard-brief__status {
  color: var(--text-muted);
  font-size: 6.5px;
}

.dashboard-brief.is-techwear .dashboard-brief__status.is-error {
  color: #ff8b78;
}

.dashboard-brief.is-techwear .dashboard-brief__dateline {
  color: var(--text-faint);
  font-size: 6px;
}

.dashboard-brief.is-techwear .dashboard-brief__headline {
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(16px, 1.3vw, 21px);
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.05;
  -webkit-line-clamp: 2;
}

.dashboard-brief.is-techwear .dashboard-brief__deck {
  display: none;
}

.dashboard-brief.is-techwear .brief-flow {
  width: 100%;
  gap: 0;
  opacity: 1;
}

.dashboard-brief.is-techwear .brief-flow__item {
  gap: 7px;
  padding: 4px 0;
  border-bottom: 1px solid rgb(255 255 255 / 6%);
}

.dashboard-brief.is-techwear .brief-flow__index {
  color: var(--text-muted);
  font-size: 7px;
}

.dashboard-brief.is-techwear .brief-flow__copy {
  gap: 0;
}

.dashboard-brief.is-techwear .brief-flow__copy strong {
  color: var(--text);
  font-family: var(--font-body);
  font-size: 9px;
  font-weight: 500;
  line-height: 1.35;
  -webkit-line-clamp: 1;
}

.dashboard-brief.is-techwear .brief-flow__copy p {
  color: var(--text-muted);
  font-size: 7.5px;
  line-height: 1.35;
  -webkit-line-clamp: 1;
}

.dashboard-brief.is-techwear .brief-flow__hint {
  color: var(--text-faint);
  font-size: 6px;
}

.dashboard-brief.is-techwear .brief-flow__more {
  padding-left: 0;
  color: var(--text-muted);
  font-size: 10px;
}

.dashboard-brief.is-techwear .dashboard-brief__empty {
  gap: 2px;
  color: var(--text-faint);
}

.dashboard-brief.is-techwear .dashboard-brief__empty strong {
  color: var(--text-soft);
  font-size: 11px;
}

.dashboard-brief.is-techwear .dashboard-brief__empty span {
  font-size: 8px;
}

.dashboard-brief.is-techwear .dashboard-brief__foot {
  margin-top: auto;
  padding-top: 4px;
  border-top: 1px solid rgb(255 255 255 / 8%);
  color: var(--text-faint);
  font-size: 6px;
}

.dashboard-brief.is-techwear .dashboard-brief__updated i {
  border-radius: 50%;
  background: var(--text-faint);
}

.dashboard-brief.is-techwear .dashboard-brief__action {
  color: var(--text-soft);
}

.dashboard-brief.is-techwear.is-layout-compact .dashboard-brief__deck,
.dashboard-brief.is-techwear.is-layout-narrow .dashboard-brief__deck,
.dashboard-brief.is-techwear.is-layout-tiny .dashboard-brief__deck {
  display: none;
}

.dashboard-brief.is-techwear.is-layout-compact .brief-flow__copy p,
.dashboard-brief.is-techwear.is-layout-narrow .brief-flow__copy p,
.dashboard-brief.is-techwear.is-layout-tiny .brief-flow__copy p {
  display: none;
}
</style>
