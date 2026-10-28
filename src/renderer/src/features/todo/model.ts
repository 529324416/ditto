export const TODO_DOCUMENT_KEY = 'todos'
export const TODO_SCHEMA_VERSION = 8
export const DEFAULT_TODO_PROJECT_ID = 'project-default'
export const TODO_ALL_COLLECTIONS = '*'
export const TODO_UNGROUPED_COLLECTION = ''

export type TodoNodeType = 'task' | 'group'
export type TodoStatus = 'open' | 'done'
export type TodoPriority = 'low' | 'normal' | 'high'
export type TodoStatusFilter = 'all' | TodoStatus
export type TodoPriorityFilter = 'all' | TodoPriority

export interface TodoFilterState {
  status: TodoStatusFilter
  priority: TodoPriorityFilter
  collection: string
  query: string
}

export interface TodoProject {
  id: string
  title: string
  description: string
  archivedAt: string | null
  lastActivityAt: string | null
  createdAt: string
  updatedAt: string
}

export interface TodoNodeBase {
  id: string
  projectId: string
  type: TodoNodeType
  title: string
  notes: string
  parentId: string | null
  collection: string | null
  createdAt: string
  updatedAt: string
}

export interface TodoTask extends TodoNodeBase {
  type: 'task'
  status: TodoStatus
  priority: TodoPriority
  dueStartDate: string | null
  dueDate: string | null
  createdDate: string
  completedDate: string | null
  completedAt: string | null
}

export interface TodoGroup extends TodoNodeBase {
  type: 'group'
}

export type TodoNode = TodoTask | TodoGroup

export interface TodoDocument {
  projects: TodoProject[]
  items: TodoNode[]
  filter: TodoFilterState
}

export interface NewProjectInput {
  title: string
  description?: string
}

export interface TodoProjectPatch {
  title?: string
  description?: string
}

export interface NewTodoInput {
  type?: TodoNodeType
  parentId?: string | null
  title: string
  notes?: string
  priority?: TodoPriority
  dueStartDate?: string | null
  dueDate?: string | null
  collection?: string | null
}

export interface TodoPatch {
  title?: string
  notes?: string
  priority?: TodoPriority
  dueStartDate?: string | null
  dueDate?: string | null
  collection?: string | null
}

export function isTodoTask(node: TodoNode): node is TodoTask {
  return node.type === 'task'
}

export function isTodoGroup(node: TodoNode): node is TodoGroup {
  return node.type === 'group'
}

export function isDefaultTodoProject(project: TodoProject): boolean {
  return project.id === DEFAULT_TODO_PROJECT_ID
}

export function createDefaultTodoProject(now = new Date().toISOString()): TodoProject {
  return {
    id: DEFAULT_TODO_PROJECT_ID,
    title: 'Default Project',
    description: 'Permanent project for this workspace.',
    archivedAt: null,
    lastActivityAt: null,
    createdAt: now,
    updatedAt: now
  }
}

export function defaultTodoFilterState(): TodoFilterState {
  return {
    status: 'all',
    priority: 'all',
    collection: TODO_ALL_COLLECTIONS,
    query: ''
  }
}

export function createEmptyTodoDocument(): TodoDocument {
  return {
    projects: [createDefaultTodoProject()],
    items: [],
    filter: defaultTodoFilterState()
  }
}

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  normal: 1,
  low: 2
}

export function isTodoPriority(value: unknown): value is TodoPriority {
  return value === 'low' || value === 'normal' || value === 'high'
}

export function isTodoStatus(value: unknown): value is TodoStatus {
  return value === 'open' || value === 'done'
}

export function localDateISO(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function localDateOffset(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDateISO(date)
}

export function isValidDueDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  // Round-trip through Date so impossible dates such as 2026-02-31 are rejected
  // instead of silently rolling into the next month.
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  )
}

export function normalizeCollection(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().slice(0, 80)
  return normalized.length > 0 ? normalized : null
}

export function isTodoOverdue(item: TodoTask): boolean {
  return item.status === 'open' && Boolean(item.dueDate && item.dueDate < localDateISO())
}

export function isTodoDueToday(item: TodoTask): boolean {
  return item.status === 'open' && item.dueDate === localDateISO()
}

export function formatTodoDue(value: string | null): string {
  if (!value) return 'NO DATE'
  if (value === localDateISO()) return 'TODAY'
  if (value === localDateOffset(1)) return 'TOMORROW'
  const [, month, day] = value.split('-')
  return `${month}.${day}`
}

export function todoNotesPreview(notes: string, maxLength = 160): string {
  const normalized = notes.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength).trimEnd()}…`
}

export function todoPriorityLabel(priority: TodoPriority): string {
  if (priority === 'high') return 'HIGH'
  if (priority === 'low') return 'LOW'
  return 'NORMAL'
}

export function todoPriorityRank(priority: TodoPriority): number {
  return PRIORITY_RANK[priority]
}

export function createTodoId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `todo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function sanitizeTodoProject(raw: unknown): TodoProject | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null

  const now = new Date().toISOString()
  const id =
    typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId()
  const archivedAt = validTimestamp(value.archivedAt)

  return {
    id,
    title: title.slice(0, 120),
    description: typeof value.description === 'string' ? value.description.slice(0, 2000) : '',
    archivedAt: id === DEFAULT_TODO_PROJECT_ID ? null : archivedAt,
    lastActivityAt: validTimestamp(value.lastActivityAt),
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }
}

