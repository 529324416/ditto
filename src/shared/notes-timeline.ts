/**
 * Ditto Timeline document model (`.timeline` files).
 *
 * A Timeline is a JSON document with dated milestone nodes. Rendering is
 * anchored by one main axis derived from the first and last node dates; nodes
 * never store pixel positions. The axis is padded by 5% of the base span on
 * both sides, so the rendered span is 110% of the node span.
 *
 * Pure module: no Vue, no DOM, no filesystem. Shared by the renderer view and
 * any future consumer (AI reading is intentionally not implemented yet).
 */

export const TIMELINE_MAX_NODES = 500
export const TIMELINE_NODE_TITLE_MAX = 200
export const TIMELINE_NODE_DESCRIPTION_MAX = 100_000
export const TIMELINE_NODE_ID_MAX = 96
/** Keep a single-date (or very short) timeline usable on screen. */
export const TIMELINE_MIN_BASE_SPAN_DAYS = 14
export const TIMELINE_SPAN_PADDING_RATIO = 0.05
export const TIMELINE_CARD_WIDTH = 260
export const TIMELINE_CARD_HEIGHT = 140
export const TIMELINE_CARD_GAP = 16
export const TIMELINE_CARD_STEM = 28
/** Fixed-interval mode: one selected calendar interval occupies this many px. */
export const TIMELINE_FIXED_PX_PER_INTERVAL = 120
export const TIMELINE_ORIENTATIONS = ['horizontal', 'vertical'] as const
export type TimelineOrientation = (typeof TIMELINE_ORIENTATIONS)[number]
export const TIMELINE_RENDER_MODES = ['proportional', 'fixed'] as const
export type TimelineRenderMode = (typeof TIMELINE_RENDER_MODES)[number]
export const TIMELINE_INTERVALS = ['day', 'week', 'month', 'quarter', 'half-year', 'year'] as const
export type TimelineInterval = (typeof TIMELINE_INTERVALS)[number]

export interface TimelineNode {
  id: string
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string
  title: string
  description: string
  /** Unknown fields survive a round-trip. */
  [extra: string]: unknown
}

export interface NotesTimelineDocument {
  nodes: TimelineNode[]
}

export function emptyTimelineDocument(): NotesTimelineDocument {
  return { nodes: [] }
}

