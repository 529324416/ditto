<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Pencil, Plus, Trash2 } from '@lucide/vue'
import {
  TIMELINE_CARD_HEIGHT,
  TIMELINE_CARD_MAX_HEIGHT,
  TIMELINE_CARD_WIDTH,
  TIMELINE_DIVIDER_SCALES,
  TIMELINE_INTERVALS,
  TIMELINE_MAX_NODES,
  TIMELINE_MAX_PINS,
  TIMELINE_MAX_REGIONS,
  TIMELINE_REGION_LABEL_HEIGHT,
  TIMELINE_REGION_LABEL_MAX_ALONG,
  TIMELINE_VIEW_SCALE,
  createTimelineId,
  layoutTimelineDocument,
  parseTimelineDocument,
  serializeTimelineDocument,
  timelineDateAtAxisPosition,
  timelineDateFromDay,
  timelineDayNumber,
  timelineToday,
  type NotesTimelineDocument,
  type TimelineDividerScale,
  type TimelineImportance,
  type TimelineInterval,
  type TimelineOrientation,
  type TimelinePin,
  type TimelineRegion,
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
  TIMELINE_PRINT_MAX_PAGES,
  TIMELINE_PRINT_PAGE,
  buildTimelinePrintPages
} from '@renderer/features/notes/timeline-print'
import {
  notesDocumentDraft,
  updateDocumentDraft
} from '@renderer/features/notes/store'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import UiButton from '@renderer/ui/UiButton.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import NotesConfirmModal from './NotesConfirmModal.vue'
import NotesTimelineEditorModal from './NotesTimelineEditorModal.vue'
import NotesTimelinePinEditorModal from './NotesTimelinePinEditorModal.vue'
import NotesTimelinePrintView from './NotesTimelinePrintView.vue'
import NotesTimelineRegionEditorModal from './NotesTimelineRegionEditorModal.vue'

const props = defineProps<{ documentId: string }>()

const CROSS_PADDING = 24 * TIMELINE_VIEW_SCALE
const HORIZONTAL_AXIS_PADDING =
  Math.max(TIMELINE_CARD_WIDTH / 2, TIMELINE_REGION_LABEL_MAX_ALONG / 2) +
  CROSS_PADDING
const VERTICAL_AXIS_PADDING =
  Math.max(TIMELINE_CARD_HEIGHT / 2, TIMELINE_REGION_LABEL_HEIGHT / 2) +
  CROSS_PADDING
const AXIS_HIT_HEIGHT = 36 * TIMELINE_VIEW_SCALE
const MIN_PROPORTIONAL_AXIS = 120 * TIMELINE_VIEW_SCALE
const TICK_HALF = 5 * TIMELINE_VIEW_SCALE
const TICK_LABEL_GAP = 9 * TIMELINE_VIEW_SCALE
const REGION_DEFAULT_DAYS = 7

const INTERVAL_LABELS: Record<TimelineInterval, string> = {
  day: 'DAY',
  week: 'WEEK',
  'double-week': '2 WEEKS',
  'triple-week': '3 WEEKS',
  month: 'MONTH',
  quarter: '3 MONTHS',
  'half-year': 'HALF YEAR',
  year: 'YEAR'
}
const intervalOptions = TIMELINE_INTERVALS.map((value) => ({
  value,
  label: INTERVAL_LABELS[value]
}))
const DIVIDER_SCALE_LABELS: Record<TimelineDividerScale, string> = {
  month: 'MONTH',
  quarter: '3 MONTHS',
  'half-year': 'HALF YEAR',
  year: 'YEAR'
}
const dividerScaleOptions = TIMELINE_DIVIDER_SCALES.map((value) => ({
  value,
  label: DIVIDER_SCALE_LABELS[value]
}))

const timeline = ref<NotesTimelineDocument>({ nodes: [], regions: [], pins: [] })
const parseError = ref<string | null>(null)
const lastSerialized = ref('')
const viewportRef = ref<HTMLElement | null>(null)
const canvasRef = ref<HTMLElement | null>(null)
const viewportWidth = ref(0)
const viewportHeight = ref(0)
const measuredNodeHeights = ref<Record<string, number>>({})
const truncatedNodes = ref<Record<string, boolean>>({})
const deleteTarget = ref<{
  kind: 'node' | 'region' | 'pin'
  id: string
} | null>(null)
const workspace = useWorkspaceStore()
const workspaceId = computed(() => workspace.state.current?.id ?? null)
const settings = reactive<TimelineViewSettings>(defaultTimelineViewSettings())
const printing = ref(false)

interface TimelineMenuState {
  open: boolean
  x: number
  y: number
  kind: 'surface' | 'axis' | 'node' | 'region' | 'pin'
  nodeId: string | null
  regionId: string | null
  pinId: string | null
  date: string | null
}

