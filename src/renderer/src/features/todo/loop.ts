import {
  TODO_LOOP_WEEKDAY_LABELS,
  isValidDueDate,
  localDateISO,
  todoWeekday,
  type TodoLoop,
  type TodoLoopFrequency
} from './model'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_NEXT_SCAN_DAYS = 800

/**
 * LOOP's day boundary is 06:00 local time, not midnight: a daily template
 * generates its Task in the morning instead of while the user is asleep. A
 * check before 06:00 still belongs to the previous logical day.
 */
export const TODO_LOOP_DAY_START_HOUR = 6

export function todoLoopToday(now = new Date()): string {
  const shifted = new Date(now.getTime())
  shifted.setHours(shifted.getHours() - TODO_LOOP_DAY_START_HOUR)
  return localDateISO(shifted)
}

function dateParts(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number)
  return { year, month, day }
}

export function addTodoLoopDays(date: string, days: number): string {
  const { year, month, day } = dateParts(date)
  const value = new Date(year, month - 1, day)
  value.setDate(value.getDate() + days)
  return localDateISO(value)
}

/** Whole calendar days from `earlier` to `later`; UTC keeps DST out of the math. */
export function todoLoopDayDiff(earlier: string, later: string): number {
  const a = dateParts(earlier)
  const b = dateParts(later)
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / DAY_MS
  )
}

function weekStartMonday(date: string): string {
  return addTodoLoopDays(date, -(todoWeekday(date) - 1))
}

function loopWeekdays(loop: TodoLoop): number[] {
  return loop.weekdays.length > 0 ? loop.weekdays : [todoWeekday(loop.startDate)]
}

function monthKey(date: string): number {
  const { year, month } = dateParts(date)
  return year * 12 + (month - 1)
}

function monthDate(monthIndex: number, day: number): string | null {
  const year = Math.floor(monthIndex / 12)
  const month = (monthIndex % 12) + 1
  const daysInMonth = new Date(year, month, 0).getDate()
  if (day > daysInMonth) return null
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Latest occurrence at or before `through`. Weekly occurrences run inside
 * active weeks anchored to the Monday of `startDate`; monthly occurrences run
 * in active months anchored to `startDate` and are skipped when the month is
 * shorter than `monthDay`.
 */
export function latestTodoLoopOccurrence(loop: TodoLoop, through: string): string | null {
  if (!isValidDueDate(through) || through < loop.startDate) return null

  if (loop.frequency === 'daily') {
    const diff = todoLoopDayDiff(loop.startDate, through)
    return addTodoLoopDays(loop.startDate, Math.floor(diff / loop.interval) * loop.interval)
  }

  if (loop.frequency === 'weekly') {
    const weekdays = loopWeekdays(loop)
    const firstWeek = weekStartMonday(loop.startDate)
    const throughWeek = weekStartMonday(through)
    const weekDiff = Math.floor(todoLoopDayDiff(firstWeek, throughWeek) / 7)
    const activeIndex = Math.floor(weekDiff / loop.interval) * loop.interval

    for (let index = activeIndex; index >= 0; index -= loop.interval) {
      const weekStart = addTodoLoopDays(firstWeek, index * 7)
      let latest: string | null = null
      for (const weekday of weekdays) {
        const candidate = addTodoLoopDays(weekStart, weekday - 1)
        if (candidate < loop.startDate || candidate > through) continue
        if (!latest || candidate > latest) latest = candidate
      }
      if (latest) return latest
    }
    return null
  }

  const startIndex = monthKey(loop.startDate)
  const throughIndex = monthKey(through)
  const activeIndex =
    Math.floor((throughIndex - startIndex) / loop.interval) * loop.interval
  const monthDay = loop.monthDay ?? dateParts(loop.startDate).day

  for (let index = activeIndex; index >= 0; index -= loop.interval) {
    const candidate = monthDate(startIndex + index, monthDay)
    if (!candidate) continue
    if (candidate < loop.startDate || candidate > through) continue
    return candidate
  }
  return null
}

export function matchesTodoLoopDate(loop: TodoLoop, date: string): boolean {
  if (!isValidDueDate(date) || date < loop.startDate) return false
  return latestTodoLoopOccurrence(loop, date) === date
}

export function nextTodoLoopOccurrence(loop: TodoLoop, after: string): string | null {
  let cursor = addTodoLoopDays(after, 1)
  if (cursor < loop.startDate) cursor = loop.startDate
  for (let index = 0; index < MAX_NEXT_SCAN_DAYS; index += 1) {
    if (matchesTodoLoopDate(loop, cursor)) return cursor
    cursor = addTodoLoopDays(cursor, 1)
  }
  return null
}

export interface TodoLoopRefreshPlan {
  lastCheckedOn: string
  lastGeneratedOn: string | null
  /** Occurrence date to create a Task for, or null when nothing is due. */
  occurrence: string | null
}

/**
 * One date refresh for a template. A template is evaluated once per local day;
 * a Task is generated only when the latest occurrence is newer than the last
 * generated one and the template either allows multiple open instances or has
 * none. Missed periods are not backfilled: only the latest due occurrence is
 * created.
 */
export function planTodoLoopRefresh(
  loop: TodoLoop,
  today: string,
  hasOpenInstance: boolean
): TodoLoopRefreshPlan {
  if (loop.lastCheckedOn === today) {
    return {
      lastCheckedOn: today,
      lastGeneratedOn: loop.lastGeneratedOn,
      occurrence: null
    }
  }

  const latest = latestTodoLoopOccurrence(loop, today)
  const newer = latest !== null && (!loop.lastGeneratedOn || latest > loop.lastGeneratedOn)
  const canGenerate = loop.allowMulti || !hasOpenInstance
  const occurrence = newer && canGenerate ? latest : null
  return {
    lastCheckedOn: today,
    lastGeneratedOn: occurrence ?? loop.lastGeneratedOn,
    occurrence
  }
}

const FREQUENCY_UNIT: Record<TodoLoopFrequency, string> = {
  daily: 'DAY',
  weekly: 'WEEK',
  monthly: 'MONTH'
}

export function describeTodoLoop(loop: TodoLoop): string {
  const unit = FREQUENCY_UNIT[loop.frequency]
  const base = loop.interval === 1 ? `EVERY ${unit}` : `EVERY ${loop.interval} ${unit}S`
  if (loop.frequency === 'weekly') {
    const labels = loopWeekdays(loop)
      .map((weekday) => TODO_LOOP_WEEKDAY_LABELS[weekday - 1])
      .join(' ')
    return `${base} · ${labels}`
  }
  if (loop.frequency === 'monthly') {
    return `${base} · DAY ${loop.monthDay ?? dateParts(loop.startDate).day}`
  }
  return base
}
