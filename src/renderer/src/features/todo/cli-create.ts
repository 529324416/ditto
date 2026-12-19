import type {
  DittoCliGroupCreateParams,
  DittoCliGroupCreateResult,
  DittoCliProjectCreateParams,
  DittoCliProjectCreateResult,
  DittoCliTaskBatchCreateParams,
  DittoCliTaskBatchCreateResult,
  DittoCliTaskCreateInput,
  DittoCliTaskCreateParams,
  DittoCliTaskCreateResult,
  DittoCliVersionCreateParams,
  DittoCliVersionCreateResult
} from '@shared/cli'
import { sanitizeExternalUrl } from '@shared/links'
import { CliBridgeError } from './cli-error'
import {
  listGroups,
  projectSummaryFor,
  requireProject,
  taskSummariesFor,
  versionSummaryFor
} from './cli-query'
import { todoDependencyBlocker } from './dependencies'
import {
  TODO_NODE_NOTES_MAX,
  TODO_NODE_TITLE_MAX,
  TODO_PROJECT_DESCRIPTION_MAX,
  TODO_PROJECT_TITLE_MAX,
  TODO_VERSION_DESCRIPTION_MAX,
  TODO_VERSION_TITLE_MAX,
  isTodoGroup,
  isTodoTask,
  isValidDueDate,
  type NewTodoInput,
  type TodoProject,
  type TodoTask
} from './model'
import {
  createNode,
  createProject,
  createVersion,
  updateVersion,
  useTodoStore,
  versionTitleTaken
} from './store'

type TodoStore = ReturnType<typeof useTodoStore>

function checkTitle(value: string, max: number, label: string): string {
  const trimmed = value.trim()
  if (!trimmed) {
    throw new CliBridgeError('INVALID_PARAMS', `${label} is required.`)
  }
  if (trimmed.length > max) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `${label} must be at most ${max} characters.`
    )
  }
  return trimmed
}

function checkText(
  value: string | undefined,
  max: number,
  label: string
): string | undefined {
  if (value === undefined) return undefined
  if (value.length > max) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `${label} must be at most ${max} characters.`
    )
  }
  return value
}

function requireWritableProject(store: TodoStore, projectId: unknown): TodoProject {
  const project = requireProject(store, projectId)
  if (project.archivedAt) {
    throw new CliBridgeError(
      'PROJECT_ARCHIVED',
      `Project is archived and cannot be changed: ${project.title}`
    )
  }
  return project
}

function requireGroupInProject(store: TodoStore, projectId: string, groupId: string) {
  const group = store.nodeById.value.get(groupId)
  if (!group || !isTodoGroup(group) || group.projectId !== projectId) {
    throw new CliBridgeError(
      'NOT_FOUND',
      `TaskGroup not found in this Project: ${groupId}`
    )
  }
  return group
}

function requireVersionInProject(store: TodoStore, projectId: string, versionId: string) {
  const version = store.versionById.value.get(versionId)
  if (!version || version.projectId !== projectId) {
    throw new CliBridgeError(
      'NOT_FOUND',
      `Version not found in this Project: ${versionId}`
    )
  }
  return version
}

function normalizedDate(
  value: string | null | undefined,
  label: string
): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (!isValidDueDate(value)) {
    throw new CliBridgeError('INVALID_PARAMS', `${label} must be a YYYY-MM-DD date or null.`)
  }
  return value
}

function normalizedLink(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const normalized = sanitizeExternalUrl(value)
  if (!normalized) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      'link must be an absolute http(s) URL or null.'
    )
  }
  return normalized
}

function validatedTagIds(
  store: TodoStore,
  project: TodoProject,
  tagIds: string[] | undefined
): string[] | undefined {
  if (tagIds === undefined) return undefined
  const unique = [...new Set(tagIds)]
  if (unique.length === 0) return []
  const known = new Set(
    store.tagTemplates.value.flatMap((template) => template.items.map((item) => item.id))
  )
  const unknown = unique.filter((tagId) => !known.has(tagId))
  if (unknown.length > 0) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `Unknown tag id(s): ${unknown.join(', ')}`
    )
  }
  if (project.tagSingle && unique.length > 1) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      'This Project allows at most one tag per Task.'
    )
  }
  return unique
}

