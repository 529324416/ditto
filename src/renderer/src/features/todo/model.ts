import {
  BUILTIN_TAG_TEMPLATE_ID,
  BUILTIN_TAG_TEMPLATES,
  createTagItemId,
  createTagTemplateId,
  defaultTagColor,
  isBuiltinTagTemplateId,
  isTagColor
} from './tag-templates'

export const TODO_DOCUMENT_KEY = 'todos'
export const TODO_SCHEMA_VERSION = 13

/**
 * Legacy project id created automatically by schemas 3–9. Schema 10 no longer
 * creates a default project; the v9 → v10 migration retires this id.
 */
export const LEGACY_TODO_PROJECT_ID = 'project-default'

export type TodoNodeType = 'task' | 'group'
export type TodoStatus = 'open' | 'done'
export type TodoPriority = 'low' | 'normal' | 'high'
export type TodoStatusFilter = 'all' | TodoStatus
export type TodoPriorityFilter = 'all' | TodoPriority

export interface TodoFilterState {
  status: TodoStatusFilter
  priority: TodoPriorityFilter
  query: string
}

export interface TodoProject {
  id: string
  title: string
  description: string
  tagTemplateId: string | null
  /** Final rule for the project; the template only provides a reference default. */
  tagSingle: boolean
  archivedAt: string | null
  lastActivityAt: string | null
  createdAt: string
  updatedAt: string
}

export interface TodoTag {
  id: string
  title: string
  iconId: string | null
  color: string
}

export interface TodoTagTemplate {
  id: string
  name: string
  builtin: boolean
  /** Reference default for new projects; a project's own tagSingle wins. */
  singleTag: boolean
  items: TodoTag[]
}

export interface TodoNodeBase {
  id: string
  projectId: string
  type: TodoNodeType
  title: string
  notes: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface TodoTask extends TodoNodeBase {
  type: 'task'
  status: TodoStatus
  priority: TodoPriority
  tagIds: string[]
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
  /** Custom templates only; built-in templates live in `tag-templates.ts`. */
  tagTemplates: TodoTagTemplate[]
  /** Template preselected when a new project is created. */
  lastTagTemplateId: string
}

export interface NewProjectInput {
  title: string
  description?: string
  tagTemplateId?: string | null
  tagSingle?: boolean
}

export interface TodoProjectPatch {
  title?: string
  description?: string
  tagTemplateId?: string | null
  tagSingle?: boolean
}

export interface NewTodoInput {
  type?: TodoNodeType
  parentId?: string | null
  title: string
  notes?: string
  priority?: TodoPriority
  tagIds?: string[]
  dueStartDate?: string | null
  dueDate?: string | null
}

export interface TodoPatch {
  title?: string
  notes?: string
  priority?: TodoPriority
  tagIds?: string[]
  dueStartDate?: string | null
  dueDate?: string | null
}

export function isTodoTask(node: TodoNode): node is TodoTask {
  return node.type === 'task'
}

export function isTodoGroup(node: TodoNode): node is TodoGroup {
  return node.type === 'group'
}

/**
 * Legacy project used by the v3 → v4 and v5 → v6 migration steps. New documents
 * never contain it; v9 → v10 retires it (see migration.ts).
 */
export function createLegacyDefaultProject(now = new Date().toISOString()): TodoProject {
  return {
    id: LEGACY_TODO_PROJECT_ID,
    title: 'Default Project',
    description: 'Permanent project for this workspace.',
    tagTemplateId: BUILTIN_TAG_TEMPLATE_ID,
    tagSingle: false,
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
    query: ''
  }
}

export function createEmptyTodoDocument(): TodoDocument {
  return {
    projects: [],
    items: [],
    filter: defaultTodoFilterState(),
    tagTemplates: [],
    lastTagTemplateId: BUILTIN_TAG_TEMPLATE_ID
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

export function sanitizeTodoProject(
  raw: unknown,
  templateIds?: ReadonlySet<string>
): TodoProject | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null

  const now = new Date().toISOString()
  const id =
    typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId()
  const archivedAt = validTimestamp(value.archivedAt)
  const tagTemplateId =
    typeof value.tagTemplateId === 'string' && value.tagTemplateId.length > 0
      ? templateIds
        ? templateIds.has(value.tagTemplateId)
          ? value.tagTemplateId
          : null
        : value.tagTemplateId.slice(0, 120)
      : null

  return {
    id,
    title: title.slice(0, 120),
    description: typeof value.description === 'string' ? value.description.slice(0, 2000) : '',
    tagTemplateId,
    tagSingle: value.tagSingle === true,
    archivedAt,
    lastActivityAt: validTimestamp(value.lastActivityAt),
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }
}

export function sanitizeTodoTag(raw: unknown, index = 0): TodoTag | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null
  const iconId =
    typeof value.iconId === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/i.test(value.iconId.trim())
      ? value.iconId.trim()
      : null
  return {
    id:
      typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTagItemId(),
    title: title.slice(0, 60),
    iconId,
    color: isTagColor(value.color) ? value.color.toLowerCase() : defaultTagColor(index)
  }
}

export function sanitizeTodoTagTemplate(raw: unknown): TodoTagTemplate | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  if (!name) return null
  const id =
    typeof value.id === 'string' && value.id.length > 0
      ? value.id.slice(0, 120)
      : createTagTemplateId()
  if (isBuiltinTagTemplateId(id)) return null

