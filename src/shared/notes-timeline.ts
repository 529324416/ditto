/**
 * Ditto Timeline document model (`.timeline` files).
 *
 * A Timeline is a JSON document with dated milestone nodes and optional date
 * ranges (regions). Rendering is anchored by one main axis derived from the
 * first and last milestone / region dates; records never store pixel positions.
 * The axis is padded by 5% of the base span on both sides, so the rendered
 * span is 110% of the content span.
 *
 * Pure module: no Vue, no DOM, no filesystem. Shared by the renderer view and
 * any future consumer (AI reading is intentionally not implemented yet).
 */

import { normalizeNotesTags } from './notes-tags'

export const TIMELINE_MAX_NODES = 500
export const TIMELINE_MAX_REGIONS = 200
export const TIMELINE_MAX_PINS = 500
export const TIMELINE_NODE_TITLE_MAX = 200
export const TIMELINE_NODE_DESCRIPTION_MAX = 100_000
export const TIMELINE_NODE_ID_MAX = 96
/** Keep a single-date (or very short) timeline usable on screen. */
export const TIMELINE_MIN_BASE_SPAN_DAYS = 14
export const TIMELINE_SPAN_PADDING_RATIO = 0.05
/** Timeline surfaces are drawn at 125% so text, cards and ticks stay readable. */
export const TIMELINE_VIEW_SCALE = 1.25
export const TIMELINE_CARD_WIDTH = 260 * TIMELINE_VIEW_SCALE
export const TIMELINE_CARD_MIN_WIDTH = 96 * TIMELINE_VIEW_SCALE
export const TIMELINE_CARD_HEIGHT = 140 * TIMELINE_VIEW_SCALE
export const TIMELINE_CARD_MAX_HEIGHT = 280 * TIMELINE_VIEW_SCALE
export const TIMELINE_CARD_GAP = 16 * TIMELINE_VIEW_SCALE
export const TIMELINE_CARD_STEM = 28 * TIMELINE_VIEW_SCALE
/** Fixed-interval mode: one selected calendar interval occupies this many px. */
export const TIMELINE_FIXED_PX_PER_INTERVAL = 120 * TIMELINE_VIEW_SCALE
/** Region label box (title + description) and its bracket geometry. */
export const TIMELINE_REGION_LABEL_HEIGHT = 104
export const TIMELINE_REGION_LABEL_WIDTH = 280
export const TIMELINE_REGION_LABEL_MIN_ALONG = 200
export const TIMELINE_REGION_LABEL_MAX_ALONG = 480
/** Region brackets sit close to the axis; labels sit outside the bracket. */
export const TIMELINE_REGION_AXIS_GAP = 22
export const TIMELINE_REGION_LABEL_GAP = 10
/** Time pins are short dashed markers that sit at node level and yield to nodes. */
export const TIMELINE_PIN_BASE_DISTANCE = 48
export const TIMELINE_PIN_LABEL_WIDTH = 160
export const TIMELINE_PIN_LABEL_HEIGHT = 28
export const TIMELINE_ORIENTATIONS = ['horizontal', 'vertical'] as const
export type TimelineOrientation = (typeof TIMELINE_ORIENTATIONS)[number]
export const TIMELINE_RENDER_MODES = ['proportional', 'fixed'] as const
export type TimelineRenderMode = (typeof TIMELINE_RENDER_MODES)[number]
export const TIMELINE_INTERVALS = [
  'day',
  'week',
  'double-week',
  'triple-week',
  'month',
  'quarter',
  'half-year',
  'year'
] as const
export type TimelineInterval = (typeof TIMELINE_INTERVALS)[number]
export const TIMELINE_IMPORTANCE_LEVELS = ['important', 'secondary'] as const
export type TimelineImportance = (typeof TIMELINE_IMPORTANCE_LEVELS)[number]
/** Divider lines only support calendar-month based scales. */
export const TIMELINE_DIVIDER_SCALES = ['month', 'quarter', 'half-year', 'year'] as const
export type TimelineDividerScale = (typeof TIMELINE_DIVIDER_SCALES)[number]

export interface TimelineNode {
  id: string
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string
  title: string
  description: string
  /** Optional emphasis level; omitted means a normal milestone. */
  importance?: TimelineImportance
  /** Unknown fields survive a round-trip. */
  [extra: string]: unknown
}

export interface TimelineRegion {
  id: string
  /** Local calendar dates, `YYYY-MM-DD`; start is kept no later than end. */
  start: string
  end: string
  title: string
  description: string
  /** Unknown fields survive a round-trip. */
  [extra: string]: unknown
}

export interface TimelinePin {
  id: string
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string
  title: string
  /** Unknown fields survive a round-trip. */
  [extra: string]: unknown
}

