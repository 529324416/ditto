<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Pencil, Plus, Trash2 } from '@lucide/vue'
import {
  TIMELINE_CARD_HEIGHT,
  TIMELINE_CARD_WIDTH,
  TIMELINE_INTERVALS,
  TIMELINE_MAX_NODES,
  createTimelineId,
  layoutTimelineDocument,
  parseTimelineDocument,
  serializeTimelineDocument,
  timelineDateAtAxisPosition,
  timelineToday,
  type NotesTimelineDocument,
  type TimelineInterval,
  type TimelineOrientation,
  type TimelineRenderMode,
  type TimelineNode
} from '@renderer/features/notes/timeline'
import {
  defaultTimelineViewSettings,
  readTimelineViewSettings,
  writeTimelineViewSettings,
  type TimelineViewSettings
} from '@renderer/features/notes/timeline-storage'
import {
  notesDocumentDraft,
  updateDocumentDraft
} from '@renderer/features/notes/store'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import UiSelect from '@renderer/ui/UiSelect.vue'
import NotesConfirmModal from './NotesConfirmModal.vue'
import NotesTimelineEditorModal from './NotesTimelineEditorModal.vue'

const props = defineProps<{ documentId: string }>()

const HORIZONTAL_AXIS_PADDING = TIMELINE_CARD_WIDTH / 2 + 24
const VERTICAL_AXIS_PADDING = TIMELINE_CARD_HEIGHT / 2 + 24
const CROSS_PADDING = 24
const AXIS_HIT_HEIGHT = 36
const MIN_PROPORTIONAL_AXIS = 120

const INTERVAL_LABELS: Record<TimelineInterval, string> = {
  day: 'DAY',
  week: 'WEEK',
  month: 'MONTH',
  quarter: '3 MONTHS',
  'half-year': 'HALF YEAR',
  year: 'YEAR'
}
const intervalOptions = TIMELINE_INTERVALS.map((value) => ({
  value,
  label: INTERVAL_LABELS[value]
}))

const timeline = ref<NotesTimelineDocument>({ nodes: [] })
const parseError = ref<string | null>(null)
const lastSerialized = ref('')
const viewportRef = ref<HTMLElement | null>(null)
const viewportWidth = ref(0)
const viewportHeight = ref(0)
const deleteTargetId = ref<string | null>(null)
const workspace = useWorkspaceStore()
const workspaceId = computed(() => workspace.state.current?.id ?? null)
const settings = reactive<TimelineViewSettings>(defaultTimelineViewSettings())

interface TimelineMenuState {
  open: boolean
  x: number
  y: number
  kind: 'surface' | 'axis' | 'node'
  nodeId: string | null
  date: string | null
}

const menu = reactive<TimelineMenuState>({
  open: false,
  x: 0,
  y: 0,
  kind: 'surface',
  nodeId: null,
  date: null
})

const editor = reactive<{
  open: boolean
  mode: 'create' | 'edit'
  nodeId: string | null
  date: string
  title: string
  description: string
}>({
  open: false,
  mode: 'create',
  nodeId: null,
  date: '',
  title: '',
  description: ''
})

