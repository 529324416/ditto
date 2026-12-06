import {
  isTodoTask,
  localDateISO,
  type TodoNode,
  type TodoProject,
  type TodoTask,
  type TodoTrashEntry
} from './model'

/**
 * Daily work report data. The REPORT browse mode is a read-only review of the
 * Tasks completed during one local day. It is workspace-wide (no active
 * Project), includes Tasks that were moved to Trash after completion, and
 * deliberately excludes LOOP instances: completing one retires the Task and
 * records no `completedAt`, so it has no completion moment to report.
 *
 * The only time evidence is `completedAt`; the app does not track work
 * sessions, so everything here describes completion rhythm, not working time.
 */

export type ReportHeatLevel = 0 | 1 | 2 | 3 | 4

export interface TodoReportEvent {
  taskId: string
  title: string
  projectId: string
  projectTitle: string
  projectArchived: boolean
  /** ISO timestamp copied from the Task; null only for legacy date-only data. */
  completedAt: string | null
  /** Minutes from local midnight; null when the Task has no usable timestamp. */
  minutes: number | null
  /** `HH:mm` for the paper list; `--:--` when the time is unknown. */
  timeLabel: string
  /** `HH:mm:ss` for hover details. */
  preciseLabel: string
  trashed: boolean
  milestone: boolean
  versionTitle: string | null
  tagTitles: string[]
}

export interface TodoReportRemaining {
  open: number
  overdue: number
  dueToday: number
}

export interface TodoReportProject {
  projectId: string
  title: string
  archived: boolean
  events: TodoReportEvent[]
  /** Live open Tasks in the Project; trashed snapshots never count. */
  remaining: TodoReportRemaining
  /** Share of today's completions, 0..1. */
  share: number
}

export interface TodoReportDay {
  date: string
  weekday: string
  isToday: boolean
  /** 24 hourly completion counts for the 168-hour heat view. */
  buckets: number[]
  /** Heat level for each hour, scaled against the seven-day maximum. */
  levels: ReportHeatLevel[]
  total: number
}

export interface TodoReportHeatEvent {
  taskId: string
  projectId: string
  date: string
  hour: number
  /** Minutes from local midnight; used to place the event in the 48 half-hour buckets. */
  minutes: number
}

/** A completion inside the seven-day window with its full display metadata. */
export interface TodoReportWeekEvent extends TodoReportEvent {
  date: string
}

export interface TodoDailyReport {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string
  weekday: string
  /** Today's completions in local chronological order; unknown times sort last. */
  events: TodoReportEvent[]
  projects: TodoReportProject[]
  total: number
  projectCount: number
  /** Number of Project changes between consecutive completions. */
  switches: number
  firstLabel: string | null
  firstAt: string | null
  lastLabel: string | null
  lastAt: string | null
  /** Longest gap between two completions, in whole minutes. */
  longestGapMinutes: number
  longestGapFrom: string | null
  longestGapTo: string | null
  /** 48 half-hour completion counts for the 24-hour timeline heat ribbon. */
  buckets30: number[]
  levels30: ReportHeatLevel[]
  maxBucket30: number
  /** The last seven local days (oldest first, today last) for the heat view. */
  days168: TodoReportDay[]
  maxHour168: number
  /**
   * Completion events inside the seven-day window with their Project id. The
   * AI review filters this by its exclusion list so an excluded Project never
   * contributes to the data sent to the model.
   */
  heatEvents: TodoReportHeatEvent[]
  /** The same seven-day window with full event metadata for the timeline. */
  weekEvents: TodoReportWeekEvent[]
  /**
   * Stable fingerprint of the reported completion set plus Project backlog
   * counts. The AI review cache compares it to decide whether a generated
   * summary is stale.
   */
  signature: string
}

export interface TodoDailyReportInput {
  items: readonly TodoNode[]
  trash: readonly TodoTrashEntry[]
  projects: readonly TodoProject[]
  versionTitleById: ReadonlyMap<string, string>
  tagTitleById: ReadonlyMap<string, string>
  now?: Date
}

const WEEKDAY_LABELS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
] as const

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

const MINUTES_PER_DAY = 24 * 60

interface CollectedEvent {
  task: TodoTask
  at: Date | null
  trashed: boolean
}