export interface NotesTimelineDocument {
  nodes: TimelineNode[]
  regions: TimelineRegion[]
  pins: TimelinePin[]
  /** Ditto document tags; omitted for timelines without tags. */
  tags?: string[]
}

export function emptyTimelineDocument(): NotesTimelineDocument {
  return { nodes: [], regions: [], pins: [] }
}

export function createTimelineId(): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid.replace(/-/g, '').slice(0, 16)
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`.slice(0, 16)
}

/** New Timeline files start with a single "现在" (now) time pin. */
export function createDefaultTimelineDocument(now = new Date()): NotesTimelineDocument {
  return {
    nodes: [],
    regions: [],
    pins: [
      {
        id: createTimelineId(),
        date: timelineToday(now),
        title: '现在'
      }
    ]
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringValue(value: unknown, max: number): string | undefined {
  return typeof value === 'string' ? value.slice(0, max) : undefined
}

export function isValidTimelineDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** Calendar days since 1970-01-01; avoids local DST shifts. */
export function timelineDayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

export function timelineDateFromDay(day: number): string {
  const date = new Date(Math.round(day) * 86_400_000)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const dayOfMonth = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${dayOfMonth}`
}

export function timelineToday(now = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Tolerant normaliser: drops records without a unique id or a valid date. */
export function sanitizeTimelineDocument(input: unknown): NotesTimelineDocument {
  if (!isRecord(input)) return emptyTimelineDocument()
  const rawNodes = Array.isArray(input.nodes) ? input.nodes : []
  const rawRegions = Array.isArray(input.regions) ? input.regions : []
  const rawPins = Array.isArray(input.pins) ? input.pins : []
  const usedIds = new Set<string>()
  const nodes: TimelineNode[] = []
  for (const raw of rawNodes) {
    if (nodes.length >= TIMELINE_MAX_NODES) break
    if (!isRecord(raw)) continue
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id || id.length > TIMELINE_NODE_ID_MAX || usedIds.has(id)) continue
    if (!isValidTimelineDate(raw.date)) continue
    usedIds.add(id)
    const node: TimelineNode = {
      ...raw,
      id,
      date: raw.date,
      title: stringValue(raw.title, TIMELINE_NODE_TITLE_MAX) ?? '',
      description: stringValue(raw.description, TIMELINE_NODE_DESCRIPTION_MAX) ?? ''
    }
    if (raw.importance === 'important' || raw.importance === 'secondary') {
      node.importance = raw.importance
    } else {
      delete node.importance
    }
    nodes.push(node)
  }
  const regions: TimelineRegion[] = []
  for (const raw of rawRegions) {
    if (regions.length >= TIMELINE_MAX_REGIONS) break
    if (!isRecord(raw)) continue
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id || id.length > TIMELINE_NODE_ID_MAX || usedIds.has(id)) continue
    if (!isValidTimelineDate(raw.start) || !isValidTimelineDate(raw.end)) continue
    usedIds.add(id)
    const [start, end] =
      timelineDayNumber(raw.start) <= timelineDayNumber(raw.end)
        ? [raw.start, raw.end]
        : [raw.end, raw.start]
    regions.push({
      ...raw,
      id,
      start,
      end,
      title: stringValue(raw.title, TIMELINE_NODE_TITLE_MAX) ?? '',
      description: stringValue(raw.description, TIMELINE_NODE_DESCRIPTION_MAX) ?? ''
    })
  }
  const pins: TimelinePin[] = []
  for (const raw of rawPins) {
    if (pins.length >= TIMELINE_MAX_PINS) break
    if (!isRecord(raw)) continue
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id || id.length > TIMELINE_NODE_ID_MAX || usedIds.has(id)) continue
    if (!isValidTimelineDate(raw.date)) continue
    usedIds.add(id)
    pins.push({
      ...raw,
      id,
      date: raw.date,
      title: stringValue(raw.title, TIMELINE_NODE_TITLE_MAX) ?? ''
    })
  }
  const tags = normalizeNotesTags(input.tags)
  return tags.length ? { nodes, regions, pins, tags } : { nodes, regions, pins }
}

export interface TimelineParseResult {
  document: NotesTimelineDocument
  /** Set when the file exists but is not a usable JSON Timeline document. */
  error: string | null
}

export function parseTimelineDocument(raw: string): TimelineParseResult {
  if (!raw.trim()) return { document: emptyTimelineDocument(), error: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { document: emptyTimelineDocument(), error: 'This timeline is not valid JSON.' }
  }
  if (!isRecord(parsed)) {
    return {
      document: emptyTimelineDocument(),
      error: 'This timeline is not a JSON Timeline document.'
    }
  }
  return { document: sanitizeTimelineDocument(parsed), error: null }
}