const documentDraft = computed(() => notesDocumentDraft(props.documentId))
const horizontal = computed(() => settings.orientation === 'horizontal')
const alongViewportLength = computed(() =>
  horizontal.value ? viewportWidth.value : viewportHeight.value
)
const crossViewportLength = computed(() =>
  horizontal.value ? viewportHeight.value : viewportWidth.value
)
const alongPadding = computed(() =>
  horizontal.value ? HORIZONTAL_AXIS_PADDING : VERTICAL_AXIS_PADDING
)
const availableAxisLength = computed(() => {
  if (settings.renderMode === 'fixed') return MIN_PROPORTIONAL_AXIS
  return Math.max(
    alongViewportLength.value - alongPadding.value * 2,
    MIN_PROPORTIONAL_AXIS
  )
})
const layout = computed(() =>
  layoutTimelineDocument(timeline.value.nodes, {
    orientation: settings.orientation,
    renderMode: settings.renderMode,
    interval: settings.interval,
    availableAxisLength: availableAxisLength.value,
    cardWidth: TIMELINE_CARD_WIDTH,
    cardHeight: TIMELINE_CARD_HEIGHT
  })
)
const worldAlongLength = computed(() => {
  const current = layout.value
  if (!current) return 0
  return Math.max(
    alongViewportLength.value,
    current.axisLength + alongPadding.value * 2
  )
})
const worldCrossLength = computed(() => {
  const current = layout.value
  if (!current) return 0
  return Math.max(
    crossViewportLength.value,
    current.negativeExtent + current.positiveExtent + CROSS_PADDING * 2
  )
})
const axisAlongStart = computed(() => {
  const current = layout.value
  if (!current) return 0
  return (worldAlongLength.value - current.axisLength) / 2
})
const axisCrossCentered = computed(() => {
  const current = layout.value
  if (!current) return false
  const extent = Math.max(current.negativeExtent, current.positiveExtent)
  return crossViewportLength.value >= extent * 2 + CROSS_PADDING * 2
})
const axisCrossStart = computed(() => {
  const current = layout.value
  if (!current) return 0
  if (axisCrossCentered.value) return crossViewportLength.value / 2
  const content = current.negativeExtent + current.positiveExtent
  return (worldCrossLength.value - content) / 2 + current.negativeExtent
})
const worldWidth = computed(() =>
  horizontal.value ? worldAlongLength.value : worldCrossLength.value
)
const worldHeight = computed(() =>
  horizontal.value ? worldCrossLength.value : worldAlongLength.value
)
const axisX = computed(() => (horizontal.value ? axisAlongStart.value : axisCrossStart.value))
const axisY = computed(() => (horizontal.value ? axisCrossStart.value : axisAlongStart.value))
const canAddMilestone = computed(() => timeline.value.nodes.length < TIMELINE_MAX_NODES)

const axisStyle = computed(() => {
  const current = layout.value
  if (!current) return {}
  return horizontal.value
    ? {
        left: `${axisX.value}px`,
        top: `${axisY.value}px`,
        width: `${current.axisLength}px`,
        height: '2px'
      }
    : {
        left: `${axisX.value}px`,
        top: `${axisY.value}px`,
        width: '2px',
        height: `${current.axisLength}px`
      }
})
const axisHitStyle = computed(() => {
  const current = layout.value
  if (!current) return {}
  return horizontal.value
    ? {
        left: `${axisX.value}px`,
        top: `${axisY.value - AXIS_HIT_HEIGHT / 2}px`,
        width: `${current.axisLength}px`,
        height: `${AXIS_HIT_HEIGHT}px`
      }
    : {
        left: `${axisX.value - AXIS_HIT_HEIGHT / 2}px`,
        top: `${axisY.value}px`,
        width: `${AXIS_HIT_HEIGHT}px`,
        height: `${current.axisLength}px`
      }
})

const milestones = computed(() =>
  (layout.value?.nodes ?? []).map((entry) => {
    const isHorizontal = layout.value?.orientation === 'horizontal'
    const cardLeft = isHorizontal
      ? axisX.value + entry.cardAlongStart
      : axisX.value + entry.cardCrossStart
    const cardTop = isHorizontal
      ? axisY.value + entry.cardCrossStart
      : axisY.value + entry.cardAlongStart
    const width = isHorizontal ? entry.cardAlongSize : entry.cardCrossSize
    const height = isHorizontal ? entry.cardCrossSize : entry.cardAlongSize
    const stemStart =
      entry.side === 'negative' ? entry.cardCrossStart + entry.cardCrossSize : 0
    const stemLength =
      entry.side === 'negative'
        ? -(entry.cardCrossStart + entry.cardCrossSize)
        : entry.cardCrossStart
    const stemStyle = isHorizontal
      ? {
          left: `${axisX.value + entry.along}px`,
          top: `${axisY.value + stemStart}px`,
          width: '1px',
          height: `${stemLength}px`
        }
      : {
          left: `${axisX.value + stemStart}px`,
          top: `${axisY.value + entry.along}px`,
          width: `${stemLength}px`,
          height: '1px'
        }
    const dotStyle = isHorizontal
      ? { left: `${axisX.value + entry.along}px`, top: `${axisY.value}px` }
      : { left: `${axisX.value}px`, top: `${axisY.value + entry.along}px` }
    return {
      ...entry,
      cardStyle: {
        left: `${cardLeft}px`,
        top: `${cardTop}px`,
        width: `${width}px`,
        height: `${height}px`
      },
      stemStyle,
      dotStyle
    }
  })
)
const ticks = computed(() => {
  const current = layout.value
  if (!current) return []
  const isHorizontal = current.orientation === 'horizontal'
  return current.ticks.map((tick) => ({
    ...tick,
    tickStyle: isHorizontal
      ? { left: `${axisX.value + tick.position}px`, top: `${axisY.value - 5}px` }
      : { left: `${axisX.value - 5}px`, top: `${axisY.value + tick.position}px` },
    labelStyle: isHorizontal
      ? { left: `${axisX.value + tick.position}px`, top: `${axisY.value + 9}px` }
      : { left: `${axisX.value + 9}px`, top: `${axisY.value + tick.position}px` }
  }))
})
const menuNode = computed<TimelineNode | null>(() =>
  menu.nodeId ? (timeline.value.nodes.find((node) => node.id === menu.nodeId) ?? null) : null
)
const deleteTargetTitle = computed(() => {
  const node = timeline.value.nodes.find((entry) => entry.id === deleteTargetId.value)
  return node?.title || 'this milestone'
})