const menu = reactive<TimelineMenuState>({
  open: false,
  x: 0,
  y: 0,
  kind: 'surface',
  nodeId: null,
  regionId: null,
  pinId: null,
  date: null
})

const editor = reactive<{
  open: boolean
  mode: 'create' | 'edit'
  nodeId: string | null
  date: string
  importance: TimelineImportance | null
  title: string
  description: string
}>({
  open: false,
  mode: 'create',
  nodeId: null,
  date: '',
  importance: null,
  title: '',
  description: ''
})

const regionEditor = reactive<{
  open: boolean
  mode: 'create' | 'edit'
  regionId: string | null
  start: string
  end: string
  title: string
  description: string
}>({
  open: false,
  mode: 'create',
  regionId: null,
  start: '',
  end: '',
  title: '',
  description: ''
})

const pinEditor = reactive<{
  open: boolean
  mode: 'create' | 'edit'
  pinId: string | null
  date: string
  title: string
}>({
  open: false,
  mode: 'create',
  pinId: null,
  date: '',
  title: ''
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
    regions: timeline.value.regions,
    pins: timeline.value.pins,
    dividers: settings.dividers,
    dividerScale: settings.dividerScale,
    cardWidth: TIMELINE_CARD_WIDTH,
    cardHeight: TIMELINE_CARD_HEIGHT,
    nodeHeights: measuredNodeHeights.value
  })
)
const printLayout = computed(() => {
  if (!printing.value) return null
  const printAxisLength =
    settings.renderMode === 'fixed'
      ? MIN_PROPORTIONAL_AXIS
      : Math.max(
          TIMELINE_PRINT_PAGE.contentHeight - VERTICAL_AXIS_PADDING * 2,
          MIN_PROPORTIONAL_AXIS
        )
  return layoutTimelineDocument(timeline.value.nodes, {
    orientation: 'vertical',
    renderMode: settings.renderMode,
    interval: settings.interval,
    availableAxisLength: printAxisLength,
    regions: timeline.value.regions,
    pins: timeline.value.pins,
    dividers: settings.dividers,
    dividerScale: settings.dividerScale,
    cardWidth: TIMELINE_CARD_WIDTH,
    cardHeight: TIMELINE_CARD_HEIGHT,
    nodeHeights: measuredNodeHeights.value
  })
})
const printPages = computed(() => buildTimelinePrintPages(printLayout.value))
const alongContentExtent = computed(() => {
  const current = layout.value
  if (!current) return { min: 0, max: 0 }
  let min = 0
  let max = current.axisLength
  for (const entry of current.nodes) {
    min = Math.min(min, entry.cardAlongStart)
    max = Math.max(max, entry.cardAlongStart + entry.cardAlongSize)
  }
  for (const entry of current.regions) {
    const labelStart = entry.labelAlongCenter - entry.labelAlongSize / 2
    const labelEnd = entry.labelAlongCenter + entry.labelAlongSize / 2
    min = Math.min(min, entry.startAlong, entry.endAlong, labelStart)
    max = Math.max(max, entry.startAlong, entry.endAlong, labelEnd)
  }
  for (const entry of current.pins) {
    const labelStart = entry.labelAlongCenter - entry.labelAlongSize / 2
    const labelEnd = entry.labelAlongCenter + entry.labelAlongSize / 2
    min = Math.min(min, entry.along, labelStart)
    max = Math.max(max, entry.along, labelEnd)
  }
  return { min, max }
})
const alongMargins = computed(() => {
  const current = layout.value
  if (!current) return { start: 0, end: 0 }
  const content = alongContentExtent.value
  return {
    start: Math.max(alongPadding.value, -content.min + CROSS_PADDING),
    end: Math.max(
      alongPadding.value,
      content.max - current.axisLength + CROSS_PADDING
    )
  }
})
const requiredAlongLength = computed(() => {
  const current = layout.value
  if (!current) return 0
  return current.axisLength + alongMargins.value.start + alongMargins.value.end
})
const worldAlongLength = computed(() => {
  if (!layout.value) return 0
  return Math.max(alongViewportLength.value, requiredAlongLength.value)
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
  const extra = Math.max(0, worldAlongLength.value - requiredAlongLength.value)
  return alongMargins.value.start + extra / 2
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
const canAddRegion = computed(() => timeline.value.regions.length < TIMELINE_MAX_REGIONS)
const canAddPin = computed(() => timeline.value.pins.length < TIMELINE_MAX_PINS)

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
    // The anchor stays on the date; stretching the distance to the axis keeps
    // this connector perpendicular.
    const cardCenterAlong = entry.cardAlongStart + entry.cardAlongSize / 2
    const cardCrossEdge =
      entry.side === 'negative'
        ? entry.cardCrossStart + entry.cardCrossSize
        : entry.cardCrossStart
    const anchorX = isHorizontal ? axisX.value + entry.along : axisX.value
    const anchorY = isHorizontal ? axisY.value : axisY.value + entry.along
    const endX = isHorizontal
      ? axisX.value + cardCenterAlong
      : axisX.value + cardCrossEdge
    const endY = isHorizontal
      ? axisY.value + cardCrossEdge
      : axisY.value + cardCenterAlong
    const stemDx = endX - anchorX
    const stemDy = endY - anchorY
    const stemLength = Math.hypot(stemDx, stemDy)
    const stemAngle = (Math.atan2(stemDy, stemDx) * 180) / Math.PI
    const stemStyle = {
      left: `${anchorX}px`,
      top: `${anchorY}px`,
      width: `${stemLength}px`,
      transform: `rotate(${stemAngle}deg)`
    }
    const dotStyle = isHorizontal
      ? { left: `${axisX.value + entry.along}px`, top: `${axisY.value}px` }
      : { left: `${axisX.value}px`, top: `${axisY.value + entry.along}px` }
    return {
      ...entry,
      cardStyle: {
        left: `${cardLeft}px`,
        top: `${cardTop}px`,
        width: `${width}px`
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
      ? {
          left: `${axisX.value + tick.position}px`,
          top: `${axisY.value - TICK_HALF}px`
        }
      : {
          left: `${axisX.value - TICK_HALF}px`,
          top: `${axisY.value + tick.position}px`
        },
    labelStyle: isHorizontal
      ? {
          left: `${axisX.value + tick.position}px`,
          top: `${axisY.value + TICK_LABEL_GAP}px`
        }
      : {
          left: `${axisX.value + TICK_LABEL_GAP}px`,
          top: `${axisY.value + tick.position}px`
        }
  }))
})
const dividers = computed(() => {
  const current = layout.value
  if (!current) return []
  const isHorizontal = current.orientation === 'horizontal'
  return current.dividers.map((divider) => ({
    ...divider,
    lineStyle: isHorizontal
      ? {
          left: `${axisX.value + divider.position}px`,
          top: '0px',
          width: '0px',
          height: `${worldHeight.value}px`
        }
      : {
          left: '0px',
          top: `${axisY.value + divider.position}px`,
          height: '0px',
          width: `${worldWidth.value}px`
        },
    labelStyle: isHorizontal
      ? {
          left: `${axisX.value + divider.position}px`,
          top: `${worldHeight.value - 4}px`
        }
      : {
          left: `${worldWidth.value - 4}px`,
          top: `${axisY.value + divider.position}px`
        }
  }))
})
const regions = computed(() => {
  const current = layout.value
  if (!current) return []
  const isHorizontal = current.orientation === 'horizontal'
  return current.regions.map((entry) => {
    const startAlong = Math.min(entry.startAlong, entry.endAlong)
    const spanAlong = Math.abs(entry.endAlong - entry.startAlong)
    const bracketStyle = isHorizontal
      ? {
          left: `${axisX.value + startAlong}px`,
          top: `${axisY.value + entry.bracketCross}px`,
          height: '0px',
          width: `${spanAlong}px`
        }
      : {
          left: `${axisX.value + entry.bracketCross}px`,
          top: `${axisY.value + startAlong}px`,
          width: '0px',
          height: `${spanAlong}px`
        }
    const labelStyle = isHorizontal
      ? {
          left: `${axisX.value + entry.labelAlongCenter}px`,
          top: `${axisY.value + entry.labelCrossStart}px`,
          width: `${entry.labelAlongSize}px`,
          height: `${entry.labelCrossSize}px`
        }
      : {
          left: `${axisX.value + entry.labelCrossStart}px`,
          top: `${axisY.value + entry.labelAlongCenter}px`,
          width: `${entry.labelCrossSize}px`,
          height: `${entry.labelAlongSize}px`
        }
    return { ...entry, bracketStyle, labelStyle }
  })
})
const pins = computed(() => {
  const current = layout.value
  if (!current) return []
  const isHorizontal = current.orientation === 'horizontal'
  return current.pins.map((entry) => {
    const anchorX = isHorizontal ? axisX.value + entry.along : axisX.value
    const anchorY = isHorizontal ? axisY.value : axisY.value + entry.along
    const endX = isHorizontal
      ? axisX.value + entry.labelAlongCenter
      : axisX.value - entry.lineDistance
    const endY = isHorizontal
      ? axisY.value - entry.lineDistance
      : axisY.value + entry.labelAlongCenter
    const dx = endX - anchorX
    const dy = endY - anchorY
    const lineStyle = {
      left: `${anchorX}px`,
      top: `${anchorY}px`,
      width: `${Math.hypot(dx, dy)}px`,
      transform: `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`
    }
    const labelStyle = isHorizontal
      ? {
          left: `${axisX.value + entry.labelAlongCenter}px`,
          top: `${axisY.value + entry.labelCrossStart}px`,
          width: `${entry.labelAlongSize}px`,
          height: `${entry.labelCrossSize}px`
        }
      : {
          left: `${axisX.value + entry.labelCrossStart}px`,
          top: `${axisY.value + entry.labelAlongCenter}px`,
          width: `${entry.labelCrossSize}px`,
          height: `${entry.labelAlongSize}px`
        }
    return { ...entry, lineStyle, labelStyle }
  })
})
const menuNode = computed<TimelineNode | null>(() =>
  menu.nodeId ? (timeline.value.nodes.find((node) => node.id === menu.nodeId) ?? null) : null
)
const menuRegion = computed<TimelineRegion | null>(() =>
  menu.regionId
    ? (timeline.value.regions.find((region) => region.id === menu.regionId) ?? null)
    : null
)
const menuPin = computed<TimelinePin | null>(() =>
  menu.pinId
    ? (timeline.value.pins.find((pin) => pin.id === menu.pinId) ?? null)
    : null
)
const deleteTargetIsRegion = computed(() => deleteTarget.value?.kind === 'region')
const deleteTargetIsPin = computed(() => deleteTarget.value?.kind === 'pin')
const deleteTargetTitle = computed(() => {
  const target = deleteTarget.value
  if (!target) return ''
  if (target.kind === 'pin') {
    const pin = timeline.value.pins.find((entry) => entry.id === target.id)
    return pin?.title || 'this timepin'
  }
  if (target.kind === 'region') {
    const region = timeline.value.regions.find((entry) => entry.id === target.id)
    return region?.title || 'this region'
  }
  const node = timeline.value.nodes.find((entry) => entry.id === target.id)
  return node?.title || 'this milestone'
})