export function serializeTimelineDocument(document: NotesTimelineDocument): string {
  const tags = normalizeNotesTags(document.tags ?? [])
  return `${JSON.stringify(
    {
      nodes: document.nodes,
      regions: document.regions ?? [],
      pins: document.pins ?? [],
      ...(tags.length ? { tags } : {})
    },
    null,
    2
  )}\n`
}

export interface TimelineAxisRange {
  firstDay: number
  lastDay: number
  baseStartDay: number
  baseEndDay: number
  axisStartDay: number
  axisEndDay: number
  totalDays: number
}

/**
 * The span is the first/last date of milestones and region endpoints. Short
 * spans use a 14-day base window centered on the content so a single milestone
 * still yields a usable axis; the rendered axis then adds 5% of the base span
 * before and after.
 */
export function timelineAxisRange(
  nodes: readonly TimelineNode[],
  regions: readonly TimelineRegion[] = [],
  pins: readonly TimelinePin[] = []
): TimelineAxisRange | null {
  const days: number[] = []
  for (const node of nodes) {
    if (!isValidTimelineDate(node.date)) continue
    days.push(timelineDayNumber(node.date))
  }
  for (const region of regions) {
    if (isValidTimelineDate(region.start)) days.push(timelineDayNumber(region.start))
    if (isValidTimelineDate(region.end)) days.push(timelineDayNumber(region.end))
  }
  for (const pin of pins) {
    if (isValidTimelineDate(pin.date)) days.push(timelineDayNumber(pin.date))
  }
  if (days.length === 0) return null
  const firstDay = Math.min(...days)
  const lastDay = Math.max(...days)
  const rawSpan = lastDay - firstDay
  const baseSpan = Math.max(rawSpan, TIMELINE_MIN_BASE_SPAN_DAYS)
  let baseStartDay: number
  let baseEndDay: number
  if (rawSpan >= baseSpan) {
    baseStartDay = firstDay
    baseEndDay = lastDay
  } else {
    const mid = (firstDay + lastDay) / 2
    baseStartDay = mid - baseSpan / 2
    baseEndDay = mid + baseSpan / 2
  }
  const padding = baseSpan * TIMELINE_SPAN_PADDING_RATIO
  const axisStartDay = baseStartDay - padding
  const axisEndDay = baseEndDay + padding
  return {
    firstDay,
    lastDay,
    baseStartDay,
    baseEndDay,
    axisStartDay,
    axisEndDay,
    totalDays: axisEndDay - axisStartDay
  }
}

export function timelineFractionForDay(range: TimelineAxisRange, day: number): number {
  if (range.totalDays <= 0) return 0.5
  return (day - range.axisStartDay) / range.totalDays
}

/** Date estimated for a point on the axis (fraction 0..1). */
export function timelineDateAtFraction(
  range: TimelineAxisRange,
  fraction: number
): string {
  const clamped = Math.min(1, Math.max(0, fraction))
  return timelineDateFromDay(range.axisStartDay + clamped * range.totalDays)
}

export interface TimelineTick {
  day: number
  /** Pixel offset along the axis from its start. */
  position: number
  label: string
}

const TIMELINE_TICK_STEPS = [
  1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 180, 365, 730, 1825, 3650, 7305
]

function adaptiveTickDays(range: TimelineAxisRange): number[] {
  const rough = range.totalDays / 8
  const step = TIMELINE_TICK_STEPS.find((value) => value >= rough) ?? 7305
  const days: number[] = []
  const first = Math.ceil((range.axisStartDay + 1e-9) / step) * step
  for (let day = first; day <= range.axisEndDay + 1e-9; day += step) {
    days.push(day)
  }
  return days
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
}

function monthStartDay(year: number, month: number): number {
  return Math.floor(Date.UTC(year, month, 1) / 86_400_000)
}

function addMonths(
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const total = year * 12 + month + delta
  const nextYear = Math.floor(total / 12)
  return { year: nextYear, month: total - nextYear * 12 }
}

function dayParts(day: number): {
  year: number
  month: number
  dayOfMonth: number
  fraction: number
} {
  const whole = Math.floor(day)
  const date = new Date(whole * 86_400_000)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth(),
    dayOfMonth: date.getUTCDate(),
    fraction: day - whole
  }
}

/**
 * Fixed-interval coordinate. The returned value counts selected calendar
 * intervals from a fixed origin; every month / quarter / half-year / year has
 * the same width in this coordinate space, independent of its day count.
 */
