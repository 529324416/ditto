import {
  isTodoTask,
  localDateISO,
  type TodoNode,
  type TodoTask,
  type TodoVersion
} from './model'
import { todoVersionCompleteDate } from './version'

export type TodoVersionScale = 'day' | '3day' | 'week' | 'month' | 'quarter' | 'half' | 'year'

export const TODO_VERSION_SCALES: readonly { value: TodoVersionScale; label: string }[] = [
  { value: 'day', label: 'DAY' },
  { value: '3day', label: '3 DAY' },
  { value: 'week', label: 'WEEK' },
  { value: 'month', label: 'MONTH' },
  { value: 'quarter', label: 'QUARTER' },
  { value: 'half', label: 'HALF YEAR' },
  { value: 'year', label: 'YEAR' }
]

interface ScaleConfig {
  unitDays: number
  unitPx: number
}

const SCALE_CONFIG: Record<TodoVersionScale, ScaleConfig> = {
  day: { unitDays: 1, unitPx: 48 },
  '3day': { unitDays: 3, unitPx: 90 },
  week: { unitDays: 7, unitPx: 84 },
  month: { unitDays: 30, unitPx: 96 },
  quarter: { unitDays: 91, unitPx: 120 },
  half: { unitDays: 182, unitPx: 140 },
  year: { unitDays: 365, unitPx: 160 }
}

const MIN_TIMELINE_HEIGHT = 540
const MAX_TICKS = 4000
const MONTH_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC'
]

const DAY_MS = 24 * 60 * 60 * 1000

function dateParts(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number)
  return { year, month, day }
}

function isoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function addTodoVersionDays(date: string, days: number): string {
  const { year, month, day } = dateParts(date)
  const value = new Date(year, month - 1, day)
  value.setDate(value.getDate() + days)
  return localDateISO(value)
}

/** Whole calendar days from `earlier` to `later`; UTC keeps DST out of the math. */
export function todoVersionDayDiff(earlier: string, later: string): number {
  const a = dateParts(earlier)
  const b = dateParts(later)
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / DAY_MS
  )
}

function addMonths(date: string, months: number): string {
  const { year, month } = dateParts(date)
  const value = new Date(year, month - 1 + months, 1)
  return isoDate(value.getFullYear(), value.getMonth() + 1, 1)
}

function weekStartMonday(date: string): string {
  const { year, month, day } = dateParts(date)
  const value = new Date(year, month - 1, day)
  const weekday = value.getDay() === 0 ? 7 : value.getDay()
  return addTodoVersionDays(date, -(weekday - 1))
}

/** Whole days since the epoch; used to snap the 3-day buckets to a stable grid. */
function dayIndex(date: string): number {
  const { year, month, day } = dateParts(date)
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
}

function startOfScale(date: string, scale: TodoVersionScale): string {
  const { year, month, day } = dateParts(date)
  if (scale === 'day') return date
  if (scale === '3day') {
    const offset = ((dayIndex(date) % 3) + 3) % 3
    return addTodoVersionDays(date, -offset)
  }
  if (scale === 'week') return weekStartMonday(date)
  if (scale === 'month') return isoDate(year, month, 1)
  if (scale === 'quarter') {
    const quarterMonth = Math.floor((month - 1) / 3) * 3 + 1
    return isoDate(year, quarterMonth, 1)
  }
  if (scale === 'half') return isoDate(year, month <= 6 ? 1 : 7, 1)
  return isoDate(year, 1, 1)
}

function addScaleUnits(date: string, units: number, scale: TodoVersionScale): string {
  if (scale === 'day') return addTodoVersionDays(date, units)
  if (scale === '3day') return addTodoVersionDays(date, units * 3)
  if (scale === 'week') return addTodoVersionDays(date, units * 7)
  if (scale === 'month') return addMonths(date, units)
  if (scale === 'quarter') return addMonths(date, units * 3)
  if (scale === 'half') return addMonths(date, units * 6)
  return addMonths(date, units * 12)
}

function tickLabel(date: string, scale: TodoVersionScale): string {
  const { year, month, day } = dateParts(date)
  if (scale === 'day' || scale === '3day') return `${MONTH_SHORT[month - 1]} ${day}`
  if (scale === 'week') return `${MONTH_SHORT[month - 1]} ${day}`
  if (scale === 'month') return `${year}-${String(month).padStart(2, '0')}`
  if (scale === 'quarter') return `${year} Q${Math.floor((month - 1) / 3) + 1}`
  if (scale === 'half') return `${year} H${month <= 6 ? 1 : 2}`
  return String(year)
}

