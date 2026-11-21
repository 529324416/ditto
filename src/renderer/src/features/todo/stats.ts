import { buildTodoCompletionHeatmap, type CompletionHeatmapData } from './heatmap'
import {
  isTodoDueToday,
  isTodoOverdue,
  localDateISO,
  type TodoProject,
  type TodoTask
} from './model'

export interface TodoProjectStat {
  id: string
  title: string
  archived: boolean
  total: number
  done: number
  open: number
  completion: number
  lastActivityAt: string | null
}

export interface TodoStatsSnapshot {
  total: number
  done: number
  open: number
  completion: number
  dueToday: number
  overdue: number
  activeProjects: number
  archivedProjects: number
  maxDay: { count: number; date: string | null }
  max7: { count: number; startDate: string | null; endDate: string | null }
  currentStreak: number
  longestStreak: number
  activeDays: number
  recent7: number
  previous7: number
  delta7: number
  activityRate: number
  averageDaily30: number
  latestProjects: TodoProjectStat[]
  ranking: TodoProjectStat[]
  heatmap: CompletionHeatmapData
  startDate: string
  endDate: string
}

export interface TodoStatsOptions {
  endDate?: Date
}

function maxTimestamp(...values: Array<string | null | undefined>): string | null {
  let latest = Number.NEGATIVE_INFINITY
  let result: string | null = null
  for (const value of values) {
    if (!value) continue
    const timestamp = Date.parse(value)
    if (Number.isNaN(timestamp) || timestamp <= latest) continue
    latest = timestamp
    result = value
  }
  return result
}

/**
 * Pure global stats builder. It deliberately uses all projects in the current
 * Workspace, including archived ones for totals/heatmap, while the completion
 * ranking excludes archived projects.
 */
export function buildTodoStats(
  projects: readonly TodoProject[],
  tasks: readonly TodoTask[],
  options: TodoStatsOptions = {}
): TodoStatsSnapshot {
  const endDate = options.endDate ?? new Date()
  // LOOP instances are retired into their template; legacy completed instances
  // never count toward daily totals, streaks or the completion heatmap.
  const countableTasks = tasks.filter(
    (task) => !(task.status === 'done' && task.loopTemplateId)
  )
  const heatmap = buildTodoCompletionHeatmap(countableTasks, { endDate })
  const days = heatmap.months.flatMap((month) => month.days).filter((day) => !day.future)

  const done = countableTasks.filter((task) => task.status === 'done').length
  const open = countableTasks.length - done
  const completion =
    countableTasks.length === 0 ? 0 : Math.round((done / countableTasks.length) * 100)
  const dueToday = countableTasks.filter(isTodoDueToday).length
  const overdue = countableTasks.filter(isTodoOverdue).length

  let maxDayCount = 0
  let maxDayDate: string | null = null
  let currentStreak = 0
  let longestStreak = 0
  let runningStreak = 0
  let activeDays = 0

  for (const day of days) {
    if (day.count > maxDayCount) {
      maxDayCount = day.count
      maxDayDate = day.date
    }
    if (day.count > 0) {
      activeDays += 1
      runningStreak += 1
      if (runningStreak > longestStreak) longestStreak = runningStreak
    } else {
      runningStreak = 0
    }
  }

  let streakEnd = days.length - 1
  if (streakEnd >= 0 && days[streakEnd].count === 0) streakEnd -= 1
  for (let index = streakEnd; index >= 0; index--) {
    if (days[index].count <= 0) break
    currentStreak += 1
  }

  let recent7 = 0
  let previous7 = 0
  for (let index = Math.max(0, days.length - 7); index < days.length; index++) {
    recent7 += days[index].count
  }
  for (let index = Math.max(0, days.length - 14); index < Math.max(0, days.length - 7); index++) {
    previous7 += days[index].count
  }

  let max7Count = 0
  let max7Start: string | null = null
  let max7End: string | null = null
  for (let end = 6; end < days.length; end++) {
    let count = 0
    for (let start = end - 6; start <= end; start++) count += days[start].count
    if (count > max7Count) {
      max7Count = count
      max7Start = days[end - 6].date
      max7End = days[end].date
    }
  }

  let last30 = 0
  for (let index = Math.max(0, days.length - 30); index < days.length; index++) {
    last30 += days[index].count
  }

  const activityRate = max7Count > 0 ? Math.round((recent7 / max7Count) * 100) : 0
  const averageDaily30 = last30 / 30
  const delta7 = recent7 - previous7

  const taskByProject = new Map<string, TodoTask[]>()
  for (const task of countableTasks) {
    const bucket = taskByProject.get(task.projectId)
    if (bucket) bucket.push(task)
    else taskByProject.set(task.projectId, [task])
  }

  const projectStats: TodoProjectStat[] = projects.map((project) => {
    const projectTasks = taskByProject.get(project.id) ?? []
    const projectDone = projectTasks.filter((task) => task.status === 'done').length
    const total = projectTasks.length
    const fallbackActivity = projectTasks.reduce<string | null>(
      (latest, task) => maxTimestamp(latest, task.createdAt, task.completedAt),
      null
    )
    return {
      id: project.id,
      title: project.title,
      archived: Boolean(project.archivedAt),
      total,
      done: projectDone,
      open: total - projectDone,
      completion: total === 0 ? 0 : Math.round((projectDone / total) * 100),
      lastActivityAt: project.lastActivityAt ?? fallbackActivity
    }
  })

  const latestProjects = projectStats
    .filter((project) => project.total > 0 && project.lastActivityAt)
    .sort((a, b) => {
      const aTime = a.lastActivityAt ? Date.parse(a.lastActivityAt) : 0
      const bTime = b.lastActivityAt ? Date.parse(b.lastActivityAt) : 0
      return bTime - aTime || b.total - a.total || a.title.localeCompare(b.title)
    })
    .slice(0, 10)

  const ranking = projectStats
    .filter((project) => !project.archived && project.total > 0)
    .sort(
      (a, b) =>
        b.completion - a.completion ||
        b.total - a.total ||
        a.title.localeCompare(b.title)
    )

  return {
    total: countableTasks.length,
    done,
    open,
    completion,
    dueToday,
    overdue,
    activeProjects: projects.filter((project) => !project.archivedAt).length,
    archivedProjects: projects.filter((project) => Boolean(project.archivedAt)).length,
    maxDay: { count: maxDayCount, date: maxDayDate },
    max7: { count: max7Count, startDate: max7Start, endDate: max7End },
    currentStreak,
    longestStreak,
    activeDays,
    recent7,
    previous7,
    delta7,
    activityRate,
    averageDaily30,
    latestProjects,
    ranking,
    heatmap,
    startDate: heatmap.startDate,
    endDate: localDateISO(
      new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())
    )
  }
}
