import type { TodoPriority, TodoTask } from './model'

/**
 * Shift-click range over the currently visible Task rows. The result is
 * direction-independent: selecting B then shift-clicking A yields the same
 * contiguous block. When either endpoint is not in the list the simple
 * single-selection fallback wins.
 */
export function todoRangeSelection(
  taskIds: readonly string[],
  anchorId: string | null,
  targetId: string
): string[] {
  if (!anchorId) return [targetId]
  const anchorIndex = taskIds.indexOf(anchorId)
  const targetIndex = taskIds.indexOf(targetId)
  if (anchorIndex < 0 || targetIndex < 0) return [targetId]
  const start = Math.min(anchorIndex, targetIndex)
  const end = Math.max(anchorIndex, targetIndex)
  return taskIds.slice(start, end + 1)
}

/** Tags present on every selected Task, in the first Task's order. */
export function todoCommonTagIds(tasks: readonly TodoTask[]): string[] {
  if (tasks.length === 0) return []
  const [first, ...rest] = tasks
  return first.tagIds.filter((tagId) => rest.every((task) => task.tagIds.includes(tagId)))
}

/**
 * Turns a batch tag edit into an add/remove patch so tags that are not shared
 * by every selected Task are preserved.
 */
export function todoTagDelta(
  commonIds: readonly string[],
  nextIds: readonly string[]
): { added: string[]; removed: string[] } {
  return {
    added: nextIds.filter((id) => !commonIds.includes(id)),
    removed: commonIds.filter((id) => !nextIds.includes(id))
  }
}

export function todoCommonPriority(tasks: readonly TodoTask[]): TodoPriority | undefined {
  if (tasks.length === 0) return undefined
  const first = tasks[0].priority
  return tasks.every((task) => task.priority === first) ? first : undefined
}

/**
 * `undefined` means mixed dates; `''` means every selected Task has no due
 * date. Both must stay distinguishable in the batch editor.
 */
export function todoCommonDueDate(tasks: readonly TodoTask[]): string | undefined {
  if (tasks.length === 0) return undefined
  const first = tasks[0].dueDate ?? ''
  return tasks.every((task) => (task.dueDate ?? '') === first) ? first : undefined
}

/** Prerequisites shared by every selected Task, in the first Task's order. */
export function todoCommonDependencyIds(tasks: readonly TodoTask[]): string[] {
  if (tasks.length === 0) return []
  const [first, ...rest] = tasks
  return first.dependsOn.filter((id) => rest.every((task) => task.dependsOn.includes(id)))
}