function validatedDependencies(
  store: TodoStore,
  project: TodoProject,
  dependsOn: string[] | undefined
): string[] | undefined {
  if (dependsOn === undefined) return undefined
  const unique = [...new Set(dependsOn)]
  for (const dependencyId of unique) {
    const blocker = todoDependencyBlocker(
      dependencyId,
      null,
      project.id,
      store.nodeById.value
    )
    if (blocker) {
      throw new CliBridgeError(
        'INVALID_PARAMS',
        `Task ${dependencyId} is not a valid prerequisite (${blocker}).`
      )
    }
  }
  return unique
}

function prepareTaskInput(
  store: TodoStore,
  project: TodoProject,
  input: DittoCliTaskCreateInput
): NewTodoInput {
  const title = checkTitle(input.title, TODO_NODE_TITLE_MAX, 'Task title')
  const notes = checkText(input.notes, TODO_NODE_NOTES_MAX, 'Task notes')
  let parentId: string | null | undefined
  if (Object.prototype.hasOwnProperty.call(input, 'groupId')) {
    if (input.groupId === null || input.groupId === undefined) {
      parentId = null
    } else {
      parentId = requireGroupInProject(store, project.id, input.groupId).id
    }
  }
  let versionId: string | null | undefined
  if (Object.prototype.hasOwnProperty.call(input, 'versionId')) {
    if (input.versionId === null || input.versionId === undefined) {
      versionId = null
    } else {
      versionId = requireVersionInProject(store, project.id, input.versionId).id
    }
  }
  if (
    input.priority !== undefined &&
    input.priority !== 'low' &&
    input.priority !== 'normal' &&
    input.priority !== 'high'
  ) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      'priority must be one of low, normal, high.'
    )
  }
  const tagIds = validatedTagIds(store, project, input.tagIds)
  const dependsOn = validatedDependencies(store, project, input.dependsOn)
  const dueStartDate = normalizedDate(input.dueStartDate, 'dueStartDate')
  const dueDate = normalizedDate(input.dueDate, 'dueDate')
  const link = normalizedLink(input.link)
  return {
    type: 'task',
    projectId: project.id,
    title,
    ...(notes !== undefined ? { notes } : {}),
    ...(parentId !== undefined ? { parentId } : {}),
    ...(versionId !== undefined ? { versionId } : {}),
    ...(input.priority !== undefined ? { priority: input.priority } : {}),
    ...(tagIds !== undefined ? { tagIds } : {}),
    ...(dependsOn !== undefined ? { dependsOn } : {}),
    ...(dueStartDate !== undefined ? { dueStartDate } : {}),
    ...(dueDate !== undefined ? { dueDate } : {}),
    ...(link !== undefined ? { link } : {}),
    ...(input.isMilestone !== undefined ? { isMilestone: input.isMilestone } : {}),
    ...(input.markCalendar !== undefined ? { markCalendar: input.markCalendar } : {})
  }
}

export function createProjectForCli(
  input: DittoCliProjectCreateParams
): DittoCliProjectCreateResult {
  const store = useTodoStore()
  const title = checkTitle(input.title, TODO_PROJECT_TITLE_MAX, 'Project title')
  const description = checkText(
    input.description,
    TODO_PROJECT_DESCRIPTION_MAX,
    'Project description'
  )
  const project = createProject({
    title,
    ...(description !== undefined ? { description } : {})
  })
  if (!project) {
    throw new CliBridgeError('CREATE_FAILED', 'Could not create the Project.')
  }
  return { project: projectSummaryFor(store, project) }
}