function loadFromDraft(): void {
  const parsed = parseTimelineDocument(documentDraft.value)
  timeline.value = parsed.document
  parseError.value = parsed.error
  lastSerialized.value = documentDraft.value
  menu.open = false
  editor.open = false
  editor.nodeId = null
  deleteTargetId.value = null
}

function commit(): void {
  const text = serializeTimelineDocument(timeline.value)
  if (text === lastSerialized.value) return
  lastSerialized.value = text
  updateDocumentDraft(props.documentId, text)
}

function measure(): void {
  viewportWidth.value = viewportRef.value?.clientWidth ?? 0
  viewportHeight.value = viewportRef.value?.clientHeight ?? 0
}

function closeMenu(): void {
  menu.open = false
}

function openMenuAt(
  event: MouseEvent,
  kind: TimelineMenuState['kind'],
  nodeId: string | null = null,
  date: string | null = null
): void {
  event.preventDefault()
  event.stopPropagation()
  const width = 238
  const height = kind === 'node' ? 152 : 122
  menu.open = true
  menu.kind = kind
  menu.nodeId = nodeId
  menu.date = date
  menu.x = Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8))
  menu.y = Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8))
}

function onViewportContextMenu(event: MouseEvent): void {
  openMenuAt(event, 'surface', null, timelineToday())
}

function onAxisContextMenu(event: MouseEvent): void {
  const current = layout.value
  const rect = (event.currentTarget as HTMLElement | null)?.getBoundingClientRect()
  if (!current || !rect) {
    openMenuAt(event, 'surface', null, timelineToday())
    return
  }
  const isHorizontal = current.orientation === 'horizontal'
  const size = isHorizontal ? rect.width : rect.height
  if (size <= 0) {
    openMenuAt(event, 'surface', null, timelineToday())
    return
  }
  const fraction = isHorizontal
    ? (event.clientX - rect.left) / rect.width
    : (event.clientY - rect.top) / rect.height
  const position = Math.min(1, Math.max(0, fraction)) * current.axisLength
  const date = timelineDateAtAxisPosition(
    current.range,
    current.renderMode,
    current.interval,
    current.axisLength,
    position
  )
  openMenuAt(event, 'axis', null, date)
}

function onOrientationChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (value === 'horizontal' || value === 'vertical') {
    settings.orientation = value as TimelineOrientation
  }
}

function onRenderModeChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (value === 'proportional' || value === 'fixed') {
    settings.renderMode = value as TimelineRenderMode
  }
}

function onIntervalChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (value && (TIMELINE_INTERVALS as readonly string[]).includes(value)) {
    settings.interval = value as TimelineInterval
  }
}

function onNodeContextMenu(event: MouseEvent, node: TimelineNode): void {
  openMenuAt(event, 'node', node.id)
}

function openCreateEditor(date: string): void {
  editor.mode = 'create'
  editor.nodeId = null
  editor.date = date
  editor.title = ''
  editor.description = ''
  editor.open = true
}

function openEditEditor(node: TimelineNode): void {
  editor.mode = 'edit'
  editor.nodeId = node.id
  editor.date = node.date
  editor.title = node.title
  editor.description = node.description
  editor.open = true
}