function fixedUnitsForDay(day: number, interval: TimelineInterval): number {
  if (interval === 'day') return day
  if (interval === 'week') return (day + 3) / 7
  if (interval === 'double-week') return (day + 3) / 14
  if (interval === 'triple-week') return (day + 3) / 21
  const parts = dayParts(day)
  const monthSize = daysInMonth(parts.year, parts.month)
  const monthFraction = (parts.dayOfMonth - 1 + parts.fraction) / monthSize
  if (interval === 'month') {
    return parts.year * 12 + parts.month + monthFraction
  }
  if (interval === 'quarter') {
    const block = Math.floor(parts.month / 3)
    const inBlock = parts.month % 3
    return parts.year * 4 + block + (inBlock + monthFraction) / 3
  }
  if (interval === 'half-year') {
    const block = Math.floor(parts.month / 6)
    const inBlock = parts.month % 6
    return parts.year * 2 + block + (inBlock + monthFraction) / 6
  }
  return parts.year + (parts.month + monthFraction) / 12
}

function fixedDayFromUnits(units: number, interval: TimelineInterval): number {
  if (interval === 'day') return units
  if (interval === 'week') return units * 7 - 3
  if (interval === 'double-week') return units * 14 - 3
  if (interval === 'triple-week') return units * 21 - 3
  const index = Math.floor(units)
  const fraction = units - index
  if (interval === 'month') {
    const year = Math.floor(index / 12)
    const month = index - year * 12
    return monthStartDay(year, month) + fraction * daysInMonth(year, month)
  }
  if (interval === 'quarter') {
    const year = Math.floor(index / 4)
    const quarter = index - year * 4
    const monthFloat = fraction * 3
    const monthInBlock = Math.floor(monthFloat)
    const monthFraction = monthFloat - monthInBlock
    const month = quarter * 3 + monthInBlock
    return monthStartDay(year, month) + monthFraction * daysInMonth(year, month)
  }
  if (interval === 'half-year') {
    const year = Math.floor(index / 2)
    const half = index - year * 2
    const monthFloat = fraction * 6
    const monthInBlock = Math.floor(monthFloat)
    const monthFraction = monthFloat - monthInBlock
    const month = half * 6 + monthInBlock
    return monthStartDay(year, month) + monthFraction * daysInMonth(year, month)
  }
  const monthFloat = fraction * 12
  const month = Math.floor(monthFloat)
  const monthFraction = monthFloat - month
  return monthStartDay(index, month) + monthFraction * daysInMonth(index, month)
}

/** Month-aligned calendar boundaries inside the axis range. */
function monthBoundaryDays(range: TimelineAxisRange, stepMonths: number): number[] {
  const days: number[] = []
  const startParts = dayParts(Math.floor(range.axisStartDay))
  const startMonth = Math.floor(startParts.month / stepMonths) * stepMonths
  let cursor = addMonths(startParts.year, startMonth, 0)
  let boundary = monthStartDay(cursor.year, cursor.month)
  if (boundary < range.axisStartDay - 1e-9) {
    cursor = addMonths(cursor.year, cursor.month, stepMonths)
    boundary = monthStartDay(cursor.year, cursor.month)
  }
  const end = range.axisEndDay + 1e-9
  while (boundary <= end) {
    days.push(boundary)
    cursor = addMonths(cursor.year, cursor.month, stepMonths)
    boundary = monthStartDay(cursor.year, cursor.month)
  }
  return days
}

function fixedTickDays(range: TimelineAxisRange, interval: TimelineInterval): number[] {
  const days: number[] = []
  const end = range.axisEndDay + 1e-9
  if (interval === 'day') {
    for (let day = Math.ceil(range.axisStartDay - 1e-9); day <= end; day += 1) {
      days.push(day)
    }
    return days
  }
  if (
    interval === 'week' ||
    interval === 'double-week' ||
    interval === 'triple-week'
  ) {
    const step = interval === 'week' ? 7 : interval === 'double-week' ? 14 : 21
    const first = Math.ceil((range.axisStartDay + 3) / step) * step - 3
    for (let day = first; day <= end; day += step) days.push(day)
    return days
  }
  const stepMonths = interval === 'month' ? 1 : interval === 'quarter' ? 3 : interval === 'half-year' ? 6 : 12
  return monthBoundaryDays(range, stepMonths)
}

function fixedTickLabel(day: number, interval: TimelineInterval): string {
  const date = timelineDateFromDay(day)
  if (
    interval === 'day' ||
    interval === 'week' ||
    interval === 'double-week' ||
    interval === 'triple-week'
  ) {
    return date
  }
  if (interval === 'year') return date.slice(0, 4)
  return date.slice(0, 7)
}

/** Date at an along-axis pixel position, respecting the active render mode. */
export function timelineDateAtAxisPosition(
  range: TimelineAxisRange,
  mode: TimelineRenderMode,
  interval: TimelineInterval,
  axisLength: number,
  position: number
): string {
  const clamped = Math.min(Math.max(position, 0), Math.max(0, axisLength))
  if (axisLength <= 0) return timelineDateFromDay(range.axisStartDay)
  if (mode === 'proportional') {
    return timelineDateFromDay(
      range.axisStartDay + (clamped / axisLength) * range.totalDays
    )
  }
  const startUnits = fixedUnitsForDay(range.axisStartDay, interval)
  const units = startUnits + clamped / TIMELINE_FIXED_PX_PER_INTERVAL
  return timelineDateFromDay(fixedDayFromUnits(units, interval))
}