  const items: TodoTag[] = []
  const seen = new Set<string>()
  const rawItems = Array.isArray(value.items) ? value.items : []
  for (const [index, rawItem] of rawItems.entries()) {
    const item = sanitizeTodoTag(rawItem, index)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }

  return {
    id,
    name: name.slice(0, 80),
    builtin: false,
    singleTag: value.singleTag === true,
    items
  }
}

export function sanitizeTodoTagTemplates(raw: unknown): TodoTagTemplate[] {
  const list = Array.isArray(raw) ? raw : []
  const result: TodoTagTemplate[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    const template = sanitizeTodoTagTemplate(entry)
    if (!template || seen.has(template.id)) continue
    seen.add(template.id)
    result.push(template)
  }
  return result
}

export function sanitizeTodoFilter(raw: unknown): TodoFilterState {
  if (!raw || typeof raw !== 'object') return defaultTodoFilterState()
  const value = raw as Record<string, unknown>
  const status: TodoStatusFilter = value.status === 'open' || value.status === 'done' ? value.status : 'all'
  const priority: TodoPriorityFilter = isTodoPriority(value.priority) ? value.priority : 'all'
  const query = typeof value.query === 'string' ? value.query.slice(0, 200) : ''
  return { status, priority, query }
}

export function sanitizeTodoDocument(input: unknown): TodoDocument {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const rawProjects = Array.isArray(source.projects) ? source.projects : []
  const tagTemplates = sanitizeTodoTagTemplates(source.tagTemplates)
  const templateIds = new Set<string>([
    ...BUILTIN_TAG_TEMPLATES.map((template) => template.id),
    ...tagTemplates.map((template) => template.id)
  ])
  const knownTagIds = new Set<string>()
  for (const template of [...BUILTIN_TAG_TEMPLATES, ...tagTemplates]) {
    for (const tag of template.items) knownTagIds.add(tag.id)
  }

  // Projects are user-owned: no implicit default, and the stored order is kept.
  const projects: TodoProject[] = []
  const projectIds = new Set<string>()
  for (const raw of rawProjects) {
    const project = sanitizeTodoProject(raw, templateIds)
    if (!project || projectIds.has(project.id)) continue
    projectIds.add(project.id)
    projects.push(project)
  }

  const rawItems = Array.isArray(source.items) ? source.items : []
  const nodes: TodoNode[] = []
  const nodeIds = new Set<string>()
  for (const raw of rawItems) {
    const node = sanitizeTodoNode(raw, knownTagIds)
    if (!node || nodeIds.has(node.id)) continue
    // A node belongs to exactly one project; without its project it is dropped.
    if (!projectIds.has(node.projectId)) continue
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

  // Stale `collection` fields from schema 8 documents are simply dropped here;
  // the type no longer has the field, so they never reach the app state.
  const lastTagTemplateId =
    typeof source.lastTagTemplateId === 'string' && templateIds.has(source.lastTagTemplateId)
      ? source.lastTagTemplateId
      : BUILTIN_TAG_TEMPLATE_ID

  return {
    projects,
    items: nodes,
    filter: sanitizeTodoFilter(source.filter),
    tagTemplates,
    lastTagTemplateId
  }
}

export function sanitizeTagIds(raw: unknown, valid?: ReadonlySet<string>): string[] {
  if (!Array.isArray(raw)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || seen.has(id)) continue
    if (valid && !valid.has(id)) continue
    seen.add(id)
    result.push(id.slice(0, 120))
    if (result.length >= 12) break
  }
  return result
}

export function sanitizeTodoNode(raw: unknown, validTagIds?: ReadonlySet<string>): TodoNode | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null

  const now = new Date().toISOString()
  const type: TodoNodeType = value.type === 'group' ? 'group' : 'task'
  // Nodes always belong to a project; without one the node is unusable.
  const projectId =
    typeof value.projectId === 'string' && value.projectId.length > 0
      ? value.projectId.slice(0, 120)
      : ''
  if (!projectId) return null
  const base = {
    id: typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId(),
    projectId,
    title: title.slice(0, 200),
    notes: typeof value.notes === 'string' ? value.notes.slice(0, 4000) : '',
    parentId:
      typeof value.parentId === 'string' && value.parentId.length > 0
        ? value.parentId.slice(0, 120)
        : null,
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
    tagIds: sanitizeTagIds(value.tagIds, validTagIds),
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