function loadFromDraft(): void {
  const parsed = parseTimelineDocument(documentDraft.value)
  timeline.value = parsed.document
  parseError.value = parsed.error
  lastSerialized.value = documentDraft.value
  menu.open = false
  menu.nodeId = null
  menu.regionId = null
  menu.pinId = null
  editor.open = false
  editor.nodeId = null
  regionEditor.open = false
  regionEditor.regionId = null
  pinEditor.open = false
  pinEditor.pinId = null
  deleteTarget.value = null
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

function measureNodeHeights(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  const existing = measuredNodeHeights.value
  const existingTruncated = truncatedNodes.value
  const nodeIds = new Set(timeline.value.nodes.map((node) => node.id))
  const next: Record<string, number> = {}
  const nextTruncated: Record<string, boolean> = {}
  for (const id of Object.keys(existing)) {
    if (nodeIds.has(id)) next[id] = existing[id]
  }
  for (const id of Object.keys(existingTruncated)) {
    if (nodeIds.has(id)) nextTruncated[id] = existingTruncated[id]
  }
  for (const element of canvas.querySelectorAll<HTMLElement>(
    '.notes-timeline__card[data-timeline-node-id]'
  )) {
    const id = element.dataset.timelineNodeId
    if (!id || !nodeIds.has(id)) continue
    const height = element.offsetHeight
    if (height > 0) next[id] = height
    nextTruncated[id] = element.scrollHeight > element.clientHeight + 1
  }
  let changed = Object.keys(next).length !== Object.keys(existing).length
  if (!changed) {
    for (const id of Object.keys(next)) {
      if (Math.abs((existing[id] ?? 0) - next[id]) > 0.5) {
        changed = true
        break
      }
    }
  }
  if (changed) measuredNodeHeights.value = next
  let truncatedChanged =
    Object.keys(nextTruncated).length !== Object.keys(existingTruncated).length
  if (!truncatedChanged) {
    for (const id of Object.keys(nextTruncated)) {
      if (Boolean(existingTruncated[id]) !== nextTruncated[id]) {
        truncatedChanged = true
        break
      }
    }
  }
  if (truncatedChanged) truncatedNodes.value = nextTruncated
}

function observeNodeCards(): void {
  if (!cardObserver) return
  cardObserver.disconnect()
  const canvas = canvasRef.value
  if (canvas) {
    for (const element of canvas.querySelectorAll<HTMLElement>(
      '.notes-timeline__card[data-timeline-node-id]'
    )) {
      cardObserver.observe(element)
    }
  }
  measureNodeHeights()
}

function closeMenu(): void {
  menu.open = false
}

function openMenuAt(
  event: MouseEvent,
  kind: TimelineMenuState['kind'],
  nodeId: string | null = null,
  date: string | null = null,
  regionId: string | null = null,
  pinId: string | null = null
): void {
  event.preventDefault()
  event.stopPropagation()
  const width = 238
  const height = kind === 'surface' || kind === 'axis' ? 224 : 152
  menu.open = true
  menu.kind = kind
  menu.nodeId = nodeId
  menu.regionId = regionId
  menu.pinId = pinId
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

function onViewportWheel(event: WheelEvent): void {
  if (!horizontal.value) return
  const viewport = viewportRef.value
  if (!viewport) return
  event.preventDefault()
  let delta =
    Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
  if (event.deltaMode === 1) delta *= 16
  else if (event.deltaMode === 2) delta *= viewport.clientWidth
  if (delta !== 0) viewport.scrollLeft += delta
}

function onDividerScaleChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (value && (TIMELINE_DIVIDER_SCALES as readonly string[]).includes(value)) {
    settings.dividerScale = value as TimelineDividerScale
  }
}

function toggleDividers(): void {
  settings.dividers = !settings.dividers
}

function onNodeContextMenu(event: MouseEvent, node: TimelineNode): void {
  openMenuAt(event, 'node', node.id)
}

function onRegionContextMenu(event: MouseEvent, region: TimelineRegion): void {
  openMenuAt(event, 'region', null, null, region.id)
}

function onPinContextMenu(event: MouseEvent, pin: TimelinePin): void {
  openMenuAt(event, 'pin', null, null, null, pin.id)
}

function openCreateEditor(date: string): void {
  editor.mode = 'create'
  editor.nodeId = null
  editor.date = date
  editor.importance = null
  editor.title = ''
  editor.description = ''
  editor.open = true
}

function openEditEditor(node: TimelineNode): void {
  editor.mode = 'edit'
  editor.nodeId = node.id
  editor.date = node.date
  editor.importance = node.importance ?? null
  editor.title = node.title
  editor.description = node.description
  editor.open = true
}

function closeEditor(): void {
  editor.open = false
  editor.nodeId = null
  if (documentDraft.value !== lastSerialized.value) loadFromDraft()
}

function openCreateRegionEditor(start: string): void {
  regionEditor.mode = 'create'
  regionEditor.regionId = null
  regionEditor.start = start
  regionEditor.end = timelineDateFromDay(
    timelineDayNumber(start) + REGION_DEFAULT_DAYS
  )
  regionEditor.title = ''
  regionEditor.description = ''
  regionEditor.open = true
}

function openEditRegionEditor(region: TimelineRegion): void {
  regionEditor.mode = 'edit'
  regionEditor.regionId = region.id
  regionEditor.start = region.start
  regionEditor.end = region.end
  regionEditor.title = region.title
  regionEditor.description = region.description
  regionEditor.open = true
}

function closeRegionEditor(): void {
  regionEditor.open = false
  regionEditor.regionId = null
  if (documentDraft.value !== lastSerialized.value) loadFromDraft()
}

function openCreatePinEditor(date: string): void {
  pinEditor.mode = 'create'
  pinEditor.pinId = null
  pinEditor.date = date
  pinEditor.title = ''
  pinEditor.open = true
}

function openEditPinEditor(pin: TimelinePin): void {
  pinEditor.mode = 'edit'
  pinEditor.pinId = pin.id
  pinEditor.date = pin.date
  pinEditor.title = pin.title
  pinEditor.open = true
}

function closePinEditor(): void {
  pinEditor.open = false
  pinEditor.pinId = null
  if (documentDraft.value !== lastSerialized.value) loadFromDraft()
}

function applyTimelineDocument(
  expectedOld: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  if (documentDraft.value !== expectedOld) {
    return { ok: false, error: 'The timeline changed since it was read.' }
  }
  const parsed = parseTimelineDocument(text)
  if (parsed.error) {
    return { ok: false, error: parsed.error }
  }
  timeline.value = parsed.document
  parseError.value = null
  lastSerialized.value = text
  menu.open = false
  editor.open = false
  regionEditor.open = false
  pinEditor.open = false
  deleteTarget.value = null
  updateDocumentDraft(props.documentId, text)
  return { ok: true, content: text }
}

async function preparePdfPrint(): Promise<{ ok: boolean; error?: string }> {
  if (settings.orientation !== 'vertical') {
    return {
      ok: false,
      error: 'Switch the Timeline direction to VERTICAL to export a PDF.'
    }
  }
  printing.value = true
  await nextTick()
  measureNodeHeights()
  await nextTick()
  if (printPages.value.length === 0) {
    printing.value = false
    return { ok: false, error: 'The Timeline has no content to export.' }
  }
  if (printPages.value.length > TIMELINE_PRINT_MAX_PAGES) {
    printing.value = false
    return {
      ok: false,
      error:
        'The Timeline is too long to export as PDF at this interval. Choose a coarser interval.'
    }
  }
  return { ok: true }
}

function finishPdfPrint(): void {
  printing.value = false
}

function createFromMenu(): void {
  const date = menu.date ?? timelineToday()
  closeMenu()
  if (!canAddMilestone.value) return
  openCreateEditor(date)
}

function createRegionFromMenu(): void {
  const date = menu.date ?? timelineToday()
  closeMenu()
  if (!canAddRegion.value) return
  openCreateRegionEditor(date)
}

function createPinFromMenu(): void {
  const date = menu.date ?? timelineToday()
  closeMenu()
  if (!canAddPin.value) return
  openCreatePinEditor(date)
}

function editFromMenu(): void {
  const node = menuNode.value
  closeMenu()
  if (node) openEditEditor(node)
}

function editRegionFromMenu(): void {
  const region = menuRegion.value
  closeMenu()
  if (region) openEditRegionEditor(region)
}

function editPinFromMenu(): void {
  const pin = menuPin.value
  closeMenu()
  if (pin) openEditPinEditor(pin)
}

function requestDeleteFromMenu(): void {
  const id = menu.nodeId
  closeMenu()
  if (id) deleteTarget.value = { kind: 'node', id }
}

function requestDeleteRegionFromMenu(): void {
  const id = menu.regionId
  closeMenu()
  if (id) deleteTarget.value = { kind: 'region', id }
}

function requestDeletePinFromMenu(): void {
  const id = menu.pinId
  closeMenu()
  if (id) deleteTarget.value = { kind: 'pin', id }
}

function confirmDelete(): void {
  const target = deleteTarget.value
  deleteTarget.value = null
  if (!target) return
  if (target.kind === 'pin') {
    timeline.value.pins = timeline.value.pins.filter(
      (pin) => pin.id !== target.id
    )
  } else if (target.kind === 'region') {
    timeline.value.regions = timeline.value.regions.filter(
      (region) => region.id !== target.id
    )
  } else {
    timeline.value.nodes = timeline.value.nodes.filter(
      (node) => node.id !== target.id
    )
  }
  commit()
}

function createUniqueId(): string {
  const ids = new Set<string>()
  for (const node of timeline.value.nodes) ids.add(node.id)
  for (const region of timeline.value.regions) ids.add(region.id)
  for (const pin of timeline.value.pins) ids.add(pin.id)
  let id = createTimelineId()
  while (ids.has(id)) id = createTimelineId()
  return id
}

function saveEditor(payload: {
  date: string
  title: string
  description: string
  importance: TimelineImportance | null
}): void {
  if (editor.mode === 'create') {
    if (!canAddMilestone.value) {
      closeEditor()
      return
    }
    const node: TimelineNode = {
      id: createUniqueId(),
      date: payload.date,
      title: payload.title,
      description: payload.description
    }
    if (payload.importance) node.importance = payload.importance
    timeline.value.nodes.push(node)
  } else {
    const node = timeline.value.nodes.find((entry) => entry.id === editor.nodeId)
    if (!node) {
      closeEditor()
      return
    }
    node.date = payload.date
    node.title = payload.title
    node.description = payload.description
    if (payload.importance) node.importance = payload.importance
    else delete node.importance
  }
  commit()
  closeEditor()
}

function saveRegionEditor(payload: {
  start: string
  end: string
  title: string
  description: string
}): void {
  const start =
    timelineDayNumber(payload.start) <= timelineDayNumber(payload.end)
      ? payload.start
      : payload.end
  const end =
    timelineDayNumber(payload.start) <= timelineDayNumber(payload.end)
      ? payload.end
      : payload.start
  if (regionEditor.mode === 'create') {
    if (!canAddRegion.value) {
      closeRegionEditor()
      return
    }
    timeline.value.regions.push({
      id: createUniqueId(),
      start,
      end,
      title: payload.title,
      description: payload.description
    })
  } else {
    const region = timeline.value.regions.find(
      (entry) => entry.id === regionEditor.regionId
    )
    if (!region) {
      closeRegionEditor()
      return
    }
    region.start = start
    region.end = end
    region.title = payload.title
    region.description = payload.description
  }
  commit()
  closeRegionEditor()
}

function savePinEditor(payload: { date: string; title: string }): void {
  if (pinEditor.mode === 'create') {
    if (!canAddPin.value) {
      closePinEditor()
      return
    }
    timeline.value.pins.push({
      id: createUniqueId(),
      date: payload.date,
      title: payload.title
    })
  } else {
    const pin = timeline.value.pins.find((entry) => entry.id === pinEditor.pinId)
    if (!pin) {
      closePinEditor()
      return
    }
    pin.date = payload.date
    pin.title = payload.title
  }
  commit()
  closePinEditor()
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menu.open) {
    event.preventDefault()
    closeMenu()
  }
}