export interface TimelineNodeLayout {
  node: TimelineNode
  day: number
  fraction: number
  /** Center coordinate along the axis in pixels from its start. */
  along: number
  side: 'negative' | 'positive'
  /** Card start along the axis, relative to the axis start. */
  cardAlongStart: number
  /** Card start across the axis, relative to the axis line. */
  cardCrossStart: number
  cardAlongSize: number
  cardCrossSize: number
}

export interface TimelineRegionLayout {
  region: TimelineRegion
  startDay: number
  endDay: number
  /** Along-axis pixel positions of the region start and end dates. */
  startAlong: number
  endAlong: number
  lane: number
  /** Label box along-axis center and sizes. */
  labelAlongCenter: number
  labelAlongSize: number
  /** Signed cross-axis offset of the label box start on the negative side. */
  labelCrossStart: number
  labelCrossSize: number
  /** Signed cross-axis offset of the range bracket line. */
  bracketCross: number
}

export interface TimelinePinLayout {
  pin: TimelinePin
  day: number
  /** Axis anchor (the pin date) in along-axis pixels from the axis start. */
  along: number
  lane: number
  /** Label box along-axis center and size (labels shift sideways to yield to nodes). */
  labelAlongCenter: number
  labelAlongSize: number
  labelCrossStart: number
  labelCrossSize: number
  /** Distance from the axis to the label's inner edge (dashed line length). */
  lineDistance: number
}

export interface TimelineDivider {
  day: number
  /** Pixel offset along the axis from its start. */
  position: number
  /** Only month-scale dividers carry a `YYYY年MM月` label. */
  label: string | null
}

export interface TimelineLayout {
  range: TimelineAxisRange
  orientation: TimelineOrientation
  renderMode: TimelineRenderMode
  interval: TimelineInterval
  axisLength: number
  nodes: TimelineNodeLayout[]
  regions: TimelineRegionLayout[]
  pins: TimelinePinLayout[]
  ticks: TimelineTick[]
  dividers: TimelineDivider[]
  /** Content extents on the negative / positive side of the axis. */
  negativeExtent: number
  positiveExtent: number
}

const MAX_FIXED_TICKS = 1600
const MAX_DIVIDER_LINES = 1600

function monthDividerLabel(day: number): string {
  const [year, month] = timelineDateFromDay(day).split('-')
  return `${year}年${month}月`
}

/**
 * Auto-layout along either a horizontal or a vertical axis.
 *
 * Proportional mode maps all dates into `availableAxisLength`; fixed mode
 * multiplies the continuous interval coordinate by the fixed interval width.
 * Cards alternate sides and stack into lanes so they never overlap.
 */