function closeEditor(): void {
  editor.open = false
  editor.nodeId = null
  if (documentDraft.value !== lastSerialized.value) loadFromDraft()
}

function createFromMenu(): void {
  const date = menu.date ?? timelineToday()
  closeMenu()
  if (!canAddMilestone.value) return
  openCreateEditor(date)
}

function editFromMenu(): void {
  const node = menuNode.value
  closeMenu()
  if (node) openEditEditor(node)
}

function requestDeleteFromMenu(): void {
  const id = menu.nodeId
  closeMenu()
  if (id) deleteTargetId.value = id
}

function confirmDelete(): void {
  const id = deleteTargetId.value
  deleteTargetId.value = null
  if (!id) return
  timeline.value.nodes = timeline.value.nodes.filter((node) => node.id !== id)
  commit()
}

function saveEditor(payload: { date: string; title: string; description: string }): void {
  if (editor.mode === 'create') {
    if (!canAddMilestone.value) {
      closeEditor()
      return
    }
    const ids = new Set(timeline.value.nodes.map((node) => node.id))
    let id = createTimelineId()
    while (ids.has(id)) id = createTimelineId()
    timeline.value.nodes.push({
      id,
      date: payload.date,
      title: payload.title,
      description: payload.description
    })
  } else {
    const node = timeline.value.nodes.find((entry) => entry.id === editor.nodeId)
    if (!node) {
      closeEditor()
      return
    }
    node.date = payload.date
    node.title = payload.title
    node.description = payload.description
  }
  commit()
  closeEditor()
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menu.open) {
    event.preventDefault()
    closeMenu()
  }
}

let observer: ResizeObserver | null = null

watch(
  () => props.documentId,
  () => loadFromDraft(),
  { immediate: true }
)

watch(
  () => documentDraft.value,
  (value) => {
    if (value === lastSerialized.value) return
    if (editor.open) return
    loadFromDraft()
  }
)

watch(
  [workspaceId, () => props.documentId],
  () => {
    Object.assign(
      settings,
      readTimelineViewSettings(workspaceId.value, props.documentId)
    )
  },
  { immediate: true }
)

watch(
  () => [settings.orientation, settings.renderMode, settings.interval] as const,
  () => {
    writeTimelineViewSettings(workspaceId.value, props.documentId, {
      orientation: settings.orientation,
      renderMode: settings.renderMode,
      interval: settings.interval
    })
  }
)

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && viewportRef.value) {
    observer = new ResizeObserver(() => measure())
    observer.observe(viewportRef.value)
  }
  window.addEventListener('keydown', onWindowKeyDown)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  window.removeEventListener('keydown', onWindowKeyDown)
})
</script>

