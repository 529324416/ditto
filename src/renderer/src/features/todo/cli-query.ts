import type {
  DittoCliEntityRef,
  DittoCliGroupListParams,
  DittoCliGroupListResult,
  DittoCliGroupTasksParams,
  DittoCliProjectListParams,
  DittoCliProjectListResult,
  DittoCliProjectStateFilter,
  DittoCliProjectSummary,
  DittoCliTaskFilters,
  DittoCliTaskGroupSummary,
  DittoCliTaskListResult,
  DittoCliTaskSummary,
  DittoCliVersionListParams,
  DittoCliVersionListResult,
  DittoCliVersionState,
  DittoCliVersionSummary,
  DittoCliVersionTasksParams
} from '@shared/cli'
import { CliBridgeError } from './cli-error'
import { todoIncompletePrerequisites } from './dependencies'
import {
  buildTodoGroupOptions,
  isTodoGroup,
  isTodoTask,
  todoProjectState,
  type TodoNode,
  type TodoProject,
  type TodoTask,
  type TodoVersion
} from './model'
import { todoVersionCompleteDate, todoVersionTasks } from './version'
import { useTodoStore } from './store'

type TodoStore = ReturnType<typeof useTodoStore>

interface TaskSummaryContext {
  byId: ReadonlyMap<string, TodoNode>
  groupPaths: ReadonlyMap<string, { path: string }>
  versions: ReadonlyMap<string, { title: string }>
  tags: ReadonlyMap<string, DittoCliEntityRef>
}

export function requireProject(store: TodoStore, projectId: unknown): TodoProject {
  if (typeof projectId !== 'string' || !projectId) {
    throw new CliBridgeError('INVALID_PARAMS', 'projectId is required.')
  }
  const project = store.projectById.value.get(projectId)
  if (!project) {
    throw new CliBridgeError('NOT_FOUND', `Project not found: ${projectId}`)
  }
  return project
}

