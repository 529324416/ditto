import {
  buildTodoGroupOptions,
  isTodoTask,
  type TodoNode,
  type TodoTask
} from './model'

/** Tasks that belong to one version, in document order. */
export function todoVersionTasks(
  versionId: string,
  nodes: readonly TodoNode[]
): TodoTask[] {
  return nodes.filter(
    (node): node is TodoTask => isTodoTask(node) && node.versionId === versionId
  )
}

/**
 * A version is complete only when every Task that carries it is done. The
 * completion date is the latest `completedDate` in the version, so the version
 * "finishes" with its last finished Task. An empty version is never complete.
 */
export function todoVersionCompleteDate(
  versionId: string,
  nodes: readonly TodoNode[]
): string | null {
  let count = 0
  let allDone = true
  let latest: string | null = null
  for (const node of nodes) {
    if (!isTodoTask(node) || node.versionId !== versionId) continue
    count += 1
    if (node.status !== 'done') {
      allDone = false
      continue
    }
    if (node.completedDate && (!latest || node.completedDate > latest)) {
      latest = node.completedDate
    }
  }
  return count > 0 && allDone ? latest : null
}

export interface TodoVersionTaskSection {
  /** TaskGroup id, or `null` for the ROOT bucket of ungrouped Tasks. */
  groupId: string | null
  /** Group title; empty for the single flat section of a group-less Project. */
  title: string
  /** Flattened group path ("A/A1"); empty for the flat section. */
  path: string
  depth: number
  tasks: TodoTask[]
}

/**
 * Splits a version's Tasks by their owning TaskGroup so the roadmap block and the
 * detail drawer can show the same grouping. Sections follow the Project's group
 * tree order, then the ROOT bucket for Tasks whose parent is not a group of this
 * Project. A Project without groups yields one unnamed section, which keeps the
 * flat list unchanged for group-less Projects.
 *
 * Tasks keep the order they were given in, so callers decide the sort.
 */
export function todoVersionTaskSections(
  tasks: readonly TodoTask[],
  nodes: readonly TodoNode[],
  projectId: string
): TodoVersionTaskSection[] {
  const groups = buildTodoGroupOptions(nodes, projectId)
  if (!groups.length) {
    return [{ groupId: null, title: '', path: '', depth: 0, tasks: tasks.slice() }]
  }

  const byGroup = new Map<string, TodoTask[]>()
  const root: TodoTask[] = []
  const groupIds = new Set(groups.map((group) => group.id))
  for (const task of tasks) {
    const parentId = task.parentId
    if (parentId && groupIds.has(parentId)) {
      const bucket = byGroup.get(parentId)
      if (bucket) bucket.push(task)
      else byGroup.set(parentId, [task])
    } else {
      root.push(task)
    }
  }

  const sections: TodoVersionTaskSection[] = groups.map((group) => ({
    groupId: group.id,
    title: group.title,
    path: group.path,
    depth: group.depth,
    tasks: byGroup.get(group.id) ?? []
  }))
  sections.push({ groupId: null, title: 'ROOT', path: 'ROOT', depth: 0, tasks: root })
  return sections
}