defineExpose({ applyTimelineDocument, preparePdfPrint, finishPdfPrint })

let observer: ResizeObserver | null = null
let cardObserver: ResizeObserver | null = null

watch(
  () => props.documentId,
  () => loadFromDraft(),
  { immediate: true }
)

watch(
  () => documentDraft.value,
  (value) => {
    if (value === lastSerialized.value) return
    if (editor.open || regionEditor.open || pinEditor.open) {
      const parsed = parseTimelineDocument(value)
      if (!parsed.error) timeline.value.tags = parsed.document.tags
      return
    }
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

watch(horizontal, (isHorizontal) => {
  if (isHorizontal && viewportRef.value) viewportRef.value.scrollTop = 0
})

watch(
  () =>
    [
      settings.orientation,
      settings.renderMode,
      settings.interval,
      settings.dividers,
      settings.dividerScale
    ] as const,
  () => {
    writeTimelineViewSettings(workspaceId.value, props.documentId, {
      orientation: settings.orientation,
      renderMode: settings.renderMode,
      interval: settings.interval,
      dividers: settings.dividers,
      dividerScale: settings.dividerScale
    })
  }
)

watch(
  () =>
    timeline.value.nodes
      .map((node) => `${node.id}\u0000${node.title}\u0000${node.description}`)
      .join('\u0001') +
    `\u0002${settings.orientation}`,
  () => {
    void nextTick(observeNodeCards)
  },
  { flush: 'post' }
)

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && viewportRef.value) {
    observer = new ResizeObserver(() => measure())
    observer.observe(viewportRef.value)
  }
  if (typeof ResizeObserver !== 'undefined') {
    cardObserver = new ResizeObserver(() => measureNodeHeights())
  }
  void nextTick(observeNodeCards)
  window.addEventListener('keydown', onWindowKeyDown)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  cardObserver?.disconnect()
  cardObserver = null
  window.removeEventListener('keydown', onWindowKeyDown)
})
</script>