/**
 * Parses a Task completion timestamp. Date-only legacy values are read as local
 * midnight instead of UTC midnight so they never drift to the previous day.
 */
function parseCompletionTimestamp(value: string | null): Date | null {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    return new Date(year, month - 1, day)
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function clockLabel(date: Date, withSeconds: boolean): string {
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return withSeconds ? `${clock}:${pad(date.getSeconds())}` : clock
}

/** Formats one event's clock; a Task without a usable timestamp shows `--:--`. */
export function reportEventClock(date: Date | null, withSeconds = false): string {
  if (!date) return withSeconds ? '--:--:--' : '--:--'
  return clockLabel(date, withSeconds)
}

/** `DEC 6, 2026`; used by the page header and the paper masthead. */
export function reportDateLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return `${MONTH_LABELS[month - 1] ?? '???'} ${day}, ${year}`
}

/** `DEC 6`; used by the 168-hour day labels. */
export function reportShortDateLabel(date: string): string {
  const [, month, day] = date.split('-').map(Number)
  return `${MONTH_LABELS[month - 1] ?? '???'} ${day}`
}

/** `3H 20M` / `45M` / `—`; the paper header's longest-gap value. */
export function reportGapLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 1) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = Math.round(minutes % 60)
  if (hours === 0) return `${rest}M`
  return rest === 0 ? `${hours}H` : `${hours}H ${rest}M`
}

/** 0 stays 0; any completion maps to a 1–4 level through a square-root ramp. */
function heatLevel(count: number, max: number): ReportHeatLevel {
  if (count <= 0 || max <= 0) return 0
  const ratio = count / max
  return Math.max(1, Math.min(4, Math.ceil(Math.sqrt(ratio) * 4))) as ReportHeatLevel
}

function localDay(base: Date, offset: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset)
}

function dayWeekday(date: Date): string {
  return WEEKDAY_LABELS[date.getDay()] ?? 'DAY'
}

/**
 * Collects completion candidates from live Tasks plus Trash snapshots. Trash is
 * included because `CLEAR COMPLETED` moves finished Tasks there; without it the
 * day would go blank as soon as someone tidied up. LOOP instances are always
 * skipped: their completion retires the Task without a timestamp.
 */
function collectEvents(input: TodoDailyReportInput): CollectedEvent[] {
  const byId = new Map<string, CollectedEvent>()
  const add = (task: TodoTask, trashed: boolean): void => {
    if (task.status !== 'done' || task.loopTemplateId) return
    if (byId.has(task.id)) return
    byId.set(task.id, {
      task,
      at: parseCompletionTimestamp(task.completedAt),
      trashed
    })
  }

  for (const node of input.items) {
    if (isTodoTask(node)) add(node, false)
  }
  for (const entry of input.trash) {
    for (const node of entry.nodes) {
      if (isTodoTask(node)) add(node, true)
    }
  }

  return [...byId.values()]
}

function eventLocalDate(event: CollectedEvent): string | null {
  if (event.at) return localDateISO(event.at)
  const { completedDate } = event.task
  return completedDate && /^\d{4}-\d{2}-\d{2}$/.test(completedDate) ? completedDate : null
}

function toReportEvent(
  event: CollectedEvent,
  project: TodoProject | null,
  input: TodoDailyReportInput
): TodoReportEvent {
  const { task } = event
  return {
    taskId: task.id,
    title: task.title,
    projectId: task.projectId,
    projectTitle: project?.title ?? 'Unknown project',
    projectArchived: Boolean(project?.archivedAt),
    completedAt: task.completedAt,
    minutes: event.at
      ? event.at.getHours() * 60 + event.at.getMinutes()
      : null,
    timeLabel: reportEventClock(event.at),
    preciseLabel: reportEventClock(event.at, true),
    trashed: event.trashed,
    milestone: task.isMilestone,
    versionTitle: task.versionId ? (input.versionTitleById.get(task.versionId) ?? null) : null,
    tagTitles: task.tagIds
      .map((id) => input.tagTitleById.get(id))
      .filter((title): title is string => Boolean(title))
  }
}

