import type { TodoTask } from './model'

export const FLOW_TIMELINE_GROUP_LIMIT = 4

export interface FlowTimelineEntry {
  task: TodoTask
  completed: boolean
  momentLabel: string
  groups: string[]
  hasMoreGroups: boolean
  sortKey: string
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function completedMoment(task: TodoTask): { label: string; sortKey: string } {
  const raw = task.completedAt ?? ''
  const date = task.completedDate ?? raw.slice(0, 10)
  if (!raw) return { label: date || 'COMPLETED', sortKey: date || '' }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    return { label: date || 'COMPLETED', sortKey: date || '' }
  }
  const clock = `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
  return {
    label: `${date || raw.slice(0, 10)} ${clock}`,
    sortKey: raw
  }
}

/**
 * Builds the milestone timeline for one Project. "Related groups" are the
 * milestone's own group plus the groups of directly connected Tasks
 * (prerequisites and dependents). Group titles are unique and capped so the
 * card stays compact.
 */
export function buildTodoFlowTimeline(
  tasks: readonly TodoTask[],
  groupPathByTaskId: ReadonlyMap<string, string>
): FlowTimelineEntry[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const dependents = new Map<string, string[]>()
  for (const task of tasks) {
    for (const dependencyId of task.dependsOn) {
      const list = dependents.get(dependencyId)
      if (list) list.push(task.id)
      else dependents.set(dependencyId, [task.id])
    }
  }

  const entries: FlowTimelineEntry[] = []
  for (const task of tasks) {
    if (!task.isMilestone) continue
    const relatedIds = new Set<string>([
      task.id,
      ...task.dependsOn,
      ...(dependents.get(task.id) ?? [])
    ])
    const titles: string[] = []
    const seen = new Set<string>()
    for (const id of relatedIds) {
      if (!byId.has(id)) continue
      const path = groupPathByTaskId.get(id)?.trim()
      if (!path || seen.has(path)) continue
      seen.add(path)
      titles.push(path)
    }
    const completed = task.status === 'done'
    const moment = completedMoment(task)
    entries.push({
      task,
      completed,
      momentLabel: completed
        ? `COMPLETED ${moment.label}`
        : task.dueDate
          ? `OPEN / DUE ${task.dueDate}`
          : 'OPEN / NOT SCHEDULED',
      groups: titles.slice(0, FLOW_TIMELINE_GROUP_LIMIT),
      hasMoreGroups: titles.length > FLOW_TIMELINE_GROUP_LIMIT,
      sortKey: completed
        ? moment.sortKey || task.completedDate || ''
        : (task.dueDate ?? task.createdDate ?? '')
    })
  }

  return entries.sort((a, b) => {
    const left = a.sortKey || '9999-12-31'
    const right = b.sortKey || '9999-12-31'
    if (left !== right) return left.localeCompare(right)
    return a.task.title.localeCompare(b.task.title)
  })
}
