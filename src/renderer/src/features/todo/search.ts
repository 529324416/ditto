import {
  buildTodoGroupOptions,
  isTodoTask,
  type TodoNode,
  type TodoPriority,
  type TodoPriorityFilter,
  type TodoProject,
  type TodoStatus,
  type TodoTag,
  type TodoTagMatch,
  type TodoTagTemplate,
  type TodoTask
} from './model'
import { findTag } from './tag-templates'

/** `all` includes archived Projects; `open` only searches non-archived ones. */
export type TodoSearchScope = 'all' | 'open'
export type TodoSearchStatus = 'all' | TodoStatus

export interface TodoSearchFilters {
  scope: TodoSearchScope
  query: string
  status: TodoSearchStatus
  priority: TodoPriorityFilter
  aiPending: boolean | null
  tags: string[]
  tagMatch: TodoTagMatch
}

/** The global search always starts wide; completion is its own filter. */
export const DEFAULT_TODO_SEARCH_FILTERS: TodoSearchFilters = {
  scope: 'all',
  query: '',
  status: 'all',
  priority: 'all',
  aiPending: null,
  tags: [],
  tagMatch: 'any'
}

export interface TodoSearchItem {
  task: TodoTask
  project: TodoProject
  archived: boolean
  /** Flattened TaskGroup path (`A/A1`); empty when the task is at the root. */
  groupPath: string
  tags: TodoTag[]
}

const PRIORITY_RANK: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2 }
/** A missing due date sorts after every real date. */
const NO_DATE = '9999-12-31'

function matchesTags(task: TodoTask, filters: TodoSearchFilters): boolean {
  if (filters.tags.length === 0) return true
  if (filters.tagMatch === 'all') {
    return filters.tags.every((tagId) => task.tagIds.includes(tagId))
  }
  return filters.tags.some((tagId) => task.tagIds.includes(tagId))
}

function compareSearchItems(a: TodoSearchItem, b: TodoSearchItem): number {
  // Open work first; archived Projects last; then priority, due date and title.
  if (a.task.status !== b.task.status) return a.task.status === 'open' ? -1 : 1
  if (a.archived !== b.archived) return a.archived ? 1 : -1
  const priority = PRIORITY_RANK[a.task.priority] - PRIORITY_RANK[b.task.priority]
  if (priority !== 0) return priority
  const dueA = a.task.dueDate ?? NO_DATE
  const dueB = b.task.dueDate ?? NO_DATE
  if (dueA !== dueB) return dueA < dueB ? -1 : 1
  return a.task.title.localeCompare(b.task.title)
}

/**
 * Cross-Project Task search. Only Tasks are indexed; TaskGroups are structure
 * and never appear as results. Query matching is title-only (case-insensitive)
 * because the global filter is meant to find a Task, not to search notes.
 */
export function searchTodoTasks(
  nodes: readonly TodoNode[],
  projects: readonly TodoProject[],
  tagTemplates: readonly TodoTagTemplate[],
  filters: TodoSearchFilters
): TodoSearchItem[] {
  const query = filters.query.trim().toLowerCase()
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const groupPaths = new Map<string, Map<string, string>>()

  function groupPathFor(projectId: string): Map<string, string> {
    const cached = groupPaths.get(projectId)
    if (cached) return cached
    const paths = new Map(
      buildTodoGroupOptions(nodes, projectId).map((option) => [option.id, option.path])
    )
    groupPaths.set(projectId, paths)
    return paths
  }

  const results: TodoSearchItem[] = []

  for (const node of nodes) {
    if (!isTodoTask(node)) continue
    const project = projectById.get(node.projectId)
    if (!project) continue
    const archived = Boolean(project.archivedAt)
    if (filters.scope === 'open' && archived) continue
    if (filters.status !== 'all' && node.status !== filters.status) continue
    if (filters.priority !== 'all' && node.priority !== filters.priority) continue
    if (filters.aiPending !== null && node.aiPending !== filters.aiPending) continue
    if (query && !node.title.toLowerCase().includes(query)) continue
    if (!matchesTags(node, filters)) continue

    results.push({
      task: node,
      project,
      archived,
      groupPath: node.parentId ? (groupPathFor(node.projectId).get(node.parentId) ?? '') : '',
      tags: node.tagIds
        .map((tagId) => findTag(tagTemplates, tagId))
        .filter((tag): tag is TodoTag => Boolean(tag))
    })
  }

  return results.sort(compareSearchItems)
}
