import {
  isValidDueDate,
  localDateISO,
  type TodoProject,
  type TodoStatus,
  type TodoTask
} from './model'

const MONTH_LABELS = [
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
] as const

const DAY_MS = 86_400_000

export type GanttLengthMode = 'planned' | 'actual'

export interface GanttDay {
  date: string
  day: number
  month: number
  year: number
  isToday: boolean
}

export interface GanttMonth {
  key: string
  label: string
  startIndex: number
  dayCount: number
}

export interface GanttTimeline {
  startDate: string
  endDate: string
  days: GanttDay[]
  months: GanttMonth[]
  totalDays: number
}

export interface GanttBar {
  id: string
  title: string
  projectId: string
  projectTitle: string
  archived: boolean
  status: TodoStatus
  startDate: string
  endDate: string
  rangeStart: string
  rangeEnd: string
  startOffset: number
  durationDays: number
  dueStartDate: string | null
  dueDate: string | null
  completedDate: string | null
  /** Prerequisite Task ids; lines are only drawn when both bars are visible. */
  dependsOn: string[]
}

export interface GanttProjectGroup {
  id: string
  title: string
  archived: boolean
  bars: GanttBar[]
}

export interface GanttBounds {
  startDate: string
  endDate: string
}

export interface TodoGanttData {
  groups: GanttProjectGroup[]
  timeline: GanttTimeline
  bounds: GanttBounds | null
  totalBars: number
  totalProjects: number
  dependencyCount: number
  rangeStart: string
  rangeEnd: string
  mode: GanttLengthMode
}

export interface TodoGanttOptions {
  mode: GanttLengthMode
  startDate: string
  endDate: string
  projectId?: string | null
}

interface DateParts {
  year: number
  month: number
  day: number
}