export function createGroupForCli(
  input: DittoCliGroupCreateParams
): DittoCliGroupCreateResult {
  const store = useTodoStore()
  const project = requireWritableProject(store, input.projectId)
  const title = checkTitle(input.title, TODO_NODE_TITLE_MAX, 'TaskGroup title')
  const notes = checkText(input.notes, TODO_NODE_NOTES_MAX, 'TaskGroup notes')
  let parentId: string | null = null
  if (input.parentId !== undefined && input.parentId !== null) {
    parentId = requireGroupInProject(store, project.id, input.parentId).id
  }
  const node = createNode({
    type: 'group',
    projectId: project.id,
    title,
    parentId,
    ...(notes !== undefined ? { notes } : {})
  })
  if (!node || !isTodoGroup(node)) {
    throw new CliBridgeError('CREATE_FAILED', 'Could not create the TaskGroup.')
  }
  const group = listGroups({ projectId: project.id }).groups.find(
    (entry) => entry.id === node.id
  )
  if (!group) {
    throw new CliBridgeError('CREATE_FAILED', 'The TaskGroup was created but could not be read back.')
  }
  return { group }
}

export function createVersionForCli(
  input: DittoCliVersionCreateParams
): DittoCliVersionCreateResult {
  const store = useTodoStore()
  const project = requireWritableProject(store, input.projectId)
  const title = checkTitle(input.title, TODO_VERSION_TITLE_MAX, 'Version title')
  if (versionTitleTaken(project.id, title)) {
    throw new CliBridgeError(
      'CONFLICT',
      `Version title already exists in this Project: ${title}`
    )
  }
  const description = checkText(
    input.description,
    TODO_VERSION_DESCRIPTION_MAX,
    'Version description'
  )
  const dueDate = normalizedDate(input.dueDate, 'dueDate') ?? null
  const version = createVersion(project.id, title, dueDate)
  if (!version) {
    throw new CliBridgeError('CREATE_FAILED', 'Could not create the Version.')
  }
  if (description !== undefined && !updateVersion(version.id, { description })) {
    throw new CliBridgeError(
      'CREATE_FAILED',
      'The Version was created but its description could not be saved.'
    )
  }
  return {
    version: versionSummaryFor(store, store.versionById.value.get(version.id) ?? version)
  }
}

export function createTaskForCli(
  input: DittoCliTaskCreateParams
): DittoCliTaskCreateResult {
  const store = useTodoStore()
  const project = requireWritableProject(store, input.projectId)
  const node = createNode(prepareTaskInput(store, project, input))
  if (!node || !isTodoTask(node)) {
    throw new CliBridgeError('CREATE_FAILED', 'Could not create the Task.')
  }
  const task = taskSummariesFor(store, project.id, [node]).tasks[0]
  if (!task) {
    throw new CliBridgeError('CREATE_FAILED', 'The Task was created but could not be read back.')
  }
  return { task }
}

export function createTasksBatchForCli(
  input: DittoCliTaskBatchCreateParams
): DittoCliTaskBatchCreateResult {
  const store = useTodoStore()
  const project = requireWritableProject(store, input.projectId)
  if (!Array.isArray(input.tasks) || input.tasks.length === 0) {
    throw new CliBridgeError('INVALID_PARAMS', 'tasks must be a non-empty array.')
  }
  const prepared = input.tasks.map((entry, index) => {
    try {
      return prepareTaskInput(store, project, entry)
    } catch (error) {
      if (error instanceof CliBridgeError) {
        throw new CliBridgeError(
          error.code,
          `tasks[${index}]: ${error.message}`,
          error.details
        )
      }
      throw error
    }
  })
  const created: TodoTask[] = []
  for (const [index, entry] of prepared.entries()) {
    const node = createNode(entry)
    if (!node || !isTodoTask(node)) {
      throw new CliBridgeError(
        'CREATE_FAILED',
        `Could not create Task at index ${index}.`,
        { created: created.map((task) => task.id) }
      )
    }
    created.push(node)
  }
  return { tasks: taskSummariesFor(store, project.id, created).tasks }
}
