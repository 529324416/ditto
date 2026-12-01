import { isTodoTask, type TodoNode, type TodoTask } from './model'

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
