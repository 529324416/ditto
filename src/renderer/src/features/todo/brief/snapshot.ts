import type { ProjectHealthSnapshot } from '../health/model'
import {
  isTodoTask,
  type TodoCollection,
  type TodoNode,
  type TodoPriority,
  type TodoProject,
  type TodoTagTemplate,
  type TodoTask
} from '../model'

export const TODO_BRIEF_DEFAULT_MAX_TASKS = 40
export const TODO_BRIEF_RECENT_COMPLETED_LIMIT = 10

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

function dateParts(value: string): [number, number, number] {
  const [year, month, day] = value.split('-').map(Number)
  return [year, month, day]
}

export function addBriefDays(value: string, days: number): string {
  const [year, month, day] = dateParts(value)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0')
  const nextDay = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${nextMonth}-${nextDay}`
}

export function briefWeekday(value: string): string {
  const [year, month, day] = dateParts(value)
  return WEEKDAYS[new Date(year, month - 1, day).getDay()]
}

export interface TodoBriefTaskSnapshot {
  id: string
  title: string
  projectId: string
  projectTitle: string
  groupPath: string | null
  priority: TodoPriority
  dueStartDate: string | null
  dueDate: string | null
  completedDate: string | null
  tags: string[]
}

export interface TodoBriefProjectSnapshot {
  id: string
  title: string
  collection: string | null
  total: number
  done: number
  open: number
  completion: number
  overdue: number
  dueToday: number
  dueNext7: number
  health: number | null
}

export interface TodoBriefMetrics {
  activeProjects: number
  archivedProjects: number
  totalTasks: number
  openTasks: number
  doneTasks: number
  completionPercent: number
  overdue: number
  dueToday: number
  dueNext7: number
  startingToday: number
  completedToday: number
  completedLast7: number
}

export interface TodoBriefSnapshot {
  today: string
  weekday: string
  metrics: TodoBriefMetrics
  projects: TodoBriefProjectSnapshot[]
  tasks: TodoBriefTaskSnapshot[]
  recentCompleted: TodoBriefTaskSnapshot[]
  omittedOpenTasks: number
}

export interface TodoBriefSnapshotInput {
  projects: readonly TodoProject[]
  nodes: readonly TodoNode[]
  collections: readonly TodoCollection[]
  tagTemplates: readonly TodoTagTemplate[]
  health: Record<string, ProjectHealthSnapshot>
  today: string
  maxTasks?: number
}

function compareText(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

function priorityRank(priority: TodoPriority): number {
  if (priority === 'high') return 0
  if (priority === 'normal') return 1
  return 2
}

function taskBucket(task: TodoTask, today: string, next7: string): number {
  if (!task.dueDate) return 4
  if (task.dueDate < today) return 0
  if (task.dueDate === today) return 1
  if (task.dueDate <= next7) return 2
  return 3
}

function completionDate(task: TodoTask): string | null {
  if (task.completedDate) return task.completedDate
  if (!task.completedAt) return null
  const date = new Date(task.completedAt)
  if (Number.isNaN(date.getTime())) return null
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function groupPath(task: TodoTask, nodeById: ReadonlyMap<string, TodoNode>): string | null {
  const parts: string[] = []
  let parentId = task.parentId
  let guard = 0
  while (parentId && guard < 64) {
    const parent = nodeById.get(parentId)
    if (!parent || parent.type !== 'group') break
    parts.push(parent.title)
    parentId = parent.parentId
    guard += 1
  }
  if (parts.length === 0) return null
  return parts.reverse().join(' / ')
}

export function buildTodoBriefSnapshot(input: TodoBriefSnapshotInput): TodoBriefSnapshot {
  const today = input.today
  const next7 = addBriefDays(today, 7)
  const sevenDaysAgo = addBriefDays(today, -6)
  const maxTasks = Math.max(1, Math.round(input.maxTasks ?? TODO_BRIEF_DEFAULT_MAX_TASKS))

  const collectionById = new Map(input.collections.map((collection) => [collection.id, collection]))
  const nodeById = new Map(input.nodes.map((node) => [node.id, node]))
  const activeProjects = input.projects.filter((project) => !project.archivedAt)
  const activeProjectIds = new Set(activeProjects.map((project) => project.id))
  const activeTasks = input.nodes
    .filter(isTodoTask)
    .filter((task) => activeProjectIds.has(task.projectId))
  // In-progress Tasks are omitted from the brief entirely. Completed LOOP
  // instances are retirement records, not daily completions, so legacy ones are
  // omitted as well; open LOOP instances remain actionable.
  const scopedTasks = activeTasks.filter((task) => {
    if (task.status === 'open' && task.softDone) return false
    if (task.status === 'done' && task.loopTemplateId) return false
    return true
  })
  const openTasks = scopedTasks.filter((task) => task.status === 'open')
  const doneTasks = scopedTasks.filter((task) => task.status === 'done')

  const tagTitleById = new Map<string, string>()
  for (const template of input.tagTemplates) {
    for (const tag of template.items) tagTitleById.set(tag.id, tag.title)
  }

  const projectSnapshots: TodoBriefProjectSnapshot[] = []
  for (const project of activeProjects) {
    const tasks = scopedTasks.filter((task) => task.projectId === project.id)
    const done = tasks.filter((task) => task.status === 'done').length
    const open = tasks.length - done
    const overdue = tasks.filter(
      (task) => task.status === 'open' && Boolean(task.dueDate && task.dueDate < today)
    ).length
    const dueToday = tasks.filter(
      (task) => task.status === 'open' && task.dueDate === today
    ).length
    const dueNext7 = tasks.filter(
      (task) =>
        task.status === 'open' &&
        Boolean(task.dueDate && task.dueDate > today && task.dueDate <= next7)
    ).length
    projectSnapshots.push({
      id: project.id,
      title: project.title,
      collection: project.collectionId
        ? (collectionById.get(project.collectionId)?.title ?? null)
        : null,
      total: tasks.length,
      done,
      open,
      completion: tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100),
      overdue,
      dueToday,
      dueNext7,
      health: input.health[project.id]?.overall ?? null
    })
  }
  projectSnapshots.sort((a, b) => compareText(a.title, b.title) || compareText(a.id, b.id))

  const toSnapshot = (task: TodoTask, projectTitle: string): TodoBriefTaskSnapshot => ({
    id: task.id,
    title: task.title,
    projectId: task.projectId,
    projectTitle,
    groupPath: groupPath(task, nodeById),
    priority: task.priority,
    dueStartDate: task.dueStartDate,
    dueDate: task.dueDate,
    completedDate: completionDate(task),
    tags: task.tagIds.map((id) => tagTitleById.get(id)).filter((title): title is string => Boolean(title))
  })

  const projectTitleById = new Map(activeProjects.map((project) => [project.id, project.title]))
  const sortedOpen = [...openTasks].sort((a, b) => {
    const bucket = taskBucket(a, today, next7) - taskBucket(b, today, next7)
    if (bucket !== 0) return bucket
    const due = compareText(a.dueDate ?? '9999-99-99', b.dueDate ?? '9999-99-99')
    if (due !== 0) return due
    const priority = priorityRank(a.priority) - priorityRank(b.priority)
    if (priority !== 0) return priority
    const created = compareText(a.createdDate, b.createdDate)
    if (created !== 0) return created
    return compareText(a.title, b.title) || compareText(a.id, b.id)
  })

  const tasks = sortedOpen
    .slice(0, maxTasks)
    .map((task) => toSnapshot(task, projectTitleById.get(task.projectId) ?? ''))

  const recentCompleted = scopedTasks
    .filter((task) => task.status === 'done')
    .filter((task) => {
      const date = completionDate(task)
      return date !== null && date >= sevenDaysAgo && date <= today
    })
    .sort((a, b) => {
      const completed = compareText(
        completionDate(b) ?? '',
        completionDate(a) ?? ''
      )
      if (completed !== 0) return completed
      return compareText(a.title, b.title) || compareText(a.id, b.id)
    })
    .slice(0, TODO_BRIEF_RECENT_COMPLETED_LIMIT)
    .map((task) => toSnapshot(task, projectTitleById.get(task.projectId) ?? ''))

  const completedToday = scopedTasks.filter(
    (task) => task.status === 'done' && completionDate(task) === today
  ).length
  const completedLast7 = scopedTasks.filter((task) => {
    const date = completionDate(task)
    return task.status === 'done' && date !== null && date >= sevenDaysAgo && date <= today
  }).length

  return {
    today,
    weekday: briefWeekday(today),
    metrics: {
      activeProjects: activeProjects.length,
      archivedProjects: input.projects.length - activeProjects.length,
      totalTasks: scopedTasks.length,
      openTasks: openTasks.length,
      doneTasks: doneTasks.length,
      completionPercent:
        scopedTasks.length === 0
          ? 0
          : Math.round((doneTasks.length / scopedTasks.length) * 100),
      overdue: openTasks.filter((task) => Boolean(task.dueDate && task.dueDate < today)).length,
      dueToday: openTasks.filter((task) => task.dueDate === today).length,
      dueNext7: openTasks.filter(
        (task) => Boolean(task.dueDate && task.dueDate > today && task.dueDate <= next7)
      ).length,
      startingToday: openTasks.filter((task) => task.dueStartDate === today).length,
      completedToday,
      completedLast7
    },
    projects: projectSnapshots,
    tasks,
    recentCompleted,
    omittedOpenTasks: Math.max(0, sortedOpen.length - tasks.length)
  }
}

export function briefSnapshotTaskIds(snapshot: TodoBriefSnapshot): Set<string> {
  return new Set([
    ...snapshot.tasks.map((task) => task.id),
    ...snapshot.recentCompleted.map((task) => task.id)
  ])
}

const NUMERIC_CLAIM = /(\d+|[一二两三四五六七八九十百]+)\s*(个|项|条|件|天|日|周|个月|年)/

/**
 * Headlines are the most visible line in the brief. When a model writes its own
 * counts they can contradict the deterministic metrics, so numeric claims are
 * replaced by this local, always-accurate headline.
 */
export function headlineHasNumericClaim(headline: string): boolean {
  return NUMERIC_CLAIM.test(headline)
}

export function defaultTodoBriefHeadline(snapshot: TodoBriefSnapshot): string {
  const metrics = snapshot.metrics
  if (metrics.overdue > 0) return '先清理逾期，再推进今天到期的关键事项'
  if (metrics.dueToday > 0) return '先完成今天到期的事项，再推进后续安排'
  if (metrics.dueNext7 > 0) return '推进未来一周的关键事项'
  if (metrics.openTasks > 0) return '挑一件最重要的事开始'
  return '整理下一步，保持节奏'
}