function isMajorTick(date: string, scale: TodoVersionScale): boolean {
  const { year, month, day } = dateParts(date)
  if (scale === 'day') return day === 1
  if (scale === '3day') return day <= 3
  if (scale === 'week') return day <= 7
  if (scale === 'month') return month === 1 || month === 4 || month === 7 || month === 10
  if (scale === 'year') return year % 5 === 0
  return month === 1
}

export interface TodoVersionTimelineTick {
  date: string
  label: string
  y: number
  major: boolean
}

export interface TodoVersionBlock {
  version: TodoVersion
  y: number
  side: 'left' | 'right'
  status: 'unknown' | 'active' | 'done'
  done: number
  total: number
  completeDate: string | null
  tasks: TodoTask[]
}

export interface TodoVersionTimeline {
  scale: TodoVersionScale
  startDate: string
  endDate: string
  pxPerDay: number
  height: number
  /** Blank scroll room above the first tick, so a tall first block is not pinned to the top. */
  topInset: number
  today: string
  todayY: number
  ticks: TodoVersionTimelineTick[]
  blocks: TodoVersionBlock[]
}

/**
 * Scroll room above the first dated version. The first block is centred on its
 * date, so a DETAIL block would otherwise start at the very edge of the scroll
 * view; the inset also gives room to drag a version towards an earlier date.
 */
export const TODO_VERSION_TOP_INSET = 320

/**
 * Lays out the VERSION roadmap: a day-snapped vertical axis whose visual density
 * follows the selected scale, with one block per dated version. Versions without
 * a due date are not placed here; the view shows them in its UNSCHEDULED strip.
 */
export function buildTodoVersionTimeline(
  versions: readonly TodoVersion[],
  nodes: readonly TodoNode[],
  scale: TodoVersionScale,
  today = localDateISO()
): TodoVersionTimeline {
  const config = SCALE_CONFIG[scale]
  const pxPerDay = config.unitPx / config.unitDays
  const dated = versions
    .filter((version): version is TodoVersion & { dueDate: string } => version.dueDate !== null)
    .slice()
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title, undefined, { numeric: true })
    )

  const earliest = dated[0]?.dueDate ?? today
  const latest = dated[dated.length - 1]?.dueDate ?? today
  const minDate = earliest < today ? earliest : today
  const maxDate = latest > today ? latest : today
  const startDate = addScaleUnits(startOfScale(minDate, scale), -1, scale)
  let endDate = addScaleUnits(startOfScale(maxDate, scale), 2, scale)
  let guard = 0
  while (todoVersionDayDiff(startDate, endDate) * pxPerDay < MIN_TIMELINE_HEIGHT && guard < 120) {
    endDate = addScaleUnits(endDate, 1, scale)
    guard += 1
  }

  const ticks: TodoVersionTimelineTick[] = []
  let cursor = startDate
  while (cursor <= endDate && ticks.length < MAX_TICKS) {
    ticks.push({
      date: cursor,
      label: tickLabel(cursor, scale),
      y: TODO_VERSION_TOP_INSET + todoVersionDayDiff(startDate, cursor) * pxPerDay,
      major: isMajorTick(cursor, scale)
    })
    cursor = addScaleUnits(cursor, 1, scale)
  }

  const tasksByVersion = new Map<string, TodoTask[]>()
  for (const node of nodes) {
    if (!isTodoTask(node) || !node.versionId) continue
    const bucket = tasksByVersion.get(node.versionId)
    if (bucket) bucket.push(node)
    else tasksByVersion.set(node.versionId, [node])
  }

  const blocks: TodoVersionBlock[] = dated.map((version, index) => {
    const list = tasksByVersion.get(version.id) ?? []
    const total = list.length
    const done = list.filter((task) => task.status === 'done').length
    const status: TodoVersionBlock['status'] =
      total === 0 ? 'unknown' : done === total ? 'done' : 'active'
    const tasks = list
      .slice()
      .sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || a.title.localeCompare(b.title)
      )
    return {
      version,
      y: TODO_VERSION_TOP_INSET + todoVersionDayDiff(startDate, version.dueDate) * pxPerDay,
      side: index % 2 === 0 ? 'left' : 'right',
      status,
      done,
      total,
      completeDate: todoVersionCompleteDate(version.id, nodes),
      tasks
    }
  })

  return {
    scale,
    startDate,
    endDate,
    pxPerDay,
    topInset: TODO_VERSION_TOP_INSET,
    height:
      Math.max(
        MIN_TIMELINE_HEIGHT,
        Math.ceil(todoVersionDayDiff(startDate, endDate) * pxPerDay) + 32
      ) + TODO_VERSION_TOP_INSET,
    today,
    todayY: TODO_VERSION_TOP_INSET + todoVersionDayDiff(startDate, today) * pxPerDay,
    ticks,
    blocks
  }
}