<template>
  <section class="notes-timeline">
    <div class="notes-timeline__bar">
      <span class="notes-timeline__bar-title">TIMELINE</span>
      <label class="notes-timeline__bar-field">
        <span class="notes-timeline__bar-label">DIRECTION</span>
        <UiSelect
          :value="settings.orientation"
          size="sm"
          aria-label="Timeline direction"
          @change="onOrientationChange"
        >
          <option value="horizontal">HORIZONTAL</option>
          <option value="vertical">VERTICAL</option>
        </UiSelect>
      </label>
      <label class="notes-timeline__bar-field">
        <span class="notes-timeline__bar-label">MODE</span>
        <UiSelect
          :value="settings.renderMode"
          size="sm"
          aria-label="Timeline render mode"
          @change="onRenderModeChange"
        >
          <option value="proportional">PROPORTIONAL</option>
          <option value="fixed">FIXED</option>
        </UiSelect>
      </label>
      <label class="notes-timeline__bar-field">
        <span class="notes-timeline__bar-label">INTERVAL</span>
        <UiSelect
          :value="settings.interval"
          size="sm"
          :disabled="settings.renderMode !== 'fixed'"
          aria-label="Timeline interval"
          @change="onIntervalChange"
        >
          <option
            v-for="option in intervalOptions"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </UiSelect>
      </label>
    </div>
    <div
      ref="viewportRef"
      class="notes-timeline__viewport"
      @contextmenu="onViewportContextMenu"
    >
      <div
        v-if="layout"
        class="notes-timeline__canvas"
        :class="{ 'is-vertical': layout.orientation === 'vertical' }"
        :style="{ width: `${worldWidth}px`, height: `${worldHeight}px` }"
      >
        <div
          class="notes-timeline__axis"
          :style="axisStyle"
        />
        <div
          class="notes-timeline__axis-hit"
          :style="axisHitStyle"
          @contextmenu.stop="onAxisContextMenu"
        />
        <span
          v-for="tick in ticks"
          :key="`tick-${tick.day}`"
          class="notes-timeline__tick"
          :style="tick.tickStyle"
          aria-hidden="true"
        />
        <span
          v-for="tick in ticks"
          :key="`label-${tick.day}`"
          class="notes-timeline__tick-label"
          :style="tick.labelStyle"
          aria-hidden="true"
        >
          {{ tick.label }}
        </span>

        <template v-for="item in milestones" :key="item.node.id">
          <span
            class="notes-timeline__stem"
            :style="item.stemStyle"
            aria-hidden="true"
          />
          <span
            class="notes-timeline__dot"
            :style="item.dotStyle"
            aria-hidden="true"
          />
          <article
            class="notes-timeline__card"
            :class="`is-${item.side}`"
            :style="item.cardStyle"
            :data-timeline-node-id="item.node.id"
            :title="item.node.title || 'Untitled milestone'"
            @dblclick.stop="openEditEditor(item.node)"
            @contextmenu.stop="onNodeContextMenu($event, item.node)"
          >
            <header class="notes-timeline__card-head">
              <span>{{ item.node.date }}</span>
              <span>MILESTONE</span>
            </header>
            <h3 class="notes-timeline__card-title">
              {{ item.node.title || 'UNTITLED MILESTONE' }}
            </h3>
            <p v-if="item.node.description" class="notes-timeline__card-desc">
              {{ item.node.description }}
            </p>
          </article>
        </template>
      </div>

      <div v-else-if="!parseError" class="notes-timeline__empty">
        <span class="notes-timeline__empty-kicker">TIMELINE</span>
        <p>NO MILESTONES YET</p>
        <small>Right-click on the canvas to create the first milestone.</small>
      </div>
      <div v-if="parseError" class="notes-timeline__warning">{{ parseError }}</div>
    </div>

    <Teleport to="body">
      <div
        v-if="menu.open"
        class="notes-menu__scrim"
        @click="closeMenu"
        @contextmenu.prevent
      />
      <div
        v-if="menu.open"
        class="notes-menu notes-timeline-menu"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        role="menu"
      >
        <template v-if="menu.kind === 'node'">
          <div class="notes-menu__head">
            <span>{{ menuNode?.title || 'MILESTONE' }}</span>
          </div>
          <button
            type="button"
            class="notes-menu__item"
            @click="editFromMenu"
          >
            <Pencil :size="14" :stroke-width="1.7" />
            EDIT MILESTONE
          </button>
          <button
            type="button"
            class="notes-menu__item is-danger"
            @click="requestDeleteFromMenu"
          >
            <Trash2 :size="14" :stroke-width="1.7" />
            DELETE MILESTONE
          </button>
        </template>
        <template v-else>
          <div class="notes-menu__head">
            <span>{{ menu.kind === 'axis' ? 'TIMELINE AXIS' : 'TIMELINE' }}</span>
          </div>
          <button
            type="button"
            class="notes-menu__item"
            :disabled="!canAddMilestone"
            @click="createFromMenu"
          >
            <Plus :size="14" :stroke-width="1.7" />
            {{ menu.kind === 'axis' ? 'CREATE MILESTONE HERE' : 'CREATE MILESTONE' }}
            <span v-if="menu.date" class="notes-menu__hint">{{ menu.date }}</span>
          </button>
        </template>
      </div>
    </Teleport>

    <NotesTimelineEditorModal
      :open="editor.open"
      :mode="editor.mode"
      :initial-date="editor.date"
      :initial-title="editor.title"
      :initial-description="editor.description"
      @close="closeEditor"
      @save="saveEditor"
    />

    <NotesConfirmModal
      :open="deleteTargetId !== null"
      kicker="NOTES / TIMELINE"
      title="DELETE MILESTONE"
      :message="`Delete “${deleteTargetTitle}”? This cannot be undone.`"
      confirm-label="DELETE"
      danger
      @confirm="confirmDelete"
      @close="deleteTargetId = null"
    />
  </section>
</template>
