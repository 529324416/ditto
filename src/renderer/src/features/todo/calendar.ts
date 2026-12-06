import {
  localDateISO,
  type TodoPriority,
  type TodoProject,
  type TodoStatus,
  type TodoTask
} from './model'

const MONTH_LABELS = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER'
] as const

const WEEKDAY_LABELS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
] as const

export type CalendarTag = 'start' | 'end' | 'done'

const TAG_ORDER: CalendarTag[] = ['start', 'end', 'done']

const MARK_PRIORITY: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2 }

export interface CalendarTask {
  id: string
  title: string
  notes: string
  projectId: string
  projectTitle: string
  archived: boolean
  status: TodoStatus
  priority: TodoPriority
  tags: CalendarTag[]
  markCalendar: boolean
  /** The single date this Task highlights in the Calendar grid. */
  markDate: string | null
}

export interface CalendarDay {
  date: string
  day: number
  inMonth: boolean
  isToday: boolean
  isSelected: boolean
  startCount: number
  endCount: number
  doneCount: number
  tasks: CalendarTask[]
  /** Up to three date-focused Tasks shown as titles inside the cell. */
  markedTasks: CalendarTask[]
}

export interface TodoCalendarData {
  monthKey: string
  monthLabel: string
  year: number
  month: number
  weekCount: number
  days: CalendarDay[]
  selectedDate: string
  selectedWeekday: string
  selectedDay: CalendarDay | null
  totalStart: number
  totalEnd: number
  totalDone: number
}