<template>
  <section
    class="notes-timeline"
    :style="{
      '--tl-scale': TIMELINE_VIEW_SCALE,
      '--tl-card-max-height': `${TIMELINE_CARD_MAX_HEIGHT}px`
    }"
  >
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
      <div class="notes-timeline__bar-field">
        <span class="notes-timeline__bar-label">DIVIDERS</span>
        <UiButton
          size="xs"
          class="notes-timeline__toggle"
          :class="{ 'is-active': settings.dividers }"
          :aria-pressed="settings.dividers ? 'true' : 'false'"
          @click="toggleDividers"
        >
          {{ settings.dividers ? 'ON' : 'OFF' }}
        </UiButton>
      </div>
      <label class="notes-timeline__bar-field">
        <span class="notes-timeline__bar-label">SCALE</span>
        <UiSelect
          :value="settings.dividerScale"
          size="sm"
          :disabled="!settings.dividers"
          aria-label="Timeline divider scale"
          @change="onDividerScaleChange"
        >
          <option
            v-for="option in dividerScaleOptions"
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
      :class="{ 'is-horizontal': horizontal }"
      @contextmenu="onViewportContextMenu"
      @wheel="onViewportWheel"
    >
      <div
        v-if="layout"
        ref="canvasRef"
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

        <template v-for="divider in dividers" :key="`divider-${divider.day}`">
          <span
            class="notes-timeline__divider"
            :style="divider.lineStyle"
            aria-hidden="true"
          />
          <span
            v-if="divider.label"
            class="notes-timeline__divider-label"
            :style="divider.labelStyle"
            aria-hidden="true"
          >
            {{ divider.label }}
          </span>
        </template>

        <template v-for="item in regions" :key="`region-${item.region.id}`">
          <div
            class="notes-timeline__region-bracket"
            :style="item.bracketStyle"
            aria-hidden="true"
          />
          <div
            class="notes-timeline__region"
            :style="item.labelStyle"
            :data-timeline-region-id="item.region.id"
            :title="item.region.title || 'Untitled region'"
            @dblclick.stop="openEditRegionEditor(item.region)"
            @contextmenu.stop="onRegionContextMenu($event, item.region)"
          >
            <strong class="notes-timeline__region-title">
              {{ item.region.title || 'UNTITLED REGION' }}
            </strong>
            <p v-if="item.region.description" class="notes-timeline__region-desc">
              {{ item.region.description }}
            </p>
          </div>
        </template>

        <template v-for="item in pins" :key="`pin-${item.pin.id}`">
          <span
            class="notes-timeline__pin-line"
            :style="item.lineStyle"
            aria-hidden="true"
          />
          <div
            class="notes-timeline__pin"
            :style="item.labelStyle"
            :data-timeline-pin-id="item.pin.id"
            :title="`${item.pin.date} · ${item.pin.title || 'Untitled timepin'}`"
            @dblclick.stop="openEditPinEditor(item.pin)"
            @contextmenu.stop="onPinContextMenu($event, item.pin)"
          >
            <span class="notes-timeline__pin-title">
              {{ item.pin.title || 'UNTITLED TIMEPIN' }}
            </span>
          </div>
        </template>

        <template v-for="item in milestones" :key="item.node.id">
          <span
            class="notes-timeline__stem"
            :style="item.stemStyle"
            aria-hidden="true"
          />
          <span
            class="notes-timeline__dot"
            :class="item.node.importance ? `is-${item.node.importance}` : ''"
            :style="item.dotStyle"
            aria-hidden="true"
          />
          <article
            class="notes-timeline__card"
            :class="[
              `is-${item.side}`,
              item.node.importance ? `is-${item.node.importance}` : '',
              truncatedNodes[item.node.id] ? 'is-truncated' : ''
            ]"
            :style="item.cardStyle"
            :data-timeline-node-id="item.node.id"
            :data-timeline-importance="item.node.importance ?? undefined"
            :title="item.node.title || 'Untitled milestone'"
            @dblclick.stop="openEditEditor(item.node)"
            @contextmenu.stop="onNodeContextMenu($event, item.node)"
          >
            <header class="notes-timeline__card-head">
              <span>{{ item.node.date }}</span>
              <span
                v-if="item.node.importance"
                class="notes-timeline__card-importance"
                :class="`is-${item.node.importance}`"
              >
                {{ item.node.importance === 'important' ? 'IMPORTANT' : 'SECONDARY' }}
              </span>
              <span v-else>MILESTONE</span>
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
        <p>NO MILESTONES, REGIONS OR TIMEPINS YET</p>
        <small>Right-click on the canvas to create a milestone, region or timepin.</small>
      </div>
      <div v-if="parseError" class="notes-timeline__warning">{{ parseError }}</div>
    </div>

    <NotesTimelinePrintView
      v-if="printing && printPages.length"
      :pages="printPages"
      :truncated="truncatedNodes"
    />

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
        <template v-else-if="menu.kind === 'region'">
          <div class="notes-menu__head">
            <span>{{ menuRegion?.title || 'REGION' }}</span>
          </div>
          <button
            type="button"
            class="notes-menu__item"
            @click="editRegionFromMenu"
          >
            <Pencil :size="14" :stroke-width="1.7" />
            EDIT REGION
          </button>
          <button
            type="button"
            class="notes-menu__item is-danger"
            @click="requestDeleteRegionFromMenu"
          >
            <Trash2 :size="14" :stroke-width="1.7" />
            DELETE REGION
          </button>
        </template>
        <template v-else-if="menu.kind === 'pin'">
          <div class="notes-menu__head">
            <span>{{ menuPin?.title || 'TIMEPIN' }}</span>
          </div>
          <button
            type="button"
            class="notes-menu__item"
            @click="editPinFromMenu"
          >
            <Pencil :size="14" :stroke-width="1.7" />
            EDIT TIMEPIN
          </button>
          <button
            type="button"
            class="notes-menu__item is-danger"
            @click="requestDeletePinFromMenu"
          >
            <Trash2 :size="14" :stroke-width="1.7" />
            DELETE TIMEPIN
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
          <button
            type="button"
            class="notes-menu__item"
            :disabled="!canAddRegion"
            @click="createRegionFromMenu"
          >
            <Plus :size="14" :stroke-width="1.7" />
            {{ menu.kind === 'axis' ? 'CREATE REGION HERE' : 'CREATE REGION' }}
            <span v-if="menu.date" class="notes-menu__hint">{{ menu.date }}</span>
          </button>
          <button
            type="button"
            class="notes-menu__item"
            :disabled="!canAddPin"
            @click="createPinFromMenu"
          >
            <Plus :size="14" :stroke-width="1.7" />
            {{ menu.kind === 'axis' ? 'CREATE TIMEPIN HERE' : 'CREATE TIMEPIN' }}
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
      :initial-importance="editor.importance"
      @close="closeEditor"
      @save="saveEditor"
    />

    <NotesTimelineRegionEditorModal
      :open="regionEditor.open"
      :mode="regionEditor.mode"
      :initial-start="regionEditor.start"
      :initial-end="regionEditor.end"
      :initial-title="regionEditor.title"
      :initial-description="regionEditor.description"
      @close="closeRegionEditor"
      @save="saveRegionEditor"
    />

    <NotesTimelinePinEditorModal
      :open="pinEditor.open"
      :mode="pinEditor.mode"
      :initial-date="pinEditor.date"
      :initial-title="pinEditor.title"
      @close="closePinEditor"
      @save="savePinEditor"
    />

    <NotesConfirmModal
      :open="deleteTarget !== null"
      kicker="NOTES / TIMELINE"
      :title="
        deleteTargetIsPin
          ? 'DELETE TIMEPIN'
          : deleteTargetIsRegion
            ? 'DELETE REGION'
            : 'DELETE MILESTONE'
      "
      :message="`Delete “${deleteTargetTitle}”? This cannot be undone.`"
      confirm-label="DELETE"
      danger
      @confirm="confirmDelete"
      @close="deleteTarget = null"
    />
  </section>
</template>