function lowerQuery(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function matchesQuery(query: string, ...values: string[]): boolean {
  if (!query) return true
  return values.some((value) => value.toLowerCase().includes(query))
}

export function projectSummaryFor(
  store: TodoStore,
  project: TodoProject
): DittoCliProjectSummary {
  const projectTasks = store.state.items.filter(
    (item): item is TodoTask => isTodoTask(item) && item.projectId === project.id
  )
  const done = projectTasks.filter((task) => task.status === 'done').length
  const template = project.tagTemplateId
    ? store.tagTemplateById.value.get(project.tagTemplateId)
    : undefined
  return {
    id: project.id,
    title: project.title,
    description: project.description,
    state: todoProjectState(project),
    archivedAt: project.archivedAt,
    lastActivityAt: project.lastActivityAt,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    tagTemplateId: project.tagTemplateId,
    tagSingle: project.tagSingle,
    tags: (template?.items ?? []).map((item) => ({ id: item.id, title: item.title })),
    taskCount: projectTasks.length,
    openTaskCount: projectTasks.length - done,
    doneTaskCount: done,
    groupCount: store.state.items.filter(
      (item) => item.projectId === project.id && isTodoGroup(item)
    ).length,
    versionCount: store.state.versions.filter(
      (version) => version.projectId === project.id
    ).length
  }
}

export function listProjects(params: DittoCliProjectListParams): DittoCliProjectListResult {
  const store = useTodoStore()
  const query = lowerQuery(params.query)
  const stateFilter: DittoCliProjectStateFilter = params.state ?? 'all'
  const projects = store.state.projects
    .filter((project) => {
      if (stateFilter !== 'all' && todoProjectState(project) !== stateFilter) return false
      return matchesQuery(query, project.title, project.description)
    })
    .map((project) => projectSummaryFor(store, project))
  return { projects }
}

function versionState(tasks: readonly TodoTask[]): DittoCliVersionState {
  if (tasks.length === 0) return 'empty'
  return tasks.every((task) => task.status === 'done') ? 'complete' : 'in_progress'
}

export function versionSummaryFor(
  store: TodoStore,
  version: TodoVersion
): DittoCliVersionSummary {
  const tasks = todoVersionTasks(version.id, store.state.items)
  const done = tasks.filter((task) => task.status === 'done').length
  return {
    id: version.id,
    projectId: version.projectId,
    title: version.title,
    description: version.description,
    dueDate: version.dueDate,
    state: versionState(tasks),
    taskCount: tasks.length,
    doneTaskCount: done,
    openTaskCount: tasks.length - done,
    completeDate: todoVersionCompleteDate(version.id, store.state.items),
    createdAt: version.createdAt,
    updatedAt: version.updatedAt
  }
}

export function listVersions(params: DittoCliVersionListParams): DittoCliVersionListResult {
  const store = useTodoStore()
  const project = requireProject(store, params.projectId)
  const query = lowerQuery(params.query)
  const stateFilter = params.state ?? 'all'
  const versions: DittoCliVersionSummary[] = []
  for (const version of store.state.versions) {
    if (version.projectId !== project.id) continue
    if (!matchesQuery(query, version.title, version.description)) continue
    const summary = versionSummaryFor(store, version)
    if (stateFilter !== 'all' && summary.state !== stateFilter) continue
    if (params.dueFrom && (!version.dueDate || version.dueDate < params.dueFrom)) continue
    if (params.dueTo && (!version.dueDate || version.dueDate > params.dueTo)) continue
    versions.push(summary)
  }
  return { versions }
}

export function listGroups(params: DittoCliGroupListParams): DittoCliGroupListResult {
  const store = useTodoStore()
  const project = requireProject(store, params.projectId)
  const query = lowerQuery(params.query)
  const byId = store.nodeById.value
  const stats = store.groupStats.value
  const options = buildTodoGroupOptions(store.state.items, project.id)
  const hasParent = Object.prototype.hasOwnProperty.call(params, 'parentId')
  const parentFilter = hasParent ? (params.parentId ?? null) : null
  if (hasParent && parentFilter !== null) {
    const parent = byId.get(parentFilter)
    if (!parent || !isTodoGroup(parent) || parent.projectId !== project.id) {
      throw new CliBridgeError(
        'NOT_FOUND',
        `TaskGroup not found in this Project: ${parentFilter}`
      )
    }
  }
  const groups: DittoCliTaskGroupSummary[] = []
  for (const option of options) {
    const node = byId.get(option.id)
    if (!node || !isTodoGroup(node) || node.projectId !== project.id) continue
    if (hasParent && (node.parentId ?? null) !== parentFilter) continue
    if (!matchesQuery(query, node.title, node.notes)) continue
    const groupStats = stats.get(node.id) ?? { total: 0, done: 0, complete: true }
    if (typeof params.complete === 'boolean' && groupStats.complete !== params.complete) {
      continue
    }
    groups.push({
      id: node.id,
      projectId: node.projectId,
      title: node.title,
      notes: node.notes,
      parentId: node.parentId,
      path: option.path,
      depth: option.depth,
      taskCount: groupStats.total,
      doneTaskCount: groupStats.done,
      openTaskCount: groupStats.total - groupStats.done,
      complete: groupStats.complete,
      createdAt: node.createdAt,
      updatedAt: node.updatedAt
    })
  }
  return { groups }
}

function taskSummaryContext(store: TodoStore, projectId: string): TaskSummaryContext {
  const groupOptions = buildTodoGroupOptions(store.state.items, projectId)
  const groupPaths = new Map(groupOptions.map((option) => [option.id, { path: option.path }]))
  const versions = new Map(
    store.state.versions
      .filter((version) => version.projectId === projectId)
      .map((version) => [version.id, { title: version.title }])
  )
  const tags = new Map<string, DittoCliEntityRef>()
  for (const template of store.tagTemplates.value) {
    for (const item of template.items) {
      tags.set(item.id, { id: item.id, title: item.title })
    }
  }
  return {
    byId: store.nodeById.value,
    groupPaths,
    versions,
    tags
  }
}

function taskSummary(
  task: TodoTask,
  context: TaskSummaryContext
): DittoCliTaskSummary {
  const group = task.parentId ? context.groupPaths.get(task.parentId) : undefined
  const version = task.versionId ? context.versions.get(task.versionId) : undefined
  const tags: DittoCliEntityRef[] = []
  for (const tagId of task.tagIds) {
    const tag = context.tags.get(tagId)
    if (tag) tags.push({ ...tag })
  }
  return {
    id: task.id,
    projectId: task.projectId,
    title: task.title,
    notes: task.notes,
    groupId: task.parentId,
    groupPath: group?.path ?? null,
    versionId: task.versionId,
    versionTitle: version?.title ?? null,
    status: task.status,
    inProgress: task.status === 'open' && task.softDone,
    priority: task.priority,
    tagIds: [...task.tagIds],
    tags,
    link: task.link,
    dueStartDate: task.dueStartDate,
    dueDate: task.dueDate,
    createdDate: task.createdDate,
    completedDate: task.completedDate,
    completedAt: task.completedAt,
    isMilestone: task.isMilestone,
    markCalendar: task.markCalendar,
    aiPending: task.aiPending,
    dateChangeCount: task.dateChangeCount,
    dependsOn: [...task.dependsOn],
    blockedBy: todoIncompletePrerequisites(task, context.byId).map((item) => ({
      id: item.id,
      title: item.title
    })),
    loopTemplateId: task.loopTemplateId,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  }
}

function applyTaskFilters(
  tasks: readonly TodoTask[],
  filters: DittoCliTaskFilters
): TodoTask[] {
  const status = filters.status ?? 'all'
  const priority = filters.priority ?? 'all'
  const tagIds = new Set(filters.tagIds ?? [])
  const tagMatch = filters.tagMatch ?? 'any'
  const query = lowerQuery(filters.query)
  const dueFrom = filters.dueFrom
  const dueTo = filters.dueTo
  return tasks.filter((task) => {
    if (status !== 'all' && task.status !== status) return false
    if (typeof filters.inProgress === 'boolean' && task.softDone !== filters.inProgress) {
      return false
    }
    if (priority !== 'all' && task.priority !== priority) return false
    if (tagIds.size > 0) {
      const any = task.tagIds.some((tagId) => tagIds.has(tagId))
      const all = [...tagIds].every((tagId) => task.tagIds.includes(tagId))
      if (tagMatch === 'all' ? !all : !any) return false
    }
    if (!matchesQuery(query, task.title, task.notes)) return false
    if (dueFrom && (!task.dueDate || task.dueDate < dueFrom)) return false
    if (dueTo && (!task.dueDate || task.dueDate > dueTo)) return false
    if (typeof filters.milestone === 'boolean' && task.isMilestone !== filters.milestone) {
      return false
    }
    if (
      typeof filters.markCalendar === 'boolean' &&
      task.markCalendar !== filters.markCalendar
    ) {
      return false
    }
    if (typeof filters.aiPending === 'boolean' && task.aiPending !== filters.aiPending) {
      return false
    }
    return true
  })
}

export function taskSummariesFor(
  store: TodoStore,
  projectId: string,
  tasks: readonly TodoTask[]
): DittoCliTaskListResult {
  const context = taskSummaryContext(store, projectId)
  return { tasks: tasks.map((task) => taskSummary(task, context)) }
}

function requireGroup(
  store: TodoStore,
  projectId: string,
  groupId: unknown
): void {
  if (typeof groupId !== 'string' || !groupId) {
    throw new CliBridgeError('INVALID_PARAMS', 'groupId must be a string.')
  }
  const group = store.nodeById.value.get(groupId)
  if (!group || !isTodoGroup(group) || group.projectId !== projectId) {
    throw new CliBridgeError('NOT_FOUND', `TaskGroup not found in this Project: ${groupId}`)
  }
}

export function listGroupTasks(params: DittoCliGroupTasksParams): DittoCliTaskListResult {
  const store = useTodoStore()
  const project = requireProject(store, params.projectId)
  let tasks: TodoTask[] = []
  if (params.groupId === null) {
    tasks = store.state.items.filter(
      (item): item is TodoTask =>
        isTodoTask(item) && item.projectId === project.id && item.parentId === null
    )
  } else {
    requireGroup(store, project.id, params.groupId)
    const seen = new Set<string>()
    const collect = (groupId: string): void => {
      if (seen.has(groupId)) return
      seen.add(groupId)
      for (const node of store.childrenByParent.value.get(groupId) ?? []) {
        if (node.projectId !== project.id) continue
        if (isTodoGroup(node)) collect(node.id)
        else if (isTodoTask(node)) tasks.push(node)
      }
    }
    collect(params.groupId)
  }
  if (params.versionId) {
    const version = store.versionById.value.get(params.versionId)
    if (!version || version.projectId !== project.id) {
      throw new CliBridgeError(
        'NOT_FOUND',
        `Version not found in this Project: ${params.versionId}`
      )
    }
    tasks = tasks.filter((task) => task.versionId === params.versionId)
  }
  return taskSummariesFor(store, project.id, applyTaskFilters(tasks, params))
}

export function listVersionTasks(params: DittoCliVersionTasksParams): DittoCliTaskListResult {
  const store = useTodoStore()
  const project = requireProject(store, params.projectId)
  const version = store.versionById.value.get(params.versionId)
  if (!version || version.projectId !== project.id) {
    throw new CliBridgeError(
      'NOT_FOUND',
      `Version not found in this Project: ${params.versionId}`
    )
  }
  let tasks = todoVersionTasks(version.id, store.state.items)
  if (Object.prototype.hasOwnProperty.call(params, 'groupId')) {
    const groupId = params.groupId ?? null
    if (groupId !== null) requireGroup(store, project.id, groupId)
    tasks = tasks.filter((task) => (task.parentId ?? null) === groupId)
  }
  return taskSummariesFor(store, project.id, applyTaskFilters(tasks, params))
}
