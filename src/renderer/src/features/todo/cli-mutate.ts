import type {
  DittoCliGroupRemoveParams,
  DittoCliGroupRemoveResult,
  DittoCliTaskCompleteParams,
  DittoCliTaskCompleteResult,
  DittoCliTaskRemoveParams,
  DittoCliTaskRemoveResult,
  DittoCliTaskSummary,
  DittoCliVersionUpdateParams,
  DittoCliVersionUpdateResult,
  DittoCliVersionRemoveParams,
  DittoCliVersionRemoveResult
} from '@shared/cli'
import { CliBridgeError } from './cli-error'
import { requireProject, taskSummariesFor, versionSummaryFor } from './cli-query'
import { todoIncompletePrerequisites } from './dependencies'
import { TODO_VERSION_DESCRIPTION_MAX, isTodoGroup, isTodoTask, type TodoTask } from './model'
import {
  deleteVersion,
  removeNode,
  toggleTask,
  updateVersion,
  useTodoStore
} from './store'

type TodoStore = ReturnType<typeof useTodoStore>

function requireWritableProject(store: TodoStore, projectId: string) {
  const project = requireProject(store, projectId)
  if (project.archivedAt) {
    throw new CliBridgeError(
      'PROJECT_ARCHIVED',
      `Project is archived and cannot be changed: ${project.title}`
    )
  }
  return project
}

function taskSummary(
  store: TodoStore,
  task: TodoTask
): DittoCliTaskSummary | null {
  return taskSummariesFor(store, task.projectId, [task]).tasks[0] ?? null
}

export function completeTaskForCli(
  input: DittoCliTaskCompleteParams
): DittoCliTaskCompleteResult {
  const store = useTodoStore()
  const node = store.nodeById.value.get(input.taskId)
  if (!node) {
    throw new CliBridgeError('NOT_FOUND', `Task not found: ${input.taskId}`)
  }
  if (!isTodoTask(node)) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `Not a Task: ${input.taskId} (this id belongs to a TaskGroup).`
    )
  }
  requireWritableProject(store, node.projectId)
  if (node.status === 'done') {
    return {
      taskId: node.id,
      task: taskSummary(store, node),
      changed: false,
      retired: false
    }
  }
  const blockers = todoIncompletePrerequisites(node, store.nodeById.value)
  if (blockers.length > 0) {
    throw new CliBridgeError(
      'DEPENDENCY_BLOCKED',
      `Cannot complete "${node.title}"; open prerequisites: ${blockers
        .map((blocker) => `${blocker.title} (${blocker.id})`)
        .join(', ')}.`,
      { blockers: blockers.map((blocker) => ({ id: blocker.id, title: blocker.title })) }
    )
  }
  if (!toggleTask(node.id)) {
    throw new CliBridgeError('TASK_UPDATE_FAILED', 'Could not complete the Task.')
  }
  const after = store.nodeById.value.get(node.id)
  if (!after) {
    return { taskId: node.id, task: null, changed: true, retired: true }
  }
  return {
    taskId: after.id,
    task: isTodoTask(after) ? taskSummary(store, after) : null,
    changed: true,
    retired: false
  }
}

export function removeTaskForCli(
  input: DittoCliTaskRemoveParams
): DittoCliTaskRemoveResult {
  const store = useTodoStore()
  const node = store.nodeById.value.get(input.taskId)
  if (!node) {
    throw new CliBridgeError('NOT_FOUND', `Task not found: ${input.taskId}`)
  }
  if (!isTodoTask(node)) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `Not a Task: ${input.taskId} (use group remove for TaskGroups).`
    )
  }
  requireWritableProject(store, node.projectId)
  const title = node.title
  if (!removeNode(node.id)) {
    throw new CliBridgeError('REMOVE_FAILED', 'Could not remove the Task.')
  }
  return { taskId: node.id, title, trashed: true }
}

export function removeGroupForCli(
  input: DittoCliGroupRemoveParams
): DittoCliGroupRemoveResult {
  const store = useTodoStore()
  const node = store.nodeById.value.get(input.groupId)
  if (!node) {
    throw new CliBridgeError('NOT_FOUND', `TaskGroup not found: ${input.groupId}`)
  }
  if (!isTodoGroup(node)) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `Not a TaskGroup: ${input.groupId} (use task remove for Tasks).`
    )
  }
  requireWritableProject(store, node.projectId)
  const title = node.title
  let taskCount = 0
  let groupCount = 0
  const seen = new Set<string>()
  const walk = (groupId: string): void => {
    if (seen.has(groupId)) return
    seen.add(groupId)
    const group = store.nodeById.value.get(groupId)
    if (group && isTodoGroup(group)) groupCount += 1
    for (const child of store.childrenByParent.value.get(groupId) ?? []) {
      if (isTodoGroup(child)) walk(child.id)
      else if (isTodoTask(child)) taskCount += 1
    }
  }
  walk(node.id)
  if (!removeNode(node.id)) {
    throw new CliBridgeError('REMOVE_FAILED', 'Could not remove the TaskGroup.')
  }
  return {
    groupId: node.id,
    title,
    taskCount,
    groupCount,
    trashed: true
  }
}

export function removeVersionForCli(
  input: DittoCliVersionRemoveParams
): DittoCliVersionRemoveResult {
  const store = useTodoStore()
  const version = store.versionById.value.get(input.versionId)
  if (!version) {
    throw new CliBridgeError('NOT_FOUND', `Version not found: ${input.versionId}`)
  }
  requireWritableProject(store, version.projectId)
  const title = version.title
  const clearedTaskCount = store.state.items.filter(
    (item) => isTodoTask(item) && item.versionId === version.id
  ).length
  if (!deleteVersion(version.id)) {
    throw new CliBridgeError('REMOVE_FAILED', 'Could not remove the Version.')
  }
  return {
    versionId: version.id,
    title,
    clearedTaskCount
  }
}

export function updateVersionForCli(
  input: DittoCliVersionUpdateParams
): DittoCliVersionUpdateResult {
  const store = useTodoStore()
  const version = store.versionById.value.get(input.versionId)
  if (!version) {
    throw new CliBridgeError('NOT_FOUND', `Version not found: ${input.versionId}`)
  }
  requireWritableProject(store, version.projectId)
  if (input.description.length > TODO_VERSION_DESCRIPTION_MAX) {
    throw new CliBridgeError(
      'INVALID_PARAMS',
      `Version description must be at most ${TODO_VERSION_DESCRIPTION_MAX} characters.`
    )
  }
  if (!updateVersion(version.id, { description: input.description })) {
    throw new CliBridgeError('VERSION_UPDATE_FAILED', 'Could not update the Version.')
  }
  return {
    version: versionSummaryFor(store, store.versionById.value.get(version.id) ?? version)
  }
}