export function layoutTimelineDocument(
  nodes: readonly TimelineNode[],
  options: {
    orientation: TimelineOrientation
    renderMode: TimelineRenderMode
    interval: TimelineInterval
    availableAxisLength: number
    regions?: readonly TimelineRegion[]
    pins?: readonly TimelinePin[]
    dividers?: boolean
    dividerScale?: TimelineDividerScale
    cardWidth?: number
    cardHeight?: number
    cardGap?: number
    stem?: number
    pxPerInterval?: number
    /** Measured card heights keyed by node id; cards are never below cardHeight. */
    nodeHeights?: Readonly<Record<string, number>>
    cardMinWidth?: number
    cardMaxHeight?: number
  }
): TimelineLayout | null {
  const range = timelineAxisRange(nodes, options.regions ?? [], options.pins ?? [])
  if (!range) return null
  const orientation = options.orientation
  const renderMode = options.renderMode
  const interval = options.interval
  const dividerScale = options.dividerScale ?? 'month'
  const cardWidth = options.cardWidth ?? TIMELINE_CARD_WIDTH
  const cardMinWidth = options.cardMinWidth ?? TIMELINE_CARD_MIN_WIDTH
  const cardHeight = options.cardHeight ?? TIMELINE_CARD_HEIGHT
  const cardMaxHeight = options.cardMaxHeight ?? TIMELINE_CARD_MAX_HEIGHT
  const cardGap = options.cardGap ?? TIMELINE_CARD_GAP
  const stem = options.stem ?? TIMELINE_CARD_STEM
  const pxPerInterval = options.pxPerInterval ?? TIMELINE_FIXED_PX_PER_INTERVAL

  const fixedStart = fixedUnitsForDay(range.axisStartDay, interval)
  const axisLength =
    renderMode === 'fixed'
      ? Math.max(
          1,
          (fixedUnitsForDay(range.axisEndDay, interval) - fixedStart) * pxPerInterval
        )
      : Math.max(1, options.availableAxisLength)
  const positionForDay = (day: number): number =>
    renderMode === 'fixed'
      ? (fixedUnitsForDay(day, interval) - fixedStart) * pxPerInterval
      : timelineFractionForDay(range, day) * axisLength

  let ticks: TimelineTick[]
  if (renderMode === 'fixed') {
    let tickDays = fixedTickDays(range, interval)
    if (tickDays.length > MAX_FIXED_TICKS) {
      const step = Math.ceil(tickDays.length / MAX_FIXED_TICKS)
      tickDays = tickDays.filter((_, index) => index % step === 0)
    }
    ticks = tickDays.map((day) => ({
      day,
      position: positionForDay(day),
      label: fixedTickLabel(day, interval)
    }))
  } else {
    ticks = adaptiveTickDays(range).map((day) => ({
      day,
      position: positionForDay(day),
      label: timelineDateFromDay(day)
    }))
  }

  let dividers: TimelineDivider[] = []
  if (options.dividers) {
    const stepMonths =
      dividerScale === 'month'
        ? 1
        : dividerScale === 'quarter'
          ? 3
          : dividerScale === 'half-year'
            ? 6
            : 12
    let dividerDays = monthBoundaryDays(range, stepMonths)
    if (dividerDays.length > MAX_DIVIDER_LINES) {
      const step = Math.ceil(dividerDays.length / MAX_DIVIDER_LINES)
      dividerDays = dividerDays.filter((_, index) => index % step === 0)
    }
    dividers = dividerDays.map((day) => ({
      day,
      position: positionForDay(day),
      label: dividerScale === 'month' ? monthDividerLabel(day) : null
    }))
  }

  const labelCrossSize =
    orientation === 'horizontal'
      ? TIMELINE_REGION_LABEL_HEIGHT
      : TIMELINE_REGION_LABEL_WIDTH
  const regionLaneStride =
    labelCrossSize + TIMELINE_REGION_LABEL_GAP + cardGap
  const regionCandidates = (options.regions ?? [])
    .filter(
      (region) =>
        isValidTimelineDate(region.start) && isValidTimelineDate(region.end)
    )
    .map((region) => {
      const startRaw = timelineDayNumber(region.start)
      const endRaw = timelineDayNumber(region.end)
      const startDay = Math.min(startRaw, endRaw)
      const endDay = Math.max(startRaw, endRaw)
      const startAlong = positionForDay(startDay)
      const endAlong = positionForDay(endDay)
      const centerAlong = (startAlong + endAlong) / 2
      const spanAlong = Math.abs(endAlong - startAlong)
      const labelAlongSize =
        orientation === 'horizontal'
          ? Math.min(
              TIMELINE_REGION_LABEL_MAX_ALONG,
              Math.max(spanAlong, TIMELINE_REGION_LABEL_MIN_ALONG)
            )
          : TIMELINE_REGION_LABEL_HEIGHT
      const labelStart = centerAlong - labelAlongSize / 2
      const labelEnd = centerAlong + labelAlongSize / 2
      return {
        region,
        startDay,
        endDay,
        startAlong,
        endAlong,
        labelAlongCenter: centerAlong,
        labelAlongSize,
        collideStart: Math.min(startAlong, endAlong, labelStart),
        collideEnd: Math.max(startAlong, endAlong, labelEnd)
      }
    })
    .sort(
      (a, b) =>
        a.collideStart - b.collideStart || a.collideEnd - b.collideEnd
    )

  const regionLanes: number[] = []
  const laidOutRegions: TimelineRegionLayout[] = []
  for (const entry of regionCandidates) {
    let lane = regionLanes.findIndex(
      (lastEnd) => entry.collideStart >= lastEnd + cardGap
    )
    if (lane < 0) {
      lane = regionLanes.length
      regionLanes.push(entry.collideEnd)
    } else {
      regionLanes[lane] = entry.collideEnd
    }
    // Bracket close to the axis, title / description outside the bracket.
    const bracketDistance = TIMELINE_REGION_AXIS_GAP + lane * regionLaneStride
    const bandOuter =
      bracketDistance + TIMELINE_REGION_LABEL_GAP + labelCrossSize
    laidOutRegions.push({
      region: entry.region,
      startDay: entry.startDay,
      endDay: entry.endDay,
      startAlong: entry.startAlong,
      endAlong: entry.endAlong,
      lane,
      labelAlongCenter: entry.labelAlongCenter,
      labelAlongSize: entry.labelAlongSize,
      labelCrossStart: -bandOuter,
      labelCrossSize,
      bracketCross: -bracketDistance
    })
  }
  const regionObstacles = laidOutRegions.map((entry) => ({
    bandStart: Math.min(
      entry.startAlong,
      entry.endAlong,
      entry.labelAlongCenter - entry.labelAlongSize / 2
    ),
    bandEnd: Math.max(
      entry.startAlong,
      entry.endAlong,
      entry.labelAlongCenter + entry.labelAlongSize / 2
    ),
    bandOuter: -entry.labelCrossStart,
    startDay: entry.startDay,
    endDay: entry.endDay
  }))

  const sorted = nodes
    .filter((node) => isValidTimelineDate(node.date))
    .map((node) => ({ node, day: timelineDayNumber(node.date) }))
    .sort((a, b) => a.day - b.day)

  const nodeWidths = new Map<string, number>()
  if (orientation === 'horizontal') {
    const bySide: Record<
      'negative' | 'positive',
      Array<{ id: string; along: number }>
    > = { negative: [], positive: [] }
    sorted.forEach((entry, index) => {
      const side: 'negative' | 'positive' = index % 2 === 0 ? 'negative' : 'positive'
      bySide[side].push({ id: entry.node.id, along: positionForDay(entry.day) })
    })
    for (const side of ['negative', 'positive'] as const) {
      const list = bySide[side]
      for (let index = 0; index < list.length; index += 1) {
        const previous = list[index - 1]
        const next = list[index + 1]
        const previousDistance = previous
          ? Math.abs(list[index].along - previous.along)
          : Number.POSITIVE_INFINITY
        const nextDistance = next
          ? Math.abs(next.along - list[index].along)
          : Number.POSITIVE_INFINITY
        const available = Math.min(previousDistance, nextDistance) - cardGap
        nodeWidths.set(
          list[index].id,
          Math.min(cardWidth, Math.max(cardMinWidth, available))
        )
      }
    }
  }

  const cardObstacles: Record<
    'negative' | 'positive',
    Array<{
      alongStart: number
      alongEnd: number
      crossInner: number
      crossOuter: number
    }>
  > = { negative: [], positive: [] }
  const nodeExtents: Record<'negative' | 'positive', number> = {
    negative: 0,
    positive: 0
  }
  const laidOut: TimelineNodeLayout[] = []

  sorted.forEach((entry, index) => {
    const fraction = timelineFractionForDay(range, entry.day)
    const along = positionForDay(entry.day)
    const side: 'negative' | 'positive' = index % 2 === 0 ? 'negative' : 'positive'
    const measuredHeight = options.nodeHeights?.[entry.node.id] ?? cardHeight
    const height = Math.min(
      cardMaxHeight,
      Math.max(cardHeight, measuredHeight)
    )
    const width =
      orientation === 'horizontal'
        ? (nodeWidths.get(entry.node.id) ?? cardWidth)
        : cardWidth
    const alongSize = orientation === 'horizontal' ? width : height
    const crossSize = orientation === 'horizontal' ? height : width
    const cardAlongStart = along - alongSize / 2
    const cardAlongEnd = along + alongSize / 2
    const obstacles = cardObstacles[side].filter(
      (card) =>
        cardAlongStart < card.alongEnd + cardGap - 1e-9 &&
        cardAlongEnd > card.alongStart - cardGap + 1e-9
    )
    if (side === 'negative') {
      for (const region of regionObstacles) {
        if (cardAlongStart < region.bandEnd && cardAlongEnd > region.bandStart) {
          obstacles.push({
            alongStart: region.bandStart,
            alongEnd: region.bandEnd,
            crossInner: 0,
            crossOuter: region.bandOuter
          })
        }
      }
    }
    let crossInner = stem
    let moved = true
    let guard = 0
    while (moved && guard < obstacles.length + 2) {
      moved = false
      guard += 1
      for (const obstacle of obstacles) {
        if (
          crossInner < obstacle.crossOuter + cardGap - 1e-9 &&
          crossInner + crossSize > obstacle.crossInner - cardGap + 1e-9
        ) {
          crossInner = obstacle.crossOuter + cardGap
          moved = true
        }
      }
    }
    const cardCrossStart =
      side === 'negative' ? -(crossInner + crossSize) : crossInner
    cardObstacles[side].push({
      alongStart: cardAlongStart,
      alongEnd: cardAlongEnd,
      crossInner,
      crossOuter: crossInner + crossSize
    })
    nodeExtents[side] = Math.max(nodeExtents[side], crossInner + crossSize)
    laidOut.push({
      node: entry.node,
      day: entry.day,
      fraction,
      along,
      side,
      cardAlongStart,
      cardCrossStart,
      cardAlongSize: alongSize,
      cardCrossSize: crossSize
    })
  })

  const negativeNodeCards = laidOut
    .filter((entry) => entry.side === 'negative')
    .map((entry) => ({
      alongStart: entry.cardAlongStart,
      alongEnd: entry.cardAlongStart + entry.cardAlongSize,
      crossInner: -(entry.cardCrossStart + entry.cardCrossSize),
      crossOuter: -entry.cardCrossStart
    }))
  const pinCrossSize =
    orientation === 'horizontal'
      ? TIMELINE_PIN_LABEL_HEIGHT
      : TIMELINE_PIN_LABEL_WIDTH
  const pinAlongSize =
    orientation === 'horizontal'
      ? TIMELINE_PIN_LABEL_WIDTH
      : TIMELINE_PIN_LABEL_HEIGHT
  const pinCandidates = (options.pins ?? [])
    .filter((pin) => isValidTimelineDate(pin.date))
    .map((pin) => ({
      pin,
      day: timelineDayNumber(pin.date),
      along: positionForDay(timelineDayNumber(pin.date))
    }))
    .sort((a, b) => a.along - b.along)
  const pinLanes: Array<Array<{ start: number; end: number }>> = []
  const laidOutPins: TimelinePinLayout[] = []
  for (const candidate of pinCandidates) {
    let alongCenter = candidate.along
    let placed = false
    let lastCrossInner = TIMELINE_PIN_BASE_DISTANCE
    for (let pass = 0; pass < 128; pass++) {
      const alongStart = alongCenter - pinAlongSize / 2
      const alongEnd = alongCenter + pinAlongSize / 2
      let requiredInner = 0
      for (const region of regionObstacles) {
        const anchorInside =
          candidate.day >= region.startDay && candidate.day <= region.endDay
        const overlapsBand =
          alongStart < region.bandEnd && alongEnd > region.bandStart
        if (anchorInside || overlapsBand) {
          requiredInner = Math.max(requiredInner, region.bandOuter + cardGap)
        }
      }
      const baseInner = Math.max(TIMELINE_PIN_BASE_DISTANCE, requiredInner)
      let lane = 0
      while (true) {
        const intervals = pinLanes[lane]
        const pinConflict = intervals?.some(
          (segment) =>
            alongStart < segment.end + cardGap - 1e-9 &&
            alongEnd > segment.start - cardGap + 1e-9
        )
        if (!pinConflict) break
        lane += 1
      }
      const crossInner = baseInner + lane * (pinCrossSize + cardGap)
      lastCrossInner = crossInner
      const nodeConflict = negativeNodeCards.find(
        (card) =>
          crossInner < card.crossOuter + cardGap - 1e-9 &&
          crossInner + pinCrossSize > card.crossInner - cardGap + 1e-9 &&
          alongStart < card.alongEnd + cardGap - 1e-9 &&
          alongEnd > card.alongStart - cardGap + 1e-9
      )
      if (nodeConflict) {
        const leftCenter = nodeConflict.alongStart - cardGap - pinAlongSize / 2
        const rightCenter = nodeConflict.alongEnd + cardGap + pinAlongSize / 2
        const nextCenter =
          Math.abs(leftCenter - alongCenter) <= Math.abs(rightCenter - alongCenter)
            ? leftCenter
            : rightCenter
        if (Math.abs(nextCenter - alongCenter) < 1e-9) break
        alongCenter = nextCenter
        continue
      }
      if (!pinLanes[lane]) pinLanes[lane] = []
      pinLanes[lane].push({ start: alongStart, end: alongEnd })
      laidOutPins.push({
        pin: candidate.pin,
        day: candidate.day,
        along: candidate.along,
        lane,
        labelAlongCenter: alongCenter,
        labelAlongSize: pinAlongSize,
        labelCrossStart: -(crossInner + pinCrossSize),
        labelCrossSize: pinCrossSize,
        lineDistance: crossInner
      })
      placed = true
      break
    }
    if (!placed) {
      const lane = pinLanes.length
      pinLanes.push([])
      laidOutPins.push({
        pin: candidate.pin,
        day: candidate.day,
        along: candidate.along,
        lane,
        labelAlongCenter: alongCenter,
        labelAlongSize: pinAlongSize,
        labelCrossStart: -(lastCrossInner + pinCrossSize),
        labelCrossSize: pinCrossSize,
        lineDistance: lastCrossInner
      })
    }
  }

  const nodeNegativeExtent = nodeExtents.negative
  const nodePositiveExtent = nodeExtents.positive
  const regionExtent = laidOutRegions.reduce(
    (max, entry) => Math.max(max, -entry.labelCrossStart),
    0
  )
  const pinExtent = laidOutPins.reduce(
    (max, entry) => Math.max(max, entry.lineDistance + entry.labelCrossSize),
    0
  )

  return {
    range,
    orientation,
    renderMode,
    interval,
    axisLength,
    nodes: laidOut,
    regions: laidOutRegions,
    pins: laidOutPins,
    ticks,
    dividers,
    negativeExtent: Math.max(nodeNegativeExtent, regionExtent, pinExtent),
    positiveExtent: nodePositiveExtent
  }
}