export function sanitizeTodoFilter(raw: unknown): TodoFilterState {
  if (!raw || typeof raw !== 'object') return defaultTodoFilterState()
  const value = raw as Record<string, unknown>
  const status: TodoStatusFilter = value.status === 'open' || value.status === 'done' ? value.status : 'all'
  const priority: TodoPriorityFilter = isTodoPriority(value.priority) ? value.priority : 'all'
  const collection =
    typeof value.collection === 'string'
      ? value.collection.trim().slice(0, 80) || TODO_UNGROUPED_COLLECTION
      : TODO_ALL_COLLECTIONS
  const query = typeof value.query === 'string' ? value.query.slice(0, 200) : ''
  return { status, priority, collection, query }
}

export function sanitizeTodoDocument(input: unknown): TodoDocument {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const rawProjects = Array.isArray(source.projects) ? source.projects : []

  const projects: TodoProject[] = []
  const projectIds = new Set<string>()
  for (const raw of rawProjects) {
    const project = sanitizeTodoProject(raw)
    if (!project || projectIds.has(project.id)) continue
    projectIds.add(project.id)
    projects.push(project)
  }

  let defaultProject = projects.find(isDefaultTodoProject)
  if (!defaultProject) {
    defaultProject = createDefaultTodoProject()
    projects.unshift(defaultProject)
    projectIds.add(defaultProject.id)
  } else {
    // Keep the permanent project first in the rail.
    projects.splice(projects.indexOf(defaultProject), 1)
    projects.unshift(defaultProject)
  }

  const rawItems = Array.isArray(source.items) ? source.items : []
  const nodes: TodoNode[] = []
  const nodeIds = new Set<string>()
  for (const raw of rawItems) {
    const node = sanitizeTodoNode(raw)
    if (!node || nodeIds.has(node.id)) continue
    if (!projectIds.has(node.projectId)) node.projectId = DEFAULT_TODO_PROJECT_ID
    nodeIds.add(node.id)
    nodes.push(node)
  }

  const byId = new Map(nodes.map((node) => [node.id, node]))

  // Validate parents, then break cycles. Only groups can be parents, and a
  // node can only live inside a group from its own project.
  for (const node of nodes) {
    if (!node.parentId) continue
    const parent = byId.get(node.parentId)
    if (
      !parent ||
      parent.type !== 'group' ||
      parent.projectId !== node.projectId ||
      parent.id === node.id
    ) {
      node.parentId = null
      continue
    }
  }

  for (const node of nodes) {
    const seen = new Set<string>([node.id])
    let parentId = node.parentId
    while (parentId) {
      if (seen.has(parentId)) {
        node.parentId = null
        break
      }
      seen.add(parentId)
      parentId = byId.get(parentId)?.parentId ?? null
    }
  }

  // Collection is a root-only attribute. Nested nodes inherit their root group.
  for (const node of nodes) {
    if (node.parentId) node.collection = null
  }

  return { projects, items: nodes, filter: sanitizeTodoFilter(source.filter) }
}

export function sanitizeTodoNode(raw: unknown): TodoNode | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null

  const now = new Date().toISOString()
  const type: TodoNodeType = value.type === 'group' ? 'group' : 'task'
  const base = {
    id: typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId(),
    projectId:
      typeof value.projectId === 'string' && value.projectId.length > 0
        ? value.projectId.slice(0, 120)
        : DEFAULT_TODO_PROJECT_ID,
    title: title.slice(0, 200),
    notes: typeof value.notes === 'string' ? value.notes.slice(0, 4000) : '',
    parentId:
      typeof value.parentId === 'string' && value.parentId.length > 0
        ? value.parentId.slice(0, 120)
        : null,
    collection: normalizeCollection(value.collection),
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }

  if (type === 'group') {
    return { ...base, type: 'group' }
  }

  const status = isTodoStatus(value.status) ? value.status : 'open'
  const completedAt =
    status === 'done' ? (validTimestamp(value.completedAt) ?? base.updatedAt) : null
  const createdDate = isValidDueDate(value.createdDate)
    ? value.createdDate
    : localDateISO(new Date(base.createdAt))
  const completedDate =
    status === 'done'
      ? isValidDueDate(value.completedDate)
        ? value.completedDate
        : completedAt
          ? localDateISO(new Date(completedAt))
          : null
      : null

  return {
    ...base,
    type: 'task',
    status,
    priority: isTodoPriority(value.priority) ? value.priority : 'normal',
    dueStartDate: isValidDueDate(value.dueStartDate) ? value.dueStartDate : null,
    dueDate: isValidDueDate(value.dueDate) ? value.dueDate : null,
    createdDate,
    completedDate,
    completedAt
  }
}

function validTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return null
  return value
}