function parseDateKey(value: string): DateParts | null {
  if (!isValidDueDate(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  return { year, month, day }
}

function formatDateKey(parts: DateParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

function utcValue(parts: DateParts): number {
  return Date.UTC(parts.year, parts.month - 1, parts.day)
}

function addDays(value: string, days: number): string {
  const parts = parseDateKey(value)
  if (!parts) return value
  const date = new Date(utcValue(parts) + days * DAY_MS)
  return formatDateKey({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate()
  })
}

function daysBetween(start: string, end: string): number {
  const startParts = parseDateKey(start)
  const endParts = parseDateKey(end)
  if (!startParts || !endParts) return 0
  return Math.round((utcValue(endParts) - utcValue(startParts)) / DAY_MS)
}

function normalizeRange(startDate: string, endDate: string): { startDate: string; endDate: string } {
  if (!isValidDueDate(startDate) || !isValidDueDate(endDate)) {
    const today = localDateISO()
    return { startDate: today, endDate: today }
  }
  return startDate <= endDate
    ? { startDate, endDate }
    : { startDate: endDate, endDate: startDate }
}

function buildTimeline(startDate: string, endDate: string): GanttTimeline {
  const totalDays = Math.max(1, daysBetween(startDate, endDate) + 1)
  const days: GanttDay[] = []
  const months: GanttMonth[] = []
  const today = localDateISO()

  for (let index = 0; index < totalDays; index++) {
    const date = addDays(startDate, index)
    const parts = parseDateKey(date)
    if (!parts) continue
    days.push({
      date,
      day: parts.day,
      month: parts.month,
      year: parts.year,
      isToday: date === today
    })

    const monthKey = `${parts.year}-${String(parts.month).padStart(2, '0')}`
    const current = months[months.length - 1]
    if (current?.key === monthKey) {
      current.dayCount += 1
    } else {
      months.push({
        key: monthKey,
        label: `${MONTH_LABELS[parts.month - 1]} '${String(parts.year).slice(-2)}`,
        startIndex: index,
        dayCount: 1
      })
    }
  }

  return { startDate, endDate, days, months, totalDays }
}

/**
 * Builds the read-only Gantt model.
 *
 * PLANNED: dueStartDate (fallback createdDate) → dueDate (fallback completedDate)
 * ACTUAL: createdDate → completedDate; open tasks are excluded.
 */
export function buildTodoGantt(
  projects: readonly TodoProject[],
  tasks: readonly TodoTask[],
  options: TodoGanttOptions
): TodoGanttData {
  const mode = options.mode
  const projectId = options.projectId ?? null
  const range = normalizeRange(options.startDate, options.endDate)
  const projectById = new Map(projects.map((project) => [project.id, project]))

  let boundsStart: string | null = null
  let boundsEnd: string | null = null
  const eligible: GanttBar[] = []

  for (const task of tasks) {
    if (task.type !== 'task') continue
    if (projectId && task.projectId !== projectId) continue

    const project = projectById.get(task.projectId)
    const startDate = mode === 'planned' ? (task.dueStartDate ?? task.createdDate) : task.createdDate
    const endDate = mode === 'planned' ? (task.dueDate ?? task.completedDate) : task.completedDate

    if (mode === 'actual' && (task.status !== 'done' || !endDate)) continue
    if (!isValidDueDate(startDate) || !endDate || !isValidDueDate(endDate)) continue

    const normalizedStart = startDate
    const normalizedEnd = endDate < startDate ? startDate : endDate

    const bar: GanttBar = {
      id: task.id,
      title: task.title,
      projectId: task.projectId,
      projectTitle: project?.title ?? 'Unknown Project',
      archived: Boolean(project?.archivedAt),
      status: task.status,
      startDate: normalizedStart,
      endDate: normalizedEnd,
      rangeStart: normalizedStart,
      rangeEnd: normalizedEnd,
      startOffset: 0,
      durationDays: 1,
      dueStartDate: task.dueStartDate,
      dueDate: task.dueDate,
      completedDate: task.completedDate,
      dependsOn: [...task.dependsOn]
    }

    if (!boundsStart || normalizedStart < boundsStart) boundsStart = normalizedStart
    if (!boundsEnd || normalizedEnd > boundsEnd) boundsEnd = normalizedEnd
    eligible.push(bar)
  }

  const rangeStart = range.startDate
  const rangeEnd = range.endDate
  const visible = eligible.filter(
    (bar) => bar.startDate <= rangeEnd && bar.endDate >= rangeStart
  )

  const byProject = new Map<string, GanttBar[]>()
  for (const bar of visible) {
    const clippedStart = bar.startDate < rangeStart ? rangeStart : bar.startDate
    const clippedEnd = bar.endDate > rangeEnd ? rangeEnd : bar.endDate
    bar.rangeStart = clippedStart
    bar.rangeEnd = clippedEnd
    bar.startOffset = Math.max(0, daysBetween(rangeStart, clippedStart))
    bar.durationDays = Math.max(1, daysBetween(clippedStart, clippedEnd) + 1)

    const bucket = byProject.get(bar.projectId)
    if (bucket) bucket.push(bar)
    else byProject.set(bar.projectId, [bar])
  }

  const groups: GanttProjectGroup[] = []
  for (const [id, bars] of byProject) {
    const project = projectById.get(id)
    bars.sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.endDate.localeCompare(b.endDate) ||
        a.title.localeCompare(b.title)
    )
    groups.push({
      id,
      title: project?.title ?? 'Unknown Project',
      archived: Boolean(project?.archivedAt),
      bars
    })
  }
  groups.sort(
    (a, b) =>
      Number(a.archived) - Number(b.archived) ||
      a.title.localeCompare(b.title)
  )

  const timeline = buildTimeline(rangeStart, rangeEnd)
  const visibleIds = new Set(visible.map((bar) => bar.id))
  const dependencyCount = visible.reduce(
    (total, bar) => total + bar.dependsOn.filter((id) => visibleIds.has(id)).length,
    0
  )

  return {
    groups,
    timeline,
    bounds:
      boundsStart && boundsEnd
        ? { startDate: boundsStart, endDate: boundsEnd }
        : null,
    totalBars: visible.length,
    totalProjects: groups.length,
    dependencyCount,
    rangeStart,
    rangeEnd,
    mode
  }
}

/**
 * Orthogonal dependency route in the Gantt's timeline coordinate space.
 * The final segment always runs left-to-right into the dependent bar so the
 * arrow marker points at the bar start. When the dependent starts before the
 * prerequisite ends, the route uses a corridor just left of the target; the
 * first segment may pass under the source bar, which is acceptable because the
 * line layer sits below bars.
 */
export function ganttDependencyPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  stub = 8
): string {
  const endX = targetX - 2
  const corridorX = Math.max(2, Math.min(sourceX + stub, endX - 10))
  const finalX = Math.max(endX, corridorX + 2)
  const round = (value: number): number => Math.round(value * 10) / 10
  return `M ${round(sourceX)} ${round(sourceY)} H ${round(corridorX)} V ${round(targetY)} H ${round(finalX)}`
}

export function ganttToday(): string {
  return localDateISO()
}

export function ganttAddDays(value: string, days: number): string {
  return addDays(value, days)
}

export function ganttDaysBetween(start: string, end: string): number {
  return daysBetween(start, end)
}