function projectRemaining(
  input: TodoDailyReportInput,
  projectId: string,
  today: string
): TodoReportRemaining {
  let open = 0
  let overdue = 0
  let dueToday = 0
  for (const node of input.items) {
    if (!isTodoTask(node) || node.projectId !== projectId || node.status !== 'open') continue
    open += 1
    if (node.dueDate && node.dueDate < today) overdue += 1
    if (node.dueDate === today) dueToday += 1
  }
  return { open, overdue, dueToday }
}

function buildDays168(
  events: CollectedEvent[],
  today: Date
): { days: TodoReportDay[]; maxHour: number } {
  const days: TodoReportDay[] = []
  const byDate = new Map<string, TodoReportDay>()
  for (let offset = -6; offset <= 0; offset += 1) {
    const day = localDay(today, offset)
    const date = localDateISO(day)
    const reportDay: TodoReportDay = {
      date,
      weekday: dayWeekday(day),
      isToday: offset === 0,
      buckets: Array.from({ length: 24 }, () => 0),
      levels: Array.from({ length: 24 }, () => 0 as ReportHeatLevel),
      total: 0
    }
    days.push(reportDay)
    byDate.set(date, reportDay)
  }

  let maxHour = 0
  for (const event of events) {
    if (!event.at) continue
    const reportDay = byDate.get(localDateISO(event.at))
    if (!reportDay) continue
    const hour = event.at.getHours()
    reportDay.buckets[hour] += 1
    reportDay.total += 1
    maxHour = Math.max(maxHour, reportDay.buckets[hour])
  }

  for (const reportDay of days) {
    reportDay.levels = reportDay.buckets.map((count) => heatLevel(count, maxHour))
  }

  return { days, maxHour }
}

/**
 * Builds one day's report. Pure: callers pass the raw Task / Trash / Project
 * collections and the current time, so this is unit-testable without Vue.
 */