export function createTimelineId(): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid.replace(/-/g, '').slice(0, 16)
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`.slice(0, 16)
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
  const usedIds = new Set<string>()
  const nodes: TimelineNode[] = []
  for (const raw of rawNodes) {
    if (nodes.length >= TIMELINE_MAX_NODES) break
    if (!isRecord(raw)) continue
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id || id.length > TIMELINE_NODE_ID_MAX || usedIds.has(id)) continue
    if (!isValidTimelineDate(raw.date)) continue
    usedIds.add(id)
    nodes.push({
      ...raw,
      id,
      date: raw.date,
      title: stringValue(raw.title, TIMELINE_NODE_TITLE_MAX) ?? '',
      description: stringValue(raw.description, TIMELINE_NODE_DESCRIPTION_MAX) ?? ''
    })
  }
  return { nodes }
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
  return `${JSON.stringify({ nodes: document.nodes }, null, 2)}\n`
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
 * The node span is first/last date. Short spans use a 14-day base window
 * centered on the nodes so a single milestone still yields a usable axis; the
 * rendered axis then adds 5% of the base span before and after.
 */
export function timelineAxisRange(
  nodes: readonly TimelineNode[]
): TimelineAxisRange | null {
  const days: number[] = []
  for (const node of nodes) {
    if (!isValidTimelineDate(node.date)) continue
    days.push(timelineDayNumber(node.date))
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

function fixedTickDays(range: TimelineAxisRange, interval: TimelineInterval): number[] {
  const days: number[] = []
  const end = range.axisEndDay + 1e-9
  if (interval === 'day') {
    for (let day = Math.ceil(range.axisStartDay - 1e-9); day <= end; day += 1) {
      days.push(day)
    }
    return days
  }
  if (interval === 'week') {
    const first = Math.ceil((range.axisStartDay + 3) / 7) * 7 - 3
    for (let day = first; day <= end; day += 7) days.push(day)
    return days
  }
  const stepMonths = interval === 'month' ? 1 : interval === 'quarter' ? 3 : interval === 'half-year' ? 6 : 12
  const startParts = dayParts(Math.floor(range.axisStartDay))
  const startMonth = Math.floor(startParts.month / stepMonths) * stepMonths
  let cursor = addMonths(startParts.year, startMonth, 0)
  let boundary = monthStartDay(cursor.year, cursor.month)
  if (boundary < range.axisStartDay - 1e-9) {
    cursor = addMonths(cursor.year, cursor.month, stepMonths)
    boundary = monthStartDay(cursor.year, cursor.month)
  }
  while (boundary <= end) {
    days.push(boundary)
    cursor = addMonths(cursor.year, cursor.month, stepMonths)
    boundary = monthStartDay(cursor.year, cursor.month)
  }
  return days
}

function fixedTickLabel(day: number, interval: TimelineInterval): string {
  const date = timelineDateFromDay(day)
  if (interval === 'day' || interval === 'week') return date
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
  lane: number
  /** Card start along the axis, relative to the axis start. */
  cardAlongStart: number
  /** Card start across the axis, relative to the axis line. */
  cardCrossStart: number
  cardAlongSize: number
  cardCrossSize: number
}

export interface TimelineLayout {
  range: TimelineAxisRange
  orientation: TimelineOrientation
  renderMode: TimelineRenderMode
  interval: TimelineInterval
  axisLength: number
  nodes: TimelineNodeLayout[]
  ticks: TimelineTick[]
  /** Card extents on the negative / positive side of the axis. */
  negativeExtent: number
  positiveExtent: number
}

const MAX_FIXED_TICKS = 1600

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
    cardWidth?: number
    cardHeight?: number
    cardGap?: number
    stem?: number
    pxPerInterval?: number
  }
): TimelineLayout | null {
  const range = timelineAxisRange(nodes)
  if (!range) return null
  const orientation = options.orientation
  const renderMode = options.renderMode
  const interval = options.interval
  const cardWidth = options.cardWidth ?? TIMELINE_CARD_WIDTH
  const cardHeight = options.cardHeight ?? TIMELINE_CARD_HEIGHT
  const cardGap = options.cardGap ?? TIMELINE_CARD_GAP
  const stem = options.stem ?? TIMELINE_CARD_STEM
  const pxPerInterval = options.pxPerInterval ?? TIMELINE_FIXED_PX_PER_INTERVAL
  const cardAlongSize = orientation === 'horizontal' ? cardWidth : cardHeight
  const cardCrossSize = orientation === 'horizontal' ? cardHeight : cardWidth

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

  const sorted = nodes
    .filter((node) => isValidTimelineDate(node.date))
    .map((node) => ({ node, day: timelineDayNumber(node.date) }))
    .sort((a, b) => a.day - b.day)

  const lanes: Record<'negative' | 'positive', number[]> = { negative: [], positive: [] }
  const laidOut: TimelineNodeLayout[] = []
  sorted.forEach((entry, index) => {
    const fraction = timelineFractionForDay(range, entry.day)
    const along = positionForDay(entry.day)
    const side: 'negative' | 'positive' = index % 2 === 0 ? 'negative' : 'positive'
    const cardAlongStart = along - cardAlongSize / 2
    const cardAlongEnd = along + cardAlongSize / 2
    const sideLanes = lanes[side]
    let lane = sideLanes.findIndex((lastEnd) => cardAlongStart >= lastEnd + cardGap)
    if (lane < 0) {
      lane = sideLanes.length
      sideLanes.push(cardAlongEnd)
    } else {
      sideLanes[lane] = cardAlongEnd
    }
    const cardCrossStart =
      side === 'negative'
        ? -(stem + (lane + 1) * cardCrossSize + lane * cardGap)
        : stem + lane * (cardCrossSize + cardGap)
    laidOut.push({
      node: entry.node,
      day: entry.day,
      fraction,
      along,
      side,
      lane,
      cardAlongStart,
      cardCrossStart,
      cardAlongSize,
      cardCrossSize
    })
  })

  const laneExtent = (count: number): number =>
    count > 0 ? stem + count * cardCrossSize + (count - 1) * cardGap : 0

  return {
    range,
    orientation,
    renderMode,
    interval,
    axisLength,
    nodes: laidOut,
    ticks,
    negativeExtent: laneExtent(lanes.negative.length),
    positiveExtent: laneExtent(lanes.positive.length)
  }
}
