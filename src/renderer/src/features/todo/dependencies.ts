import type { TodoNode, TodoTask } from './model'

/** A Task can require at most this many prerequisites. */
export const TODO_DEPENDENCY_LIMIT = 50

export type TodoDependencyBlocker =
  | 'missing'
  | 'group'
  | 'self'
  | 'project'
  | 'descendant'
  | 'cycle'

function isTask(node: TodoNode | undefined): node is TodoTask {
  return Boolean(node && node.type === 'task')
}

function dependenciesOf(node: TodoNode | undefined): readonly string[] {
  return isTask(node) && Array.isArray(node.dependsOn) ? node.dependsOn : []
}

/** Shape-only parse used by `sanitizeTodoNode`; semantic checks happen later. */
export function sanitizeTodoDependencyIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const ids: string[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id.slice(0, 120))
    if (ids.length >= TODO_DEPENDENCY_LIMIT) break
  }
  return ids
}

function isDescendantOf(
  byId: ReadonlyMap<string, TodoNode>,
  candidateId: string,
  ancestorId: string
): boolean {
  const seen = new Set<string>()
  let cursor = byId.get(candidateId)?.parentId ?? null
  while (cursor) {
    if (cursor === ancestorId) return true
    if (seen.has(cursor)) return false
    seen.add(cursor)
    cursor = byId.get(cursor)?.parentId ?? null
  }
  return false
}

function dependencyReaches(
  byId: ReadonlyMap<string, TodoNode>,
  fromId: string,
  targetId: string
): boolean {
  const stack = [fromId]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const id = stack.pop()!
    if (id === targetId) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const dependencyId of dependenciesOf(byId.get(id))) stack.push(dependencyId)
  }
  return false
}

/**
 * Returns why `targetId` cannot be a prerequisite of `owner`, or `null` when the
 * edge is legal. For a Task that is being created, pass `owner: null`; the
 * caller only has to provide the destination project. A dependency graph stays
 * acyclic because a cycle always closes on the edge whose target can already
 * reach the owner through accepted edges.
 */
export function todoDependencyBlocker(
  targetId: string,
  owner: TodoNode | null,
  projectId: string,
  byId: ReadonlyMap<string, TodoNode>
): TodoDependencyBlocker | null {
  const target = byId.get(targetId)
  if (!target) return 'missing'
  if (!isTask(target)) return 'group'
  if (target.projectId !== projectId) return 'project'
  if (!owner) return null
  if (targetId === owner.id) return 'self'
  if (!isTask(owner)) return 'self'
  if (isDescendantOf(byId, targetId, owner.id)) return 'descendant'
  if (dependencyReaches(byId, targetId, owner.id)) return 'cycle'
  return null
}

/**
 * Filters a requested dependency list for one owner. Invalid, duplicate and
 * cyclic edges are dropped; the result is stable and bounded.
 */
export function sanitizeTodoDependencySelection(
  raw: unknown,
  owner: TodoNode | null,
  projectId: string,
  byId: ReadonlyMap<string, TodoNode>
): string[] {
  const targetIds = sanitizeTodoDependencyIds(raw)
  const accepted: string[] = []
  for (const targetId of targetIds) {
    if (todoDependencyBlocker(targetId, owner, projectId, byId) !== null) continue
    accepted.push(targetId)
  }
  return accepted
}

function reachesAccepted(
  accepted: ReadonlyMap<string, ReadonlySet<string>>,
  fromId: string,
  targetId: string
): boolean {
  const stack = [fromId]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const id = stack.pop()!
    if (id === targetId) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const dependencyId of accepted.get(id) ?? []) stack.push(dependencyId)
  }
  return false
}

/**
 * Validates every dependency edge in one document. Edges are accepted in node
 * order, so a malformed or hand-edited file can never produce a cycle, a
 * cross-project reference, a group target or a self-reference.
 */
export function sanitizeTodoDependencies(nodes: readonly TodoNode[]): void {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const accepted = new Map<string, Set<string>>()

  for (const node of nodes) {
    if (!isTask(node)) continue
    const next: string[] = []
    const seen = new Set<string>()
    for (const value of dependenciesOf(node)) {
      if (typeof value !== 'string') continue
      const targetId = value.trim()
      if (!targetId || seen.has(targetId)) continue
      const target = byId.get(targetId)
      if (!isTask(target) || target.projectId !== node.projectId) continue
      if (targetId === node.id) continue
      if (isDescendantOf(byId, targetId, node.id)) continue
      if (reachesAccepted(accepted, targetId, node.id)) continue
      seen.add(targetId)
      next.push(targetId.slice(0, 120))
      if (next.length >= TODO_DEPENDENCY_LIMIT) break
    }
    accepted.set(node.id, new Set(next))
    node.dependsOn = next
  }
}

/** Removes references to deleted nodes from every remaining Task. */
export function dropTodoDependencyReferences(
  nodes: readonly TodoNode[],
  removedIds: ReadonlySet<string>
): void {
  if (removedIds.size === 0) return
  for (const node of nodes) {
    if (!isTask(node)) continue
    const current = dependenciesOf(node)
    if (current.length === 0) continue
    const next = current.filter((id) => !removedIds.has(id))
    if (next.length !== current.length) node.dependsOn = next
  }
}

/**
 * Returns the direct prerequisites that are still open. Missing ids cannot
 * block completion because sanitize removes them before this point; the guard
 * keeps the helper safe for hand-edited input.
 */
export function todoIncompletePrerequisites(
  task: TodoTask,
  byId: ReadonlyMap<string, TodoNode>
): TodoTask[] {
  const result: TodoTask[] = []
  for (const dependencyId of dependenciesOf(task)) {
    const node = byId.get(dependencyId)
    if (node && isTask(node) && node.status !== 'done') result.push(node)
  }
  return result
}

/**
 * Completed tasks downstream of `taskId`, including completed nodes reached
 * through open intermediate tasks. Reopening a prerequisite must invalidate
 * every completed dependent so persisted data cannot violate "done means all
 * direct prerequisites are done".
 */
export function todoCompletedDependents(
  taskId: string,
  nodes: readonly TodoNode[]
): TodoTask[] {
  const dependents = new Map<string, TodoTask[]>()
  for (const node of nodes) {
    if (!isTask(node)) continue
    for (const dependencyId of node.dependsOn) {
      const bucket = dependents.get(dependencyId)
      if (bucket) bucket.push(node)
      else dependents.set(dependencyId, [node])
    }
  }

  const completed: TodoTask[] = []
  const queue = [taskId]
  const seen = new Set<string>()
  while (queue.length > 0) {
    const current = queue.shift()!
    if (seen.has(current)) continue
    seen.add(current)
    for (const dependent of dependents.get(current) ?? []) {
      if (seen.has(dependent.id)) continue
      queue.push(dependent.id)
      if (dependent.status === 'done') completed.push(dependent)
    }
  }
  return completed
}