export function buildTodoDailyReport(input: TodoDailyReportInput): TodoDailyReport {
  const now = input.now ?? new Date()
  const date = localDateISO(now)
  const weekday = dayWeekday(now)
  const projectById = new Map(input.projects.map((project) => [project.id, project]))
  const collected = collectEvents(input)
  const members = collected.filter((event) => eventLocalDate(event) === date)

  const todayEvents = members
    .map((event) => toReportEvent(event, projectById.get(event.task.projectId) ?? null, input))
    .sort((left, right) => {
      const leftTime = left.minutes ?? Number.POSITIVE_INFINITY
      const rightTime = right.minutes ?? Number.POSITIVE_INFINITY
      if (leftTime !== rightTime) return leftTime - rightTime
      return left.title.localeCompare(right.title)
    })

  const projectBuckets = new Map<string, TodoReportEvent[]>()
  for (const event of todayEvents) {
    const bucket = projectBuckets.get(event.projectId)
    if (bucket) bucket.push(event)
    else projectBuckets.set(event.projectId, [event])
  }

  const total = todayEvents.length
  const projects: TodoReportProject[] = [...projectBuckets.entries()]
    .map(([projectId, events]) => {
      const project = projectById.get(projectId) ?? null
      return {
        projectId,
        title: project?.title ?? 'Unknown project',
        archived: Boolean(project?.archivedAt),
        events,
        remaining: projectRemaining(input, projectId, date),
        share: total ? events.length / total : 0
      }
    })
    .sort((left, right) => {
      if (left.events.length !== right.events.length) {
        return right.events.length - left.events.length
      }
      const leftFirst = left.events[0]?.minutes ?? Number.POSITIVE_INFINITY
      const rightFirst = right.events[0]?.minutes ?? Number.POSITIVE_INFINITY
      if (leftFirst !== rightFirst) return leftFirst - rightFirst
      return left.title.localeCompare(right.title)
    })

  const timedEvents = members
    .filter((event): event is CollectedEvent & { at: Date } => Boolean(event.at))
    .sort((left, right) => left.at.getTime() - right.at.getTime())

  let switches = 0
  for (let index = 1; index < timedEvents.length; index += 1) {
    if (timedEvents[index].task.projectId !== timedEvents[index - 1].task.projectId) {
      switches += 1
    }
  }

  let longestGapMinutes = 0
  let longestGapFrom: string | null = null
  let longestGapTo: string | null = null
  for (let index = 1; index < timedEvents.length; index += 1) {
    const previous = timedEvents[index - 1].at
    const current = timedEvents[index].at
    const gap = Math.round((current.getTime() - previous.getTime()) / 60_000)
    if (gap > longestGapMinutes) {
      longestGapMinutes = gap
      longestGapFrom = clockLabel(previous, false)
      longestGapTo = clockLabel(current, false)
    }
  }

  const buckets30 = Array.from({ length: 48 }, () => 0)
  for (const event of timedEvents) {
    const minutes = event.at.getHours() * 60 + event.at.getMinutes()
    const index = Math.min(47, Math.max(0, Math.floor(minutes / 30)))
    buckets30[index] += 1
  }
  const maxBucket30 = buckets30.reduce((max, count) => Math.max(max, count), 0)
  const levels30 = buckets30.map((count) => heatLevel(count, maxBucket30))

  const { days: days168, maxHour: maxHour168 } = buildDays168(collected, now)
  const heatDates = new Set(days168.map((day) => day.date))
  const weekEvents: TodoReportWeekEvent[] = []
  for (const event of collected) {
    if (!event.at) continue
    const eventDate = localDateISO(event.at)
    if (!heatDates.has(eventDate)) continue
    weekEvents.push({
      ...toReportEvent(event, projectById.get(event.task.projectId) ?? null, input),
      date: eventDate
    })
  }
  weekEvents.sort((left, right) => {
    if (left.date !== right.date) return left.date.localeCompare(right.date)
    const leftTime = left.minutes ?? Number.POSITIVE_INFINITY
    const rightTime = right.minutes ?? Number.POSITIVE_INFINITY
    if (leftTime !== rightTime) return leftTime - rightTime
    return left.title.localeCompare(right.title)
  })
  const heatEvents: TodoReportHeatEvent[] = weekEvents.map((event) => ({
    taskId: event.taskId,
    projectId: event.projectId,
    date: event.date,
    hour: Math.floor((event.minutes ?? 0) / 60),
    minutes: event.minutes ?? 0
  }))

  const first = timedEvents[0] ?? null
  const last = timedEvents[timedEvents.length - 1] ?? null
  const signature = [
    date,
    members
      .map((event) => event.task.id)
      .sort()
      .join(','),
    projects
      .map(
        (project) =>
          `${project.projectId}:${project.remaining.open}:${project.remaining.overdue}:${project.remaining.dueToday}`
      )
      .sort()
      .join(','),
    heatEvents
      .map((event) => `${event.date}:${event.hour}:${event.taskId}`)
      .sort()
      .join(',')
  ].join('|')

  return {
    date,
    weekday,
    events: todayEvents,
    projects,
    total,
    projectCount: projects.length,
    switches,
    firstLabel: first ? clockLabel(first.at, false) : null,
    firstAt: first ? first.at.toISOString() : null,
    lastLabel: last ? clockLabel(last.at, false) : null,
    lastAt: last ? last.at.toISOString() : null,
    longestGapMinutes,
    longestGapFrom,
    longestGapTo,
    buckets30,
    levels30,
    maxBucket30,
    days168,
    maxHour168,
    heatEvents,
    weekEvents,
    signature
  }
}

/** A 10-minute timeline dot bucket; dense minutes collapse into one marker. */
export interface TodoReportCluster {
  key: string
  minutes: number
  events: TodoReportEvent[]
}

const CLUSTER_MINUTES = 10

/**
 * Groups today's timed events into timeline markers. Events without a usable
 * timestamp are deliberately omitted from the axis (the paper still lists
 * them); a cluster keeps its original order and the average minute.
 */
export function buildTodoReportClusters(
  events: readonly TodoReportEvent[]
): TodoReportCluster[] {
  const buckets = new Map<number, TodoReportEvent[]>()
  for (const event of events) {
    if (event.minutes === null) continue
    const bucket = Math.floor(event.minutes / CLUSTER_MINUTES)
    const list = buckets.get(bucket)
    if (list) list.push(event)
    else buckets.set(bucket, [event])
  }

  return [...buckets.entries()]
    .map(([bucket, list]) => {
      const minutes = Math.round(
        list.reduce((sum, event) => sum + (event.minutes ?? 0), 0) / list.length
      )
      return {
        key: String(bucket),
        minutes: Math.min(MINUTES_PER_DAY - 1, Math.max(0, minutes)),
        events: list
      }
    })
    .sort((left, right) => left.minutes - right.minutes)
}
