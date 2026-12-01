import {
  isTodoTask,
  localDateISO,
  type TodoPriority,
  type TodoProject,
  type TodoTask
} from './model'

export type TodoFocusBucket = 'overdue' | 'today' | 'next3' | 'next7' | 'later' | 'none'

export const TODO_FOCUS_BUCKETS: readonly TodoFocusBucket[] = [
  'overdue',
  'today',
  'next3',
  'next7',
  'later',
  'none'
] as const

const PRIORITY_WEIGHT: Record<TodoPriority, number> = {
  high: 3,
  normal: 2,
  low: 1
}

const URGENCY_WEIGHT: Record<TodoFocusBucket, number> = {
  overdue: 10,
  today: 7,
  next3: 4,
  next7: 2,
  later: 1,
  none: 0
}

export interface TodoFocusItem {
  id: string
  title: string
  notes: string
  projectId: string
  projectTitle: string
  priority: TodoPriority
  dueDate: string | null
  dueStartDate: string | null
  effectiveStart: string
  createdDate: string
  bucket: TodoFocusBucket
  score: number
  startedToday: boolean
  /** Calendar-marked Tasks keep their date: KANBAN rejects dropping them. */
  markCalendar: boolean
}

export interface TodoFocusSummary {
  open: number
  overdue: number
  dueToday: number
  startToday: number
  completedToday: number
  next7: number
  items: TodoFocusItem[]
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(year, month - 1, day)
  next.setDate(next.getDate() + days)
  return localDateISO(next)
}

export function todoFocusBucket(dueDate: string | null, today = localDateISO()): TodoFocusBucket {
  if (!dueDate) return 'none'
  if (dueDate < today) return 'overdue'
  if (dueDate === today) return 'today'
  if (dueDate <= addDays(today, 3)) return 'next3'
  if (dueDate <= addDays(today, 7)) return 'next7'
  return 'later'
}

export function todoFocusScore(task: TodoTask, today = localDateISO()): number {
  return PRIORITY_WEIGHT[task.priority] * 2 + URGENCY_WEIGHT[todoFocusBucket(task.dueDate, today)]
}

export function compareTodoFocus(a: TodoFocusItem, b: TodoFocusItem): number {
  if (a.score !== b.score) return b.score - a.score
  if (a.dueDate === null && b.dueDate !== null) return 1
  if (a.dueDate !== null && b.dueDate === null) return -1
  if (a.dueDate !== b.dueDate) return (a.dueDate ?? '').localeCompare(b.dueDate ?? '')
  const priority = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
  if (priority !== 0) return priority
  if (a.createdDate !== b.createdDate) return a.createdDate.localeCompare(b.createdDate)
  return a.title.localeCompare(b.title)
}

/**
 * Open Tasks from active Projects, sorted by the same mixed priority/date score
 * used by the Kanban board. Archived Projects stay out of actionable focus.
 */
export function buildTodoFocusQueue(
  projects: readonly TodoProject[],
  tasks: readonly TodoTask[],
  today = localDateISO()
): TodoFocusItem[] {
  const activeProjectIds = new Set(
    projects.filter((project) => !project.archivedAt).map((project) => project.id)
  )
  const projectById = new Map(projects.map((project) => [project.id, project]))

  return tasks
    .filter(
      (task) =>
        isTodoTask(task) &&
        task.status === 'open' &&
        activeProjectIds.has(task.projectId)
    )
    .map<TodoFocusItem>((task) => {
      const effectiveStart = task.dueStartDate ?? task.createdDate
      return {
        id: task.id,
        title: task.title,
        notes: task.notes,
        projectId: task.projectId,
        projectTitle: projectById.get(task.projectId)?.title ?? 'Unknown Project',
        priority: task.priority,
        dueDate: task.dueDate,
        dueStartDate: task.dueStartDate,
        effectiveStart,
        createdDate: task.createdDate,
        bucket: todoFocusBucket(task.dueDate, today),
        score: todoFocusScore(task, today),
        startedToday: effectiveStart === today,
        markCalendar: task.markCalendar
      }
    })
    .sort(compareTodoFocus)
}

export function buildTodoFocus(
  projects: readonly TodoProject[],
  tasks: readonly TodoTask[],
  today = localDateISO()
): TodoFocusSummary {
  const queue = buildTodoFocusQueue(projects, tasks, today)
  const activeProjectIds = new Set(
    projects.filter((project) => !project.archivedAt).map((project) => project.id)
  )
  const completedToday = tasks.filter(
    (task) =>
      isTodoTask(task) &&
      task.status === 'done' &&
      !task.loopTemplateId &&
      activeProjectIds.has(task.projectId) &&
      task.completedDate === today
  ).length
  const next7 = queue.filter(
    (item) => item.dueDate !== null && item.dueDate > today && item.dueDate <= addDays(today, 7)
  ).length

  return {
    open: queue.length,
    overdue: queue.filter((item) => item.bucket === 'overdue').length,
    dueToday: queue.filter((item) => item.bucket === 'today').length,
    startToday: queue.filter((item) => item.startedToday).length,
    completedToday,
    next7,
    items: queue
      .filter(
        (item) =>
          (item.bucket !== 'later' && item.bucket !== 'none') ||
          item.startedToday
      )
      .slice(0, 4)
  }
}