export interface TodoCalendarOptions {
  month: string
  selectedDate?: string
  today?: string
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad(monthIndex + 1)}-${pad(day)}`
}

function parseMonth(value: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  }
  return { year: Number(match[1]), month: Number(match[2]) - 1 }
}

function normalizeDate(value: string | undefined, fallback: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback
}

function taskTagsForDate(
  task: TodoTask,
  date: string
): CalendarTag[] {
  const tags: CalendarTag[] = []
  const startDate = task.dueStartDate ?? task.createdDate
  if (startDate === date) tags.push('start')
  if (task.dueDate === date) tags.push('end')
  if (task.completedDate === date) tags.push('done')
  return tags
}

/**
 * Builds one month of calendar data. START uses the expected start with the
 * created date as fallback, END uses the expected due date, and DONE uses the
 * real completion date. Adjacent-month cells are decorative and never counted.
 */
export function buildTodoCalendar(
  projects: readonly TodoProject[],
  tasks: readonly TodoTask[],
  options: TodoCalendarOptions
): TodoCalendarData {
  const { year, month } = parseMonth(options.month)
  const monthKey = `${year}-${pad(month + 1)}`
  const today = normalizeDate(options.today, localDateISO())
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7
  const weekCount = Math.ceil((firstWeekday + daysInMonth) / 7)
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const tasksByDate = new Map<string, Map<string, CalendarTask>>()

  function addTag(task: TodoTask, date: string, tag: CalendarTag): void {
    if (!date.startsWith(monthKey)) return
    let bucket = tasksByDate.get(date)
    if (!bucket) {
      bucket = new Map()
      tasksByDate.set(date, bucket)
    }
    const project = projectById.get(task.projectId)
    let entry = bucket.get(task.id)
    if (!entry) {
      entry = {
        id: task.id,
        title: task.title,
        notes: task.notes,
        projectId: task.projectId,
        projectTitle: project?.title ?? 'Unknown Project',
        archived: Boolean(project?.archivedAt),
        status: task.status,
        priority: task.priority,
        tags: [],
        markCalendar: task.markCalendar,
        markDate: task.dueDate ?? task.dueStartDate
      }
      bucket.set(task.id, entry)
    }
    if (!entry.tags.includes(tag)) entry.tags.push(tag)
  }

  for (const task of tasks) {
    const startDate = task.dueStartDate ?? task.createdDate
    if (startDate === task.dueDate && startDate === task.completedDate) {
      addTag(task, startDate, 'start')
      addTag(task, startDate, 'end')
      addTag(task, startDate, 'done')
      continue
    }
    const tags = taskTagsForDate(task, startDate)
    for (const tag of tags) addTag(task, startDate, tag)
    if (task.dueDate) {
      for (const tag of taskTagsForDate(task, task.dueDate)) addTag(task, task.dueDate, tag)
    }
    if (task.completedDate) {
      for (const tag of taskTagsForDate(task, task.completedDate)) {
        addTag(task, task.completedDate, tag)
      }
    }
  }

  const days: CalendarDay[] = []
  let totalStart = 0
  let totalEnd = 0
  let totalDone = 0

  const leadingDate = new Date(year, month, 1 - firstWeekday)
  for (let index = 0; index < firstWeekday; index++) {
    const date = new Date(
      leadingDate.getFullYear(),
      leadingDate.getMonth(),
      leadingDate.getDate() + index
    )
    days.push({
      date: dateKey(date.getFullYear(), date.getMonth(), date.getDate()),
      day: date.getDate(),
      inMonth: false,
      isToday: false,
      isSelected: false,
      startCount: 0,
      endCount: 0,
      doneCount: 0,
      tasks: [],
      markedTasks: []
    })
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = dateKey(year, month, day)
    const tasksForDay = [...(tasksByDate.get(date)?.values() ?? [])].sort((a, b) =>
      a.title.localeCompare(b.title)
    )
    for (const task of tasksForDay) {
      task.tags.sort(
        (a, b) => TAG_ORDER.indexOf(a) - TAG_ORDER.indexOf(b)
      )
    }
    const startCount = tasksForDay.filter((task) => task.tags.includes('start')).length
    const endCount = tasksForDay.filter((task) => task.tags.includes('end')).length
    const doneCount = tasksForDay.filter((task) => task.tags.includes('done')).length
    const markedTasks = tasksForDay
      // Completed tasks keep their due-date markers and counts, but they no
      // longer occupy the month grid.
      .filter((task) => task.status !== 'done' && task.markCalendar && task.markDate === date)
      .sort(
        (a, b) =>
          MARK_PRIORITY[a.priority] - MARK_PRIORITY[b.priority] ||
          a.title.localeCompare(b.title)
      )
      .slice(0, 3)
    totalStart += startCount
    totalEnd += endCount
    totalDone += doneCount
    days.push({
      date,
      day,
      inMonth: true,
      isToday: date === today,
      isSelected: false,
      startCount,
      endCount,
      doneCount,
      tasks: tasksForDay,
      markedTasks
    })
  }

  const trailingStart = new Date(year, month + 1, 1)
  const trailingCount = weekCount * 7 - days.length
  for (let offset = 0; offset < trailingCount; offset++) {
    const date = new Date(
      trailingStart.getFullYear(),
      trailingStart.getMonth(),
      trailingStart.getDate() + offset
    )
    days.push({
      date: dateKey(date.getFullYear(), date.getMonth(), date.getDate()),
      day: date.getDate(),
      inMonth: false,
      isToday: false,
      isSelected: false,
      startCount: 0,
      endCount: 0,
      doneCount: 0,
      tasks: [],
      markedTasks: []
    })
  }

  const fallbackSelected = today.startsWith(monthKey)
    ? today
    : `${monthKey}-01`
  const selectedDate = normalizeDate(options.selectedDate, fallbackSelected)
  const effectiveSelected = selectedDate.startsWith(monthKey) ? selectedDate : fallbackSelected
  const selectedDay = days.find((day) => day.date === effectiveSelected) ?? null
  if (selectedDay) selectedDay.isSelected = true
  const selectedParts = effectiveSelected.split('-').map(Number)
  const selectedWeekday =
    WEEKDAY_LABELS[
      new Date(selectedParts[0], selectedParts[1] - 1, selectedParts[2]).getDay()
    ]

  return {
    monthKey,
    monthLabel: `${MONTH_LABELS[month]} ${year}`,
    year,
    month,
    weekCount,
    days,
    selectedDate: effectiveSelected,
    selectedWeekday,
    selectedDay,
    totalStart,
    totalEnd,
    totalDone
  }
}
