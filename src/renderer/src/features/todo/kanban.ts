import {
  buildTodoFocus,
  buildTodoFocusQueue,
  type TodoFocusBucket,
  type TodoFocusItem
} from './focus'
import { localDateISO, localDateOffset } from './model'
import type { TodoProject, TodoTask } from './model'

export interface TodoKanbanColumn {
  id: TodoFocusBucket
  label: string
  hint: string
  items: TodoFocusItem[]
}

export interface TodoKanbanData {
  columns: TodoKanbanColumn[]
  open: number
  overdue: number
  dueToday: number
  startToday: number
  completedToday: number
}

const COLUMN_META: Record<TodoFocusBucket, { label: string; hint: string }> = {
  overdue: { label: 'OVERDUE', hint: 'PAST DUE' },
  today: { label: 'TODAY', hint: 'DUE TODAY' },
  next3: { label: 'NEXT 3 DAYS', hint: 'SOON' },
  next7: { label: 'NEXT 7 DAYS', hint: 'THIS WEEK' },
  later: { label: 'LATER', hint: 'BEYOND 7 DAYS' },
  none: { label: 'NO DATE', hint: 'UNSCHEDULED' }
}

const COLUMN_ORDER: TodoFocusBucket[] = [
  'overdue',
  'today',
  'next3',
  'next7',
  'later',
  'none'
]

export type TodoKanbanAddBucket = 'today' | 'next3' | 'next7' | 'later'

export type TodoKanbanDropBucket = TodoKanbanAddBucket | 'none'

const ADD_DUE_OFFSETS: Record<TodoKanbanAddBucket, number> = {
  today: 0,
  next3: 3,
  next7: 7,
  later: 15
}

const DROP_DUE_OFFSETS: Record<TodoKanbanAddBucket, number> = {
  today: 0,
  next3: 3,
  next7: 7,
  later: 14
}

export function isTodoKanbanAddBucket(id: TodoFocusBucket): id is TodoKanbanAddBucket {
  return id === 'today' || id === 'next3' || id === 'next7' || id === 'later'
}

/** Default due date for a new Task created from a Kanban column. */
export function todoKanbanAddDueDate(id: TodoFocusBucket): string | null {
  return isTodoKanbanAddBucket(id) ? localDateOffset(ADD_DUE_OFFSETS[id]) : null
}

/**
 * OVERDUE is source-only: a card may be dragged out of it but never dropped
 * into it. Every other column accepts a dragged card.
 */
export function canTodoKanbanDrop(id: TodoFocusBucket): id is TodoKanbanDropBucket {
  return id !== 'overdue'
}

/**
 * Due date applied to a card dropped into a column: TODAY stays today, the
 * date columns move to +3 / +7 / +14 days, and NO DATE clears the due date.
 */
export function todoKanbanDropDueDate(
  id: TodoKanbanDropBucket,
  today = localDateISO()
): string | null {
  if (id === 'none') return null
  const [year, month, day] = today.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + DROP_DUE_OFFSETS[id])
  return localDateISO(date)
}

export function buildTodoKanban(
  projects: readonly TodoProject[],
  tasks: readonly TodoTask[],
  today = localDateISO()
): TodoKanbanData {
  const queue = buildTodoFocusQueue(projects, tasks, today)
  const summary = buildTodoFocus(projects, tasks, today)

  return {
    columns: COLUMN_ORDER.map((id) => ({
      id,
      label: COLUMN_META[id].label,
      hint: COLUMN_META[id].hint,
      items: queue.filter((item) => item.bucket === id)
    })),
    open: summary.open,
    overdue: summary.overdue,
    dueToday: summary.dueToday,
    startToday: summary.startToday,
    completedToday: summary.completedToday
  }
}
